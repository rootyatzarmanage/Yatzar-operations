from datetime import datetime
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy.exc import IntegrityError
from starlette.concurrency import run_in_threadpool

from yo.core.config import settings
from yo.core.exceptions import AppException
from yo.core.security import hash_password, verify_password
from yo.models.employee import Employee
from yo.models.user import User
from yo.repositories.employee import EmployeeRepository
from yo.repositories.employee_experience import EmployeeExperienceRepository
from yo.repositories.support import SupportRepository
from yo.repositories.user import UserRepository
from yo.schemas.requests.identifiers import verify_account_number
from yo.schemas.requests.profile import (
    ChangePasswordRequest,
    EmployeeExperienceRequest,
    EmployeeProfileUpdateRequest,
    ProfileUpdateRequest,
)
from yo.schemas.responses.profile import (
    EmployeeExperienceResponse,
    EmployeeProfileResponse,
    ProfileResponse,
)


class ProfileService:
    def __init__(self, repository: UserRepository):
        self.repository = repository

    async def change_password(self, user: User, request: ChangePasswordRequest) -> User:
        if not await run_in_threadpool(verify_password, request.current_password, user.password_hash):
            raise AppException("Current password is incorrect.", 400)
        password_hash = await run_in_threadpool(hash_password, request.new_password)
        return await self.repository.update_password(user, password_hash)

    @staticmethod
    def get_profile(user: User) -> ProfileResponse:
        employee = user.employee
        user_name = " ".join(part for part in (user.first_name, user.last_name) if part)
        employee_name = (
            (employee.display_name or employee.employee_name) if employee is not None else None
        )

        def profile_value(employee_value: str | None, user_value: str | None) -> str:
            return employee_value if employee_value is not None else user_value or ""

        return ProfileResponse(
            name=employee_name or user_name or user.username,
            email=user.email,
            mobile=profile_value(
                employee.mobile_number if employee is not None else None,
                user.mobile_number,
            ),
            country=profile_value(employee.country if employee is not None else None, user.country),
            state=profile_value(employee.state if employee is not None else None, user.state),
            district=profile_value(employee.district if employee is not None else None, user.district),
            pincode=profile_value(employee.pincode if employee is not None else None, user.pincode),
            profile_image=user.profile_image or (employee.photo if employee is not None else None),
        )

    async def update_profile(self, user: User, request: ProfileUpdateRequest) -> ProfileResponse:
        email = str(request.email)
        existing = await self.repository.get_by_email(email, user.id)
        if existing is not None:
            raise AppException("That email address is already in use.", 409)

        name_parts = request.name.split(maxsplit=1)
        values = {
            "email": email,
            "first_name": name_parts[0] if name_parts else None,
            "last_name": name_parts[1] if len(name_parts) > 1 else None,
            "mobile_number": request.mobile or None,
            "country": request.country or None,
            "state": request.state or None,
            "district": request.district or None,
            "pincode": request.pincode or None,
        }
        employee_values = {
            "employee_name": request.name or None,
            "display_name": request.name or None,
            "email": email,
            "mobile_number": request.mobile or None,
            "country": request.country or None,
            "state": request.state or None,
            "district": request.district or None,
            "pincode": request.pincode or None,
        }
        try:
            await self.repository.update_profile(user, values, employee_values)
        except IntegrityError as exc:
            raise AppException("That email address is already in use.", 409) from exc
        return self.get_profile(user)


class EmployeeProfileService:
    def __init__(
        self,
        repository: EmployeeRepository,
        experiences: EmployeeExperienceRepository | None = None,
    ):
        self.repository = repository
        self.experiences = experiences

    async def get_employee(self, user: User) -> Employee:
        employee = await self.repository.get_active_employee_for_user(user.id)
        if employee is None:
            raise AppException("An active employee profile is required.", 403)
        role_name = (
            employee.user.role.name.strip().casefold()
            if employee.user is not None and employee.user.role is not None
            else ""
        )
        if role_name == "super admin":
            raise AppException("Employee profile access is not available for Super Admin.", 403)
        return employee

    async def get_profile(self, user: User) -> EmployeeProfileResponse:
        employee = await self.get_employee(user)
        profile = EmployeeProfileResponse.model_validate(employee)
        if employee.user is not None and employee.user.profile_image:
            profile.photo = employee.user.profile_image
        profile.experiences = [
            EmployeeExperienceResponse.model_validate(experience)
            for experience in employee.experiences
            if experience.deleted_at is None
        ]
        return profile

    async def update_profile(
        self, user: User, request: EmployeeProfileUpdateRequest,
    ) -> EmployeeProfileResponse:
        employee = await self.get_employee(user)
        values = request.model_dump(exclude_unset=True)
        confirmation = values.pop("confirm_account_number", None)
        if "account_number" in values and values["account_number"] != employee.account_number:
            verify_account_number(values["account_number"], confirmation)
        values["updated_by"] = user.id
        employee = await self.repository.update_employee(employee, values)
        if values.get("skills"):
            await SupportRepository(self.repository.session).sync_skill_options(values["skills"])
        return await self.get_profile(user)

    def _experience_repository(self) -> EmployeeExperienceRepository:
        if self.experiences is None:
            raise RuntimeError("Employee experience repository is not configured.")
        return self.experiences

    async def create_experience(
        self, user: User, request: EmployeeExperienceRequest,
    ) -> EmployeeExperienceResponse:
        employee = await self.get_employee(user)
        values = request.model_dump()
        end_current_experience_id = values.pop("end_current_experience_id")
        if end_current_experience_id is not None:
            repository = self._experience_repository()
            current_experience = await repository.get_for_employee(
                employee.id,
                end_current_experience_id,
            )
            if current_experience is None or not current_experience.is_current:
                raise AppException("The selected current experience was not found.", 404)
            now = datetime.now(ZoneInfo(settings.MAIL_TIMEZONE))
            await repository.update(
                current_experience,
                {
                    "is_current": False,
                    "end_month": now.month,
                    "end_year": now.year,
                    "updated_by": user.id,
                },
            )
        values.update(created_by=user.id, updated_by=user.id)
        experience = await self._experience_repository().create(employee.id, values)
        return EmployeeExperienceResponse.model_validate(experience)

    async def update_experience(
        self,
        user: User,
        experience_id: UUID,
        request: EmployeeExperienceRequest,
    ) -> EmployeeExperienceResponse:
        if request.end_current_experience_id is not None:
            raise AppException(
                "A current position can only be ended while adding a new experience.",
                422,
            )
        employee = await self.get_employee(user)
        repository = self._experience_repository()
        experience = await repository.get_for_employee(employee.id, experience_id)
        if experience is None:
            raise AppException("Experience entry was not found.", 404)
        values = request.model_dump()
        values["updated_by"] = user.id
        experience = await repository.update(experience, values)
        return EmployeeExperienceResponse.model_validate(experience)

    async def delete_experience(self, user: User, experience_id: UUID) -> None:
        employee = await self.get_employee(user)
        repository = self._experience_repository()
        experience = await repository.get_for_employee(employee.id, experience_id)
        if experience is None:
            raise AppException("Experience entry was not found.", 404)
        await repository.soft_delete(experience, user.id)
