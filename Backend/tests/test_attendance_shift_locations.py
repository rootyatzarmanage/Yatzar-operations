from datetime import date, datetime, timezone
from types import SimpleNamespace
import unittest
from uuid import uuid4

from pydantic import ValidationError

from yo.schemas.requests.attendance import (
    AttendanceHolidayRequest,
    AttendanceLocationRequest,
    MonthlyLeavePolicyRequest,
    OfficeShiftPolicyUpdateRequest,
    YearlyLeavePolicyRequest,
)
from yo.services.attendance import AttendanceService, build_shift_response, resolve_client_ip


class AttendanceSchemaAndCalculationTests(unittest.TestCase):
    def test_shift_policy_auto_calculations_standard_day(self):
        policy = SimpleNamespace(
            id=uuid4(),
            location_id=uuid4(),
            start_minutes=540,
            end_minutes=1080,
            morning_start_minutes=540,
            morning_end_minutes=780,
            afternoon_start_minutes=840,
            afternoon_end_minutes=1080,
            half_day_minutes=240,
            full_day_minutes=480,
            late_grace_minutes=15,
            auto_absent_minutes=1110,
            updated_at=datetime.now(timezone.utc),
        )
        res = build_shift_response(policy, "Coimbatore office")
        self.assertEqual(res.total_working_minutes, 540)
        self.assertEqual(res.total_working_hours, 9.0)
        self.assertEqual(res.total_working_display, "9h 00m")
        self.assertEqual(res.morning_display, "9:00 AM – 1:00 PM")
        self.assertEqual(res.morning_total_display, "4h 00m")
        self.assertEqual(res.afternoon_display, "2:00 PM – 6:00 PM")
        self.assertEqual(res.afternoon_total_display, "4h 00m")
        self.assertEqual(res.half_day_display, "4h 00m")
        self.assertEqual(res.full_day_display, "8h 00m")
        self.assertEqual(res.break_allowance_display, "1h 00m")
        self.assertEqual(res.late_after_display, "9:15 AM")
        self.assertEqual(res.cutoff_after_end_minutes, 30)
        self.assertEqual(res.cutoff_after_end_display, "30 mins after shift end")

    def test_shift_policy_rejects_overlapping_or_out_of_bounds_slots(self):
        with self.assertRaises(ValidationError):
            OfficeShiftPolicyUpdateRequest(
                start_time="09:00",
                end_time="18:00",
                morning_start_time="09:00",
                morning_end_time="14:00",
                afternoon_start_time="13:00",
                afternoon_end_time="18:00",
                late_grace_minutes=15,
                auto_absent_time="18:30",
            )

    def test_location_request_normalizes_ipv4_and_client_fields(self):
        office = AttendanceLocationRequest(
            name="  Madurai office  ",
            location_type="office",
            radius_meters=150,
            latitude=9.9252,
            longitude=78.1198,
            allowed_ips=["103.21.4.40/32", "103.21.4.5/28"],
            verification_mode="both",
        )
        self.assertEqual(office.name, "Madurai office")
        self.assertEqual(office.allowed_ips, ["103.21.4.40", "103.21.4.0/28"])

        client = AttendanceLocationRequest(
            name="Client visit",
            location_type="client",
            radius_meters=120,
            latitude=11.0,
            longitude=77.0,
            allowed_ips=["10.0.0.1"],
            verification_mode="both",
        )
        self.assertEqual(client.radius_meters, 0)
        self.assertIsNone(client.latitude)
        self.assertEqual(client.allowed_ips, [])


class AttendanceGeopyVerificationTests(unittest.IsolatedAsyncioTestCase):
    async def test_geopy_geodesic_and_ip_verification(self):
        location_id = uuid4()
        office = SimpleNamespace(
            id=location_id,
            name="Coimbatore office",
            location_type="office",
            radius_meters=100,
            latitude=11.0168,
            longitude=76.9558,
            allowed_ips=["103.21.4.0/28"],
            verification_mode="both",
        )

        class StubService(AttendanceService):
            def __init__(self):
                pass

            async def _get_active_location(self, loc_id, for_update=False):
                return office

        service = StubService()

        # Inside ~49m with matching detected IP
        inside = await service.verify_location_punch(
            location_id,
            SimpleNamespace(latitude=11.0172, longitude=76.9560),
            client_ip="103.21.4.10",
        )
        self.assertTrue(inside.is_valid)
        self.assertTrue(inside.gps_matched)
        self.assertTrue(inside.ip_matched)
        self.assertEqual(inside.detected_ip, "103.21.4.10")
        self.assertIsNotNone(inside.distance_meters)
        self.assertLessEqual(inside.distance_meters, 100)

        # Outside radius (~400m) even with matching IP -> fails under 'both'
        outside = await service.verify_location_punch(
            location_id,
            SimpleNamespace(latitude=11.0205, longitude=76.9558),
            client_ip="103.21.4.10",
        )
        self.assertFalse(outside.is_valid)
        self.assertFalse(outside.gps_matched)
        self.assertTrue(outside.ip_matched)
        self.assertGreater(outside.distance_meters, 100)

    async def test_resolve_client_ip_from_proxy_headers(self):
        fake_request = SimpleNamespace(
            headers={"x-forwarded-for": "103.21.4.40, 10.0.0.1"},
            client=SimpleNamespace(host="127.0.0.1"),
        )
        ip, source = await resolve_client_ip(fake_request)
        self.assertEqual(ip, "103.21.4.40")
        self.assertEqual(source, "proxy_header")


class LeaveAndHolidayPolicySchemaTests(unittest.TestCase):
    def test_yearly_and_monthly_policy_validation(self):
        yearly = YearlyLeavePolicyRequest(
            paid_holidays=12,
            on_duty_days=20,
            casual_leave_days=12.5,
            sick_leave_days=8,
            privilege_leave_days=15,
            carry_forward_days=5,
            planned_leave_notice_days=3,
        )
        self.assertEqual(yearly.casual_leave_days, 12.5)

        with self.assertRaises(ValidationError):
            MonthlyLeavePolicyRequest(
                max_on_duty_days=4,
                max_casual_leave_days=35,
                max_sick_leave_days=2,
                max_privilege_leave_days=3,
            )

        hol = AttendanceHolidayRequest(holiday_date=date(2026, 1, 14), name="  Pongal  ")
        self.assertEqual(hol.name, "Pongal")
