from datetime import date, datetime, timezone
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import uuid4

from pydantic import ValidationError

from yo.core.exceptions import AppException
from yo.schemas.requests.attendance import (
    AttendanceHolidayRequest,
    AttendanceLocationRequest,
    EmployeeAttendanceRequestCreate,
    EmployeeCheckInRequest,
    MonthlyLeavePolicyRequest,
    OfficeShiftPolicyUpdateRequest,
    YearlyLeavePolicyRequest,
)
from yo.schemas.responses.attendance import AttendanceShiftScaleResponse, AttendanceVerifyResponse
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


class PunchSlotClassificationTests(unittest.TestCase):
    def _shift(self):
        return AttendanceShiftScaleResponse(
            office_name="Coimbatore office",
            start_minutes=540,
            end_minutes=1080,
            start_display="9:00 AM",
            end_display="6:00 PM",
            morning_start_minutes=540,
            morning_end_minutes=810,
            afternoon_start_minutes=810,
            afternoon_end_minutes=1080,
            half_day_minutes=270,
            full_day_minutes=480,
            late_grace_minutes=15,
            auto_absent_minutes=1110,
        )

    def test_punch_classification_and_protected_slots(self):
        shift = self._shift()
        # Full day with flagged punch -> both present & pending
        m, a = AttendanceService.classify_punch_slots(
            545, 500, shift, ("none", None, False), ("none", None, False), is_flagged=True
        )
        self.assertEqual(m, ("present", None, True))
        self.assertEqual(a, ("present", None, True))

        # Half day starting in afternoon while morning has approved Leave -> morning stays leave
        m2, a2 = AttendanceService.classify_punch_slots(
            820, 280, shift, ("leave", "Casual leave", False), ("none", None, False), is_flagged=False, out_minutes=1100
        )
        self.assertEqual(m2, ("leave", "Casual leave", False))
        self.assertEqual(a2, ("present", None, False))

        # 11:00 AM to 5:00 PM (6h = 360m, 2.5h morning overlap vs 3.5h afternoon overlap) -> afternoon present, morning absent
        m_late, a_late = AttendanceService.classify_punch_slots(
            660, 360, shift, ("none", None, False), ("none", None, False), is_flagged=False, out_minutes=1020
        )
        self.assertEqual(m_late, ("absent", None, False))
        self.assertEqual(a_late, ("present", None, False))

        # Short day below half_day_minutes -> uncovered slots absent
        m3, a3 = AttendanceService.classify_punch_slots(
            540, 120, shift, ("none", None, False), ("none", None, False), is_flagged=False
        )
        self.assertEqual(m3, ("absent", None, False))
        self.assertEqual(a3, ("absent", None, False))

    def test_regularization_request_validation(self):
        with self.assertRaises(ValidationError):
            EmployeeAttendanceRequestCreate(
                request_type="reg",
                request_date=date(2026, 12, 14),
                check_in_time="18:00",
                check_out_time="09:00",
            )
        req = EmployeeAttendanceRequestCreate(
            request_type="reg",
            request_date=date(2026, 12, 14),
            check_in_time="09:00",
            check_out_time="18:00",
            reason="Forgot to punch out",
        )
        self.assertEqual(req.slot, "full")

    def test_pre_cutoff_classification(self):
        shift = self._shift()
        # Still checked in (out_minutes=None) before auto-absent cut-off -> both slots remain none
        m_live, a_live = AttendanceService.classify_pre_cutoff_slots(
            540, None, 0, shift, ("none", None, False), ("none", None, False)
        )
        self.assertEqual(m_live, ("none", None, False))
        self.assertEqual(a_live, ("none", None, False))

        # Checked out at 13:30 after starting at 09:00 -> morning session covered, afternoon untouched (none)
        m_half, a_half = AttendanceService.classify_pre_cutoff_slots(
            540, 810, 270, shift, ("none", None, False), ("none", None, False)
        )
        self.assertEqual(m_half, ("present", None, False))
        self.assertEqual(a_half, ("none", None, False))

        # Short partial punch (10:00 to 12:00) before cut-off -> neither session covered, stay none
        m_short, a_short = AttendanceService.classify_pre_cutoff_slots(
            600, 720, 120, shift, ("none", None, False), ("none", None, False)
        )
        self.assertEqual(m_short, ("none", None, False))
        self.assertEqual(a_short, ("none", None, False))


class CheckInGatingAndLateFlagTests(unittest.IsolatedAsyncioTestCase):
    def _shift(self):
        return AttendanceShiftScaleResponse(
            office_name="Coimbatore office",
            start_minutes=540,
            end_minutes=1080,
            start_display="9:00 AM",
            end_display="6:00 PM",
            morning_start_minutes=540,
            morning_end_minutes=810,
            afternoon_start_minutes=810,
            afternoon_end_minutes=1080,
            half_day_minutes=270,
            full_day_minutes=480,
            late_grace_minutes=15,
            auto_absent_minutes=1110,
        )

    async def test_check_in_blocks_when_verification_fails(self):
        session = AsyncMock()
        service = AttendanceService(session)
        emp = SimpleNamespace(id=uuid4(), work_location="Coimbatore office")
        loc = SimpleNamespace(
            id=uuid4(),
            name="Coimbatore office",
            location_type="office",
            verification_mode="both",
            radius_meters=150,
            allowed_ips=["10.0.0.0/24"],
        )
        verify_fail = AttendanceVerifyResponse(
            location_id=loc.id,
            location_name=loc.name,
            location_type="office",
            verification_mode="both",
            detected_ip="192.168.1.50",
            distance_meters=420.0,
            radius_meters=150,
            gps_matched=False,
            ip_matched=False,
            is_valid=False,
            message="Outside boundary",
        )
        with (
            patch.object(service, "_resolve_employee_shift", AsyncMock(return_value=self._shift())),
            patch.object(service, "_get_active_location", AsyncMock(return_value=loc)),
            patch.object(service, "verify_location_punch", AsyncMock(return_value=verify_fail)),
        ):
            with self.assertRaises(AppException) as ctx:
                await service.check_in(
                    emp,
                    EmployeeCheckInRequest(location_id=loc.id, latitude=11.0, longitude=76.9),
                    client_ip="192.168.1.50",
                    actor_id=uuid4(),
                )
        self.assertEqual(ctx.exception.status_code, 403)
        self.assertIn("Check-in blocked", ctx.exception.message)

    async def test_late_check_in_after_grace_flags_and_creates_approval_request(self):
        session = AsyncMock()
        session.add = MagicMock()
        service = AttendanceService(session)
        emp = SimpleNamespace(id=uuid4(), work_location="Coimbatore office")
        loc = SimpleNamespace(
            id=uuid4(),
            name="Coimbatore office",
            location_type="office",
            verification_mode="either",
            radius_meters=150,
            allowed_ips=["10.0.0.0/24"],
        )
        record = SimpleNamespace(
            id=uuid4(),
            employee_id=emp.id,
            attendance_date=date(2026, 12, 16),
            check_in_at=None,
            check_out_at=None,
            morning_status="none",
            morning_pending=False,
            afternoon_status="none",
            afternoon_pending=False,
            is_flagged=False,
            flag_reason=None,
        )
        verify_ok = AttendanceVerifyResponse(
            location_id=loc.id,
            location_name=loc.name,
            location_type="office",
            verification_mode="either",
            detected_ip="10.0.0.5",
            distance_meters=20.0,
            radius_meters=150,
            gps_matched=True,
            ip_matched=True,
            is_valid=True,
            message="Verified",
        )
        # 09:25 local time > 09:00 + 15 mins grace (555)
        late_local = datetime(2026, 12, 16, 9, 25, tzinfo=timezone.utc)
        dummy_summary = {"mocked": True}
        with (
            patch.object(service, "now_local", return_value=late_local),
            patch.object(service, "_resolve_employee_shift", AsyncMock(return_value=self._shift())),
            patch.object(service, "_get_active_location", AsyncMock(return_value=loc)),
            patch.object(service, "verify_location_punch", AsyncMock(return_value=verify_ok)),
            patch.object(service, "_get_or_create_record", AsyncMock(return_value=record)),
            patch.object(service, "get_weekly_summary", AsyncMock(return_value=dummy_summary)),
        ):
            res = await service.check_in(
                emp,
                EmployeeCheckInRequest(location_id=loc.id, latitude=11.0, longitude=76.9, note="Traffic"),
                client_ip="10.0.0.5",
                actor_id=uuid4(),
            )

        self.assertEqual(res, dummy_summary)
        self.assertTrue(record.is_flagged)
        self.assertIn("Late check-in at 9:25 AM", record.flag_reason)
        session.add.assert_called_once()
        created_req = session.add.call_args[0][0]
        self.assertEqual(created_req.request_type, "flag")
        self.assertEqual(created_req.status, "pending")
        self.assertEqual(created_req.detail_label, "Late check-in")
        self.assertEqual(created_req.slot, "morning")


class EarlyCheckoutAndPerSessionFlagTests(unittest.TestCase):
    def _shift(self):
        return AttendanceShiftScaleResponse(
            office_name="Coimbatore office",
            start_minutes=540,
            end_minutes=1080,
            start_display="9:00 AM",
            end_display="6:00 PM",
            morning_start_minutes=540,
            morning_end_minutes=810,
            afternoon_start_minutes=810,
            afternoon_end_minutes=1080,
            half_day_minutes=270,
            full_day_minutes=540,
            late_grace_minutes=15,
            auto_absent_minutes=1110,
        )

    def test_detect_punch_flags_covers_late_in_and_early_out_per_session(self):
        shift = self._shift()
        # 9:00 AM - 5:30 PM -> Early check-out in afternoon only
        flags_early_aft = AttendanceService.detect_punch_flags(540, 1050, shift)
        self.assertEqual(len(flags_early_aft), 1)
        self.assertEqual(flags_early_aft[0][0], "afternoon")
        self.assertEqual(flags_early_aft[0][1], "Early check-out")

        # 10:00 AM - 5:30 PM -> Late check-in (morning) AND Early check-out (afternoon)
        flags_both = AttendanceService.detect_punch_flags(600, 1050, shift)
        self.assertEqual([(f[0], f[1]) for f in flags_both], [("morning", "Late check-in"), ("afternoon", "Early check-out")])

        # 9:00 AM - 1:30 PM (Morning half-day cleanly completed) -> no flags
        self.assertEqual(AttendanceService.detect_punch_flags(540, 810, shift), [])

        # 9:00 AM - 12:30 PM -> Early check-out in morning
        flags_early_morn = AttendanceService.detect_punch_flags(540, 750, shift)
        self.assertEqual(len(flags_early_morn), 1)
        self.assertEqual(flags_early_morn[0][0], "morning")
        self.assertEqual(flags_early_morn[0][1], "Early check-out")

    def test_evaluate_slots_with_flags_for_9am_to_530pm_and_late_checkin(self):
        shift = self._shift()
        # 9:00 AM - 5:30 PM (510m < full_day 540m): afternoon early checkout flag
        m_p, a_p = AttendanceService.evaluate_slots_with_flags(
            540, 1050, 510, shift, ("none", None, False), ("none", None, False), [], ["pending"], pre_cutoff=True
        )
        self.assertEqual(m_p, ("present", None, False))
        self.assertEqual(a_p, ("present", None, True))

        m_ok, a_ok = AttendanceService.evaluate_slots_with_flags(
            540, 1050, 510, shift, ("none", None, False), ("none", None, False), [], ["approved"], pre_cutoff=False
        )
        self.assertEqual(m_ok, ("present", None, False))
        self.assertEqual(a_ok, ("present", None, False))

        m_rej, a_rej = AttendanceService.evaluate_slots_with_flags(
            540, 1050, 510, shift, ("none", None, False), ("none", None, False), [], ["rejected"], pre_cutoff=False
        )
        self.assertEqual(m_rej, ("present", None, False))
        self.assertEqual(a_rej, ("absent", None, False))

        # 10:00 AM - 6:00 PM (480m < full_day 540m): late check-in flag in morning
        m_late_ok, a_late_ok = AttendanceService.evaluate_slots_with_flags(
            600, 1080, 480, shift, ("none", None, False), ("none", None, False), ["approved"], [], pre_cutoff=False
        )
        self.assertEqual(m_late_ok, ("present", None, False))
        self.assertEqual(a_late_ok, ("present", None, False))

        m_late_rej, a_late_rej = AttendanceService.evaluate_slots_with_flags(
            600, 1080, 480, shift, ("none", None, False), ("none", None, False), ["rejected"], [], pre_cutoff=False
        )
        self.assertEqual(m_late_rej, ("absent", None, False))
        self.assertEqual(a_late_rej, ("present", None, False))

        # Pending Leave / On Duty stays visible with pending=True even while live checked in or checked out in morning
        m_live_leave, a_live_leave = AttendanceService.evaluate_slots_with_flags(
            540,
            None,
            0,
            shift,
            ("none", None, False),
            ("leave", "Casual leave", True),
            [],
            [],
            pre_cutoff=True,
        )
        self.assertEqual(m_live_leave, ("none", None, False))
        self.assertEqual(a_live_leave, ("leave", "Casual leave", True))

        m_half_duty, a_half_duty = AttendanceService.evaluate_slots_with_flags(
            540,
            810,
            270,
            shift,
            ("none", None, False),
            ("duty", "Client visit", True),
            [],
            [],
            pre_cutoff=True,
        )
        self.assertEqual(m_half_duty, ("present", None, False))
        self.assertEqual(a_half_duty, ("duty", "Client visit", True))


class LeaveNotificationEmailTests(unittest.IsolatedAsyncioTestCase):
    async def test_leave_requested_and_approved_mail_delivery(self):
        from yo.services import attendance_mail

        req_id = uuid4()
        emp_id = uuid4()
        user_id = uuid4()
        admin_id = uuid4()
        leave_req = SimpleNamespace(
            id=req_id,
            employee_id=emp_id,
            request_type="leave",
            request_date=date(2026, 12, 21),
            slot="morning",
            detail_label="Casual leave",
            reason="Family errand",
            status="pending",
            review_note="Approved",
            reviewed_by=admin_id,
            deleted_at=None,
        )
        employee = SimpleNamespace(
            id=emp_id,
            user_id=user_id,
            employee_code="EMP-2026-0001",
            employee_name="Aarav Mehta",
            display_name="Aarav Mehta",
            email="fallback@yatzar.com",
            deleted_at=None,
        )

        class FakeSessionCtx:
            def __init__(self, scalar_results, scalars_results):
                self.session = AsyncMock()
                self.session.scalar = AsyncMock(side_effect=scalar_results)
                self.session.scalars = AsyncMock(side_effect=scalars_results)

            async def __aenter__(self):
                return self.session

            async def __aexit__(self, exc_type, exc, tb):
                return False

        # 1. Leave requested -> notifies Super Admin
        sent_calls = []

        async def fake_send_email(to, subject, html_body, **kwargs):
            sent_calls.append((to, subject, html_body, kwargs))

        ctx_req = FakeSessionCtx(
            scalar_results=[leave_req, employee, "aarav.login@yatzar.com"],
            scalars_results=[["admin@yatzar.com", "boss@yatzar.com"]],
        )
        with (
            patch.object(attendance_mail, "smtp_configured", return_value=True),
            patch.object(attendance_mail, "AsyncSessionLocal", return_value=ctx_req),
            patch.object(attendance_mail, "send_email", side_effect=fake_send_email),
        ):
            await attendance_mail.send_leave_requested_mail(req_id)

        self.assertEqual(len(sent_calls), 1)
        to_hdr, subj, body, kw = sent_calls[0]
        self.assertEqual(to_hdr, "admin@yatzar.com, boss@yatzar.com")
        self.assertIn("Leave Request: Aarav Mehta", subj)
        self.assertIn("Casual leave", body)
        self.assertIn("Family errand", body)
        self.assertEqual(kw.get("reply_to"), "aarav.login@yatzar.com")

        # 2. Leave approved -> notifies employee
        leave_req.status = "approved"
        sent_calls.clear()
        ctx_appr = FakeSessionCtx(
            scalar_results=[leave_req, employee, "aarav.login@yatzar.com", "admin@yatzar.com"],
            scalars_results=[],
        )
        with (
            patch.object(attendance_mail, "smtp_configured", return_value=True),
            patch.object(attendance_mail, "AsyncSessionLocal", return_value=ctx_appr),
            patch.object(attendance_mail, "send_email", side_effect=fake_send_email),
        ):
            await attendance_mail.send_leave_approved_mail(req_id)

        self.assertEqual(len(sent_calls), 1)
        to_hdr2, subj2, body2, kw2 = sent_calls[0]
        self.assertEqual(to_hdr2, "aarav.login@yatzar.com")
        self.assertIn("Leave Approved: Casual leave", subj2)
        self.assertIn("has been approved", body2)
        self.assertEqual(kw2.get("reply_to"), "admin@yatzar.com")
