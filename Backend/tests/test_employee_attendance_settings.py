import unittest
from unittest.mock import AsyncMock, patch
from uuid import uuid4

from fastapi import HTTPException

from yo.schemas.responses.attendance import (
    AttendanceLocationResponse,
    EmployeeAttendanceLocationResponse,
    EmployeeLeavePolicyResponse,
    LeaveUsageBucketResponse,
    MonthlyLeavePolicyResponse,
    ShiftAndLocationsResponse,
    YearlyLeavePolicyResponse,
)
from yo.api.v1.endpoints.attendance import (
    get_employee_leave_policy,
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

    async def test_employee_leave_policy_returns_super_admin_policy_data(self):
        employee = type("EmployeeStub", (), {"id": uuid4()})()
        user = type(
            "UserStub",
            (),
            {"id": uuid4(), "role": type("RoleStub", (), {"name": "Employee"})()},
        )()
        repository = type(
            "RepositoryStub",
            (),
            {"get_active_employee_for_user": AsyncMock(return_value=employee)},
        )()
        yearly = YearlyLeavePolicyResponse(
            year=2026,
            paid_holidays=12,
            on_duty_days=20,
            casual_leave_days=12,
            sick_leave_days=8,
            privilege_leave_days=15,
            carry_forward_days=5,
            planned_leave_notice_days=3,
            listed_holiday_count=12,
            is_saved=True,
        )
        monthly = MonthlyLeavePolicyResponse(
            year=2026,
            month=12,
            max_on_duty_days=4,
            max_casual_leave_days=2,
            max_sick_leave_days=2,
            max_privilege_leave_days=3,
            holidays=[],
            is_saved=True,
        )
        service = type(
            "ServiceStub",
            (),
            {
                "get_yearly_leave_policy": AsyncMock(return_value=yearly),
                "get_monthly_leave_policy": AsyncMock(return_value=monthly),
                "list_year_holidays": AsyncMock(return_value=[]),
                "get_employee_leave_usage": AsyncMock(
                    return_value=(
                        LeaveUsageBucketResponse(),
                        LeaveUsageBucketResponse(),
                        LeaveUsageBucketResponse(),
                        LeaveUsageBucketResponse(),
                    )
                ),
            },
        )()

        with (
            patch(
                "yo.api.v1.endpoints.attendance.EmployeeRepository",
                return_value=repository,
            ),
            patch(
                "yo.api.v1.endpoints.attendance.AttendanceService",
                return_value=service,
            ),
        ):
            result = await get_employee_leave_policy(
                object(),
                user,
                year=2026,
                month=12,
            )

        self.assertIsInstance(result.data, EmployeeLeavePolicyResponse)
        self.assertEqual(result.data.yearly.paid_holidays, 12)
        self.assertEqual(result.data.monthly.max_on_duty_days, 4)
        service.list_year_holidays.assert_awaited_once_with(2026)

    async def test_super_admin_cannot_use_employee_leave_policy_endpoint(self):
        user = type(
            "UserStub",
            (),
            {"id": uuid4(), "role": type("RoleStub", (), {"name": "Super Admin"})()},
        )()

        with self.assertRaises(HTTPException) as raised:
            await get_employee_leave_policy(
                object(),
                user,
                year=2026,
                month=12,
            )

        self.assertEqual(raised.exception.status_code, 403)


if __name__ == "__main__":
    unittest.main()
