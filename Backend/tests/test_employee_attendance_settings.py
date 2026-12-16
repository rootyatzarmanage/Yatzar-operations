import unittest
from unittest.mock import AsyncMock, patch
from uuid import uuid4

from fastapi import HTTPException

from yo.schemas.responses.attendance import (
    AttendanceLocationResponse,
    EmployeeAttendanceLocationResponse,
    ShiftAndLocationsResponse,
)
from yo.api.v1.endpoints.attendance import (
    get_employee_shift_and_locations,
    serialize_employee_attendance_settings,
)


class EmployeeAttendanceSettingsTests(unittest.IsolatedAsyncioTestCase):
    def test_employee_settings_schema_does_not_expose_allowed_ips(self):
        location = AttendanceLocationResponse(
            id=uuid4(),
            name="Coimbatore office",
            location_type="office",
            address="Main road",
            radius_meters=100,
            latitude=11.0168,
            longitude=76.9558,
            allowed_ips=["192.0.2.1", "192.0.2.2"],
            verification_mode="both",
            created_at="2026-01-01T00:00:00Z",
            updated_at="2026-01-01T00:00:00Z",
        )
        settings = ShiftAndLocationsResponse(locations=[location])
        response = serialize_employee_attendance_settings(
            settings,
            "Coimbatore",
        )

        payload = response.model_dump()

        self.assertEqual(payload["locations"][0]["allowed_ip_count"], 2)
        self.assertNotIn("allowed_ips", payload["locations"][0])
        self.assertEqual(payload["employee_work_location"], "Coimbatore")
        self.assertIsInstance(
            EmployeeAttendanceLocationResponse.model_validate(
                payload["locations"][0],
            ),
            EmployeeAttendanceLocationResponse,
        )

    async def test_employee_settings_require_an_active_employee_record(self):
        repository = type(
            "RepositoryStub",
            (),
            {"get_active_employee_for_user": AsyncMock(return_value=None)},
        )()
        user = type(
            "UserStub",
            (),
            {"id": uuid4(), "role": type("RoleStub", (), {"name": "Employee"})()},
        )()

        with patch(
            "yo.api.v1.endpoints.attendance.EmployeeRepository",
            return_value=repository,
        ):
            with self.assertRaises(HTTPException) as raised:
                await get_employee_shift_and_locations(object(), user)

        self.assertEqual(raised.exception.status_code, 403)

    async def test_super_admin_cannot_use_employee_settings_endpoint(self):
        user = type(
            "UserStub",
            (),
            {"id": uuid4(), "role": type("RoleStub", (), {"name": "Super Admin"})()},
        )()

        with self.assertRaises(HTTPException) as raised:
            await get_employee_shift_and_locations(object(), user)

        self.assertEqual(raised.exception.status_code, 403)


if __name__ == "__main__":
    unittest.main()
