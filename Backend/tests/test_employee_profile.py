import unittest
from types import SimpleNamespace
from uuid import uuid4

from pydantic import ValidationError

from yo.core.exceptions import AppException
from yo.schemas.requests.profile import EmployeeProfileUpdateRequest
from yo.services.profile import EmployeeProfileService


class StubEmployeeRepository:
    def __init__(self, employee, user_id):
        self.employee = employee
        self.user_id = user_id

    async def get_active_employee_for_user(self, user_id):
        return self.employee if user_id == self.user_id else None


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
