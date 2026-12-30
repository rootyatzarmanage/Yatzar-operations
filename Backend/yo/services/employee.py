from datetime import datetime
from shutil import move
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from starlette.concurrency import run_in_threadpool
from sqlalchemy.exc import IntegrityError

from yo.core.config import settings
from yo.core.security import hash_password
from yo.core.secret_box import encrypt_secret
from yo.core.storage import STORAGE_DIR
from yo.models.employee import Employee
from yo.models.user import User
from yo.repositories.employee import EmployeeRepository
from yo.repositories.support import SupportRepository
from yo.schemas.requests.employee import (
    EmployeeCreateRequest,
    EmployeeDraftRequest,
    EmployeeUpdateRequest,
)
from yo.schemas.requests.identifiers import verify_account_number
from yo.schemas.responses.employee import EmployeeTimelineEventResponse
from yo.services.employee_documents import (
    EMPLOYEE_DOCUMENT_FIELDS, REQUIRED_EMPLOYEE_DOCUMENTS, employee_document_path,
)


class EmployeeService:
    ACCOUNT_FIELDS = {"username", "login_email", "password", "role", "is_active"}
    SMTP_FIELDS = {
        "smtp_mailer", "smtp_host", "smtp_port", "smtp_username", "smtp_password",
        "smtp_encryption", "smtp_from_address", "smtp_from_name", "smtp_status",
    }

    def __init__(self, repository: EmployeeRepository):
        self.repository = repository

    @staticmethod
    def _protect_smtp_password(values: dict, employee: Employee | None = None) -> None:
        password = values.pop("smtp_password", None)
        if password:
            values["smtp_password"] = encrypt_secret(password)
        elif employee is None:
            values["smtp_password"] = None

    async def get_employee(
        self, employee_id: UUID | None = None, employee_code: str | None = None,
        status: int | None = None, *, for_update: bool = False,
    ) -> Employee:
        if employee_id is not None:
            employee = await self.repository.get_employee(employee_id, for_update=for_update)
        elif employee_code is not None:
            employee = await self.repository.get_employee_by_code(employee_code)
        else:
            raise HTTPException(400, "Supply an employee ID or employee code.")
        if employee is None or (status is not None and employee.status != status):
            raise HTTPException(404, "Employee not found.")
        return employee

    async def get_timeline(self, employee_id: UUID) -> list[EmployeeTimelineEventResponse]:
        employee = await self.get_employee(employee_id=employee_id, status=1)
        audit = await self.repository.list_designation_audit(employee_id)
        joining_date = employee.date_of_joining
        local_timezone = ZoneInfo(settings.MAIL_TIMEZONE)
        # Older records may have no creation audit. Until the first recorded
        # change supplies its previous title, use the employee's saved title.
        starting_designation = employee.designation
        starting_designation_known = False
        changes = []

        for event_id, event_at, action, designation, status in audit:
            # Completing a draft establishes the starting role. Draft edits
            # describe the form being prepared and are not job changes.
            if status and status.get("new") == 1:
                if designation or changes:
                    starting_designation = designation.get("new") if designation else changes[-1].designation
                    starting_designation_known = True
                changes.clear()
                continue
            if not designation:
                continue

            previous = designation.get("old")
            current = designation.get("new")
            if action == "created" or (joining_date and event_at.astimezone(local_timezone).date() < joining_date):
                starting_designation = current
                starting_designation_known = True
                continue
            if previous == current:
                continue
            if not starting_designation_known:
                starting_designation = previous
                starting_designation_known = True
            changes.append(EmployeeTimelineEventResponse(
                id=str(event_id),
                kind="designation_changed",
                date=event_at,
                designation=current,
                previous_designation=previous,
            ))

        events = list(reversed(changes))
        if joining_date:
            events.append(EmployeeTimelineEventResponse(
                id="joined",
                kind="joined",
                date=joining_date,
                designation=starting_designation,
            ))
        return events

    async def list_employees(
        self, search: str | None = None, status: int | None = None,
        page: int = 1, per_page: int = 5,
    ):
        return await self.repository.list_employees(
            search=search, status=status, page=page, per_page=per_page,
        )

    async def get_drafts(
        self, employee_id: UUID | None = None, employee_code: str | None = None,
        search: str | None = None, page: int = 1, per_page: int = 5,
    ):
        if employee_id is not None or employee_code is not None:
            employee = await self.repository.get_draft(
                employee_id=employee_id, employee_code=employee_code,
            )
            if employee is None or employee.status != 0:
                raise HTTPException(404, "Employee draft not found.")
            return employee
        return await self.repository.list_drafts(search=search, page=page, per_page=per_page)

    async def get_employee_codes(self) -> list[str]:
        return await self.repository.get_employee_codes()

    async def _ensure_unique_code(self, code: str, employee_id: UUID | None = None):
        existing = await self.repository.get_employee_by_code(code, include_deleted=True)
        if existing is not None and existing.id != employee_id:
            raise HTTPException(409, "Employee code is already in use.")

    async def _ensure_unique_user(
        self, username: str, email: str, current_user_id: UUID | None = None,
    ):
        existing = await self.repository.get_user_by_username_or_email(
            username, email, current_user_id,
        )
        if existing is not None:
            raise HTTPException(409, "Username or login email is already in use.")

    async def _get_role(self, name: str):
        role = await self.repository.get_role_by_name(name)
        if role is None:
            raise HTTPException(400, f"Role '{name}' does not exist.")
        return role

    async def _persist(self, values: dict, employee=None, user_values=None):
        try:
            if employee is None:
                return await self.repository.create_employee(values)
            return await self.repository.update_employee(employee, values, user_values)
        except IntegrityError as exc:
            raise HTTPException(
                409, "Employee code, username, or login email conflicts with an existing record.",
            ) from exc

    async def _next_employee_code(self) -> str:
        prefix = f"EMP-{datetime.now().year}-"
        last_code = await self.repository.get_latest_code(prefix)
        next_number = int(last_code[len(prefix):]) + 1 if last_code else 1
        return f"{prefix}{next_number:04d}"

    async def _new_user(self, payload: EmployeeCreateRequest, user_id: UUID) -> User:
        await self._ensure_unique_user(payload.username, str(payload.login_email))
        role = await self._get_role(payload.role)
        return User(
            id=uuid4(), username=payload.username, email=str(payload.login_email),
            password_hash=await run_in_threadpool(hash_password, payload.password), role=role,
            is_active=(payload.is_active and (payload.employment_status or "").strip().lower() == "active"),
            created_by=user_id, updated_by=user_id,
        )

    async def _get_workspaces(
        self,
        workspace_ids: list[UUID],
    ):
        if not workspace_ids:
            return []

        unique_ids = list(dict.fromkeys(workspace_ids))
        workspaces = await self.repository.get_workspaces_by_ids(unique_ids)

        if len(workspaces) != len(unique_ids):
            raise HTTPException(
                status_code=400,
                detail="One or more selected workspaces are invalid.",
            )

        return workspaces

    @staticmethod
    def validate_completed_record(employee: Employee, values: dict) -> None:
        required = ("aadhar_number", "pan_number", "bank_name", "bank_branch", "account_number", "ifsc_code")
        missing = [name for name in required if not (values.get(name, getattr(employee, name)) or "").strip()]
        missing.extend(
            EMPLOYEE_DOCUMENT_FIELDS[document_type]
            for document_type in REQUIRED_EMPLOYEE_DOCUMENTS
            if employee_document_path(employee, document_type) is None
        )
        if missing:
            raise HTTPException(422, detail=[
                {"loc": ["body", name], "msg": "This field is required."} for name in missing
            ])
        verify_account_number(
            values.get("account_number", employee.account_number),
            values.pop("confirm_account_number", None),
        )

    async def create_employee(self, payload: EmployeeCreateRequest, user_id: UUID):
        code = await self._next_employee_code()
        await self._ensure_unique_code(code)
        workspaces = await self._get_workspaces(payload.workspace_ids)
        user = await self._new_user(payload, user_id)
        user.workspaces = workspaces
        values = payload.model_dump(
            exclude=self.ACCOUNT_FIELDS | {"employee_code", "status", "workspace_ids", "confirm_account_number"},
        )
        self._protect_smtp_password(values)
        values.update(
            employee_code=code, status=1, user=user, workspaces=workspaces,
            created_by=user_id, updated_by=user_id,
        )
        saved = await self._persist(values)
        if values.get("skills"):
            await SupportRepository(self.repository.session).sync_skill_options(values["skills"])
        return saved

    async def create_draft(self, payload: EmployeeDraftRequest, user_id: UUID):
        code = await self._next_employee_code()
        await self._ensure_unique_code(code)
        workspaces = await self._get_workspaces(payload.workspace_ids or [])
        values = payload.model_dump(
            exclude_unset=True, exclude=self.ACCOUNT_FIELDS | {"status", "workspace_ids"},
        )
        self._protect_smtp_password(values)
        values.update(
            employee_code=code, status=0, workspaces=workspaces,
            created_by=user_id, updated_by=user_id,
        )
        return await self._persist(values)

    async def update_employee(
        self, employee_id: UUID, payload: EmployeeUpdateRequest, user_id: UUID,
    ):
        employee = await self.get_employee(employee_id=employee_id, for_update=True)
        values = payload.model_dump(exclude_unset=True)
        self._protect_smtp_password(values, employee)
        workspace_ids = values.pop("workspace_ids", None)
        if workspace_ids is not None:
            values["workspaces"] = await self._get_workspaces(workspace_ids)
        account = {key: values.pop(key) for key in self.ACCOUNT_FIELDS if key in values}
        if employee.status == 1:
            self.validate_completed_record(employee, values)
            required = {
                name for name, field in EmployeeCreateRequest.model_fields.items()
                if field.is_required()
            }
            if any(value is None and key in required for key, value in {**values, **account}.items()):
                raise HTTPException(422, "Required saved employee fields cannot be null.")
        else:
            values.pop("confirm_account_number", None)
            if account:
                raise HTTPException(422, "Supply login details using the draft save endpoint.")
        if "is_active" in account and account["is_active"] is None:
            raise HTTPException(422, "is_active cannot be null.")

        user_values = {}
        if employee.user is not None and "photo" in values:
            values["photo"] = values["photo"] or None
            user_values["profile_image"] = values["photo"]
        if employee.user is not None and ("employment_status" in values or "is_active" in account):
            if "employment_status" not in values:
                values["employment_status"] = "Active" if account["is_active"] else "Inactive"
            employee_is_active = str(values["employment_status"] or "").strip().lower() == "active"
            account["is_active"] = employee_is_active
        if account:
            if employee.user is None:
                raise HTTPException(400, "Employee does not have a user account yet.")
            if "username" in account or "login_email" in account:
                await self._ensure_unique_user(
                    account.get("username", employee.user.username),
                    str(account.get("login_email", employee.user.email)), employee.user.id,
                )
            for key in ("username", "is_active"):
                if key in account:
                    user_values[key] = account[key]
            if "login_email" in account:
                user_values["email"] = str(account["login_email"])
            if "password" in account:
                user_values["password_hash"] = await run_in_threadpool(hash_password, account["password"])
            if "role" in account:
                user_values["role"] = await self._get_role(account["role"])
            user_values["updated_by"] = user_id
        if workspace_ids is not None and employee.user is not None:
            user_values["workspaces"] = values["workspaces"]
            user_values["updated_by"] = user_id
        values["updated_by"] = user_id
        saved = await self._persist(values, employee, user_values)
        if values.get("skills"):
            await SupportRepository(self.repository.session).sync_skill_options(values["skills"])
        return saved

    async def save_draft(
        self, employee_id: UUID, payload: EmployeeCreateRequest, user_id: UUID,
    ):
        employee = await self.get_employee(employee_id=employee_id, for_update=True)
        if employee.status == 1:
            raise HTTPException(409, "Employee is already saved.")
        user = await self._new_user(payload, user_id)
        draft_root = STORAGE_DIR / "teams" / str(employee.id)
        user_root = STORAGE_DIR / "teams" / str(user.id)
        values = payload.model_dump(
            exclude_unset=True,
            exclude=self.ACCOUNT_FIELDS | {"status", "workspace_ids"},
        )
        self.validate_completed_record(employee, values)
        self._protect_smtp_password(values, employee)
        if "workspace_ids" in payload.model_fields_set:
            values["workspaces"] = await self._get_workspaces(payload.workspace_ids)
        user.workspaces = values.get("workspaces", employee.workspaces)
        values.update(user=user, status=1, updated_by=user_id)
        saved = await self._persist(values, employee)
        if draft_root.exists():
            for field_name in ("photo", "resume_file", "id_proof_file", "offer_letter_file"):
                old_path = getattr(saved, field_name)
                if not old_path or f"storage/teams/{employee.id}/" not in old_path:
                    continue
                suffix = old_path.split(f"storage/teams/{employee.id}/", 1)[1]
                source = (STORAGE_DIR.parent / old_path).resolve()
                target = (user_root / suffix).resolve()
                if source.is_relative_to(draft_root.resolve()) and target.is_relative_to(user_root.resolve()):
                    target.parent.mkdir(parents=True, exist_ok=True)
                    move(str(source), str(target))
                    setattr(saved, field_name, f"storage/teams/{user.id}/{suffix}")
            await self.repository.update_employee(saved, {})
        return saved

    async def delete_employee(self, employee_id: UUID, user_id: UUID):
        employee = await self.get_employee(employee_id=employee_id)
        await self.repository.soft_delete_employee(employee, user_id)

    async def bulk_delete_employees(self, employee_ids: list[UUID], user_id: UUID):
        deleted_count = await self.repository.soft_delete_many(employee_ids, user_id)
        return {"deleted_count": deleted_count}

    async def get_employee_options(self):
        return await self.repository.get_employee_options()
