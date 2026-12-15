import unittest
from datetime import datetime
from types import SimpleNamespace
from uuid import uuid4
from zoneinfo import ZoneInfo

from pydantic import ValidationError

from yo.core.config import settings
from yo.core.exceptions import AppException
from yo.schemas.requests.profile import (
    EmployeeExperienceRequest,
    EmployeeProfileUpdateRequest,
)
from yo.services.profile import EmployeeProfileService

class StubEmployeeRepository:
    def __init__(self, employee, user_id):
        self.employee = employee
        self.user_id = user_id

    async def get_active_employee_for_user(self, user_id):
        return self.employee if user_id == self.user_id else None


class StubExperienceRepository:
    def __init__(self, current_experience):
        self.current_experience = current_experience

    async def get_for_employee(self, employee_id, experience_id):
        if self.current_experience.id == experience_id:
            return self.current_experience
        return None

    async def update(self, experience, values):
        for key, value in values.items():
            setattr(experience, key, value)
        return experience

    async def create(self, employee_id, values):
        return SimpleNamespace(id=uuid4(), employee_id=employee_id, **values)


class EmployeeProfileTests(unittest.IsolatedAsyncioTestCase):
    async def test_employee_can_access_own_profile(self):
        employee = SimpleNamespace(
            user=SimpleNamespace(
                role=SimpleNamespace(name="Employee"),
            ),
        )
        user_id = uuid4()
        service = EmployeeProfileService(StubEmployeeRepository(employee, user_id))

        self.assertIs(
            await service.get_employee(SimpleNamespace(id=user_id)),
            employee,
        )

    async def test_super_admin_is_denied_even_with_employee_record(self):
        employee = SimpleNamespace(
            user=SimpleNamespace(
                role=SimpleNamespace(name="Super Admin"),
            ),
        )
        user_id = uuid4()
        service = EmployeeProfileService(StubEmployeeRepository(employee, user_id))

        with self.assertRaises(AppException) as raised:
            await service.get_employee(SimpleNamespace(id=user_id))

        self.assertEqual(raised.exception.status_code, 403)

    async def test_user_without_active_employee_is_denied(self):
        user_id = uuid4()
        service = EmployeeProfileService(StubEmployeeRepository(None, user_id))

        with self.assertRaises(AppException) as raised:
            await service.get_employee(SimpleNamespace(id=user_id))

        self.assertEqual(raised.exception.status_code, 403)

    def test_self_service_update_rejects_account_and_employment_fields(self):
        payload = EmployeeProfileUpdateRequest(
            mobile_number="+1 555 5555",
            emergency_contact_name="Contact",
        )
        self.assertEqual(payload.mobile_number, "+1 555 5555")
        self.assertEqual(
            payload.model_dump(exclude_unset=True),
            {
                "mobile_number": "+1 555 5555",
                "emergency_contact_name": "Contact",
            },
        )

        with self.assertRaises(ValidationError):
            EmployeeProfileUpdateRequest.model_validate({"role": "Admin"})

        with self.assertRaises(ValidationError):
            EmployeeProfileUpdateRequest.model_validate({"department": "Finance"})

        with self.assertRaises(ValidationError):
            EmployeeProfileUpdateRequest.model_validate({"mobile_number": None})

    def test_experience_requires_valid_end_date_for_past_roles(self):
        with self.assertRaises(ValidationError):
            EmployeeExperienceRequest(
                job_title="Developer",
                organization="Example",
                is_current=False,
                start_month=2,
                start_year=2024,
            )

        with self.assertRaises(ValidationError):
            EmployeeExperienceRequest(
                job_title="Developer",
                organization="Example",
                is_current=False,
                start_month=5,
                start_year=2024,
                end_month=4,
                end_year=2024,
            )

    def test_current_experience_does_not_keep_an_end_date(self):
        experience = EmployeeExperienceRequest(
            job_title="Developer",
            organization="Example",
            is_current=True,
            start_month=1,
            start_year=2024,
            end_month=12,
            end_year=2024,
        )

        self.assertIsNone(experience.end_month)
        self.assertIsNone(experience.end_year)

    async def test_adding_current_role_can_end_previous_current_role(self):
        user_id = uuid4()
        employee = SimpleNamespace(
            id=uuid4(),
            user=SimpleNamespace(role=SimpleNamespace(name="Employee")),
        )
        previous = SimpleNamespace(id=uuid4(), is_current=True)
        service = EmployeeProfileService(
            StubEmployeeRepository(employee, user_id),
            StubExperienceRepository(previous),
        )
        request = EmployeeExperienceRequest(
            job_title="Senior Developer",
            organization="Example",
            is_current=True,
            start_month=4,
            start_year=2026,
            end_current_experience_id=previous.id,
        )

        await service.create_experience(SimpleNamespace(id=user_id), request)

        expected_end = datetime.now(ZoneInfo(settings.MAIL_TIMEZONE))
        self.assertFalse(previous.is_current)
        self.assertEqual(previous.end_month, expected_end.month)
        self.assertEqual(previous.end_year, expected_end.year)
