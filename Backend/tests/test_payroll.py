from datetime import date, datetime, timezone
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import uuid4

from fastapi import HTTPException

from yo.models.payroll import PayrollProfile, PayrollRun
from yo.schemas.requests.payroll import (
    PayrollBulkStatusRequest,
    PayrollLineItemSchema,
    PayrollProfileRequest,
    PayrollRecordPaymentRequest,
    PayrollRunRequest,
)
from yo.schemas.responses.attendance import (
    AttendanceDaySummaryResponse,
    AttendanceMonthlySummaryResponse,
    AttendanceShiftScaleResponse,
    AttendanceSlotResponse,
    AttendanceWeekTotalsResponse,
)
from yo.schemas.responses.payroll import PayrollAttendanceResponse
from yo.services.payroll import PayrollService


def _make_employee(name: str, code: str) -> SimpleNamespace:
    return SimpleNamespace(
        id=uuid4(),
        employee_code=code,
        employee_name=name,
        display_name=name,
        date_of_birth=date(1997, 5, 1),
        date_of_joining=date(2025, 1, 10),
        designation="Engineer",
        department="Engineering",
        bank_name="HDFC Bank",
        account_number="1234567890",
        ifsc_code="HDFC0000123",
        pan_number="ABCDE1234F",
        aadhar_number="123412341234",
        uan_number="100100100100",
    )


def _make_attendance() -> PayrollAttendanceResponse:
    return PayrollAttendanceResponse(
        days_in_month=31,
        eligible_days=31.0,
        earned_days=30.0,
        absent_days=1.0,
        leave_days=0.0,
        loss_of_pay_days=1.0,
        present_days=26.0,
        duty_days=0.0,
        holiday_days=0.0,
        weekend_days=4.0,
        pending_days=0.0,
    )


class PayrollServiceTests(unittest.IsolatedAsyncioTestCase):
    async def test_default_profile_has_no_demo_cin(self):
        session = MagicMock()
        session.scalar = AsyncMock(return_value=None)
        service = PayrollService(session)
        profile = await service._get_profile(uuid4())
        self.assertEqual(profile.cin, "")
        self.assertEqual(profile.basic, 0)

    async def test_get_profile_returns_existing_or_default(self):
        emp = _make_employee("Aarav Mehta", "EMP-2026-0001")
        session = MagicMock()
        session.scalar = AsyncMock(side_effect=[emp, None])
        service = PayrollService(session)
        profile = await service.get_profile(emp.id)
        self.assertEqual(profile.company, "Yatzar Creations Pvt. Ltd.")
        self.assertEqual(profile.basic, 0)

    async def test_get_month_overview_maps_real_employees_profiles_and_runs(self):
        emp1 = _make_employee("Aarav Mehta", "EMP-2026-0001")
        emp2 = _make_employee("Anaya Rao", "EMP-2026-0004")

        run1 = PayrollRun(
            id=uuid4(),
            employee_id=emp1.id,
            payroll_month=date(2026, 12, 1),
            status="published",
            version=1,
            gross_pay=48000.0,
            total_deductions=2000.0,
            net_pay=46000.0,
            details={"note": "Verified"},
            is_paid=False,
        )

        session = MagicMock()
        session.scalars = AsyncMock(
            side_effect=[
                [emp1, emp2],
                [],
                [run1],
            ]
        )

        service = PayrollService(session)
        with patch.object(
            service,
            "_monthly_attendance",
            AsyncMock(return_value=_make_attendance()),
        ):
            items = await service.get_month_overview("2026-12")

        self.assertEqual(len(items), 2)
        self.assertEqual(items[0].employee.employee_name, "Aarav Mehta")
        self.assertIsNotNone(items[0].run)
        self.assertEqual(items[0].run.status, "published")
        self.assertEqual(items[1].employee.employee_name, "Anaya Rao")
        self.assertIsNone(items[1].run)
        self.assertEqual(items[1].profile.cin, "")

    async def test_save_run_rejects_negative_net_pay_when_advancing(self):
        emp = _make_employee("Aarav Mehta", "EMP-2026-0001")
        session = MagicMock()
        session.scalar = AsyncMock(side_effect=[emp, None])
        service = PayrollService(session)

        payload = PayrollRunRequest(
            payroll_month="2026-12",
            status="reviewed",
            gross_pay=1000.0,
            total_deductions=2500.0,
            net_pay=-1500.0,
            details={},
        )
        with self.assertRaises(HTTPException) as ctx:
            await service.save_run(emp.id, payload, uuid4())
        self.assertEqual(ctx.exception.status_code, 400)

    async def test_save_run_create_correction_preserves_prior_paid_info(self):
        emp = _make_employee("Aarav Mehta", "EMP-2026-0001")
        existing = PayrollRun(
            id=uuid4(),
            employee_id=emp.id,
            payroll_month=date(2026, 12, 1),
            status="published",
            version=1,
            gross_pay=50000.0,
            total_deductions=2000.0,
            net_pay=48000.0,
            details={},
            is_paid=True,
            paid_at=datetime.now(timezone.utc),
            paid_note="UTR-1001",
        )
        session = MagicMock()
        session.scalar = AsyncMock(side_effect=[emp, existing])
        session.commit = AsyncMock()
        session.refresh = AsyncMock()

        service = PayrollService(session)
        payload = PayrollRunRequest(
            payroll_month="2026-12",
            status="published",
            create_correction=True,
            gross_pay=52000.0,
            total_deductions=2000.0,
            net_pay=50000.0,
            details={"note": "Bonus correction"},
        )
        res = await service.save_run(emp.id, payload, uuid4())
        self.assertEqual(res.version, 2)
        self.assertEqual(res.status, "draft")
        self.assertFalse(res.is_paid)
        self.assertEqual(res.details.get("prior_paid_version"), 1)
        self.assertEqual(res.details.get("prior_paid_net"), 48000.0)

    async def test_bulk_update_status_transitions_matching_runs(self):
        run = PayrollRun(
            id=uuid4(),
            employee_id=uuid4(),
            payroll_month=date(2026, 12, 1),
            status="reviewed",
            version=1,
            gross_pay=30000.0,
            total_deductions=1500.0,
            net_pay=28500.0,
            details={},
            is_paid=False,
        )
        session = MagicMock()
        session.scalars = AsyncMock(return_value=[run])
        session.commit = AsyncMock()
        session.refresh = AsyncMock()

        service = PayrollService(session)
        updated = await service.bulk_update_status(
            PayrollBulkStatusRequest(payroll_month="2026-12", target_status="approved"),
            uuid4(),
        )
        self.assertEqual(len(updated), 1)
        self.assertEqual(updated[0].status, "approved")

    async def test_record_payment_requires_published_and_updates_fields(self):
        draft_run = PayrollRun(
            id=uuid4(),
            employee_id=uuid4(),
            payroll_month=date(2026, 12, 1),
            status="approved",
            version=1,
            gross_pay=30000.0,
            total_deductions=1500.0,
            net_pay=28500.0,
            details={},
            is_paid=False,
        )
        session = MagicMock()
        session.scalar = AsyncMock(return_value=draft_run)
        service = PayrollService(session)

        with self.assertRaises(HTTPException) as ctx:
            await service.record_payment(
                draft_run.id, PayrollRecordPaymentRequest(paid_note="UTR-1"), uuid4()
            )
        self.assertEqual(ctx.exception.status_code, 400)

        published_run = PayrollRun(
            id=uuid4(),
            employee_id=uuid4(),
            payroll_month=date(2026, 12, 1),
            status="published",
            version=1,
            gross_pay=30000.0,
            total_deductions=1500.0,
            net_pay=28500.0,
            details={},
            is_paid=False,
        )
        session.scalar = AsyncMock(return_value=published_run)
        session.commit = AsyncMock()
        session.refresh = AsyncMock()

        res = await service.record_payment(
            published_run.id,
            PayrollRecordPaymentRequest(paid_note="NEFT-8899"),
            uuid4(),
        )
        self.assertTrue(res.is_paid)
        self.assertIsNotNone(res.paid_at)
        self.assertEqual(res.paid_note, "NEFT-8899")

    async def test_save_profile_maintains_dynamic_earnings_and_salary_history(self):
        emp = _make_employee("Aarav Mehta", "EMP-2026-0001")
        existing = PayrollProfile(
            id=uuid4(),
            employee_id=emp.id,
            company="Yatzar Creations Pvt. Ltd.",
            cin="",
            signatory="Payroll Administrator",
            basic=30000.0,
            hra=15000.0,
            allowance=10000.0,
            epf=1800.0,
            esi=0.0,
            pt=200.0,
            tds=0.0,
            effective_month="2026-10",
            earnings=[
                {"name": "Basic", "amount": 30000.0},
                {"name": "House rent allowance (HRA)", "amount": 15000.0},
                {"name": "Other allowance", "amount": 10000.0},
            ],
            salary_history=[
                {
                    "effective_month": "2026-10",
                    "earnings": [
                        {"name": "Basic", "amount": 30000.0},
                        {"name": "House rent allowance (HRA)", "amount": 15000.0},
                        {"name": "Other allowance", "amount": 10000.0},
                    ],
                    "monthly_gross": 55000.0,
                }
            ],
        )
        session = MagicMock()
        session.scalar = AsyncMock(side_effect=[emp, existing])
        session.commit = AsyncMock()
        session.refresh = AsyncMock()

        service = PayrollService(session)
        payload = PayrollProfileRequest(
            company="Yatzar Creations Pvt. Ltd.",
            cin="CIN-123",
            signatory="Payroll Administrator",
            effective_month="2026-12",
            salary_template="Engineering",
            earnings=[
                PayrollLineItemSchema(name="Basic", amount=35000),
                PayrollLineItemSchema(name="House rent allowance (HRA)", amount=17500),
                PayrollLineItemSchema(name="Special Bonus", amount=7500),
            ],
            epf=1800,
            esi=0,
            pt=200,
            tds=1000,
        )
        res = await service.save_profile(emp.id, payload, uuid4())
        self.assertEqual(res.effective_month, "2026-12")
        self.assertEqual(res.salary_template, "Engineering")
        self.assertEqual(len(res.salary_history), 2)
        self.assertEqual(res.salary_history[0].monthly_gross, 55000.0)
        self.assertEqual(res.salary_history[1].monthly_gross, 60000.0)
        self.assertEqual(res.basic, 35000.0)
        self.assertEqual(res.hra, 17500.0)
        self.assertEqual(res.allowance, 7500.0)

        # Month-aware resolution picks 2026-10 plan for 2026-11
        nov_profile = service._profile_for_month(res, "2026-11")
        self.assertEqual(nov_profile.effective_month, "2026-10")
        self.assertEqual(nov_profile.basic, 30000.0)

    async def test_list_my_published_payslips_returns_published_runs_with_daily_attendance(self):
        emp = _make_employee("Aarav Mehta", "EMP-2026-0001")
        published_run = PayrollRun(
            id=uuid4(),
            employee_id=emp.id,
            payroll_month=date(2026, 12, 1),
            status="published",
            version=1,
            gross_pay=50000.0,
            total_deductions=2000.0,
            net_pay=48000.0,
            details={},
            is_paid=True,
        )
        session = MagicMock()
        session.scalars = AsyncMock(return_value=[published_run])
        session.scalar = AsyncMock(return_value=None)
        service = PayrollService(session)

        shift = AttendanceShiftScaleResponse(
            office_name="Main",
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
        day_row = AttendanceDaySummaryResponse(
            attendance_date=date(2026, 12, 1),
            day_name="Tue",
            day_number=1,
            is_today=False,
            is_weekend=False,
            is_holiday=False,
            morning=AttendanceSlotResponse(status="present", label="", pending=False),
            afternoon=AttendanceSlotResponse(status="present", label="", pending=False),
            caption="Full day · Present",
        )
        monthly_mock = AttendanceMonthlySummaryResponse(
            employee_id=emp.id,
            employee_name=emp.employee_name,
            employee_code=emp.employee_code,
            today=date(2026, 12, 19),
            now_minutes=600,
            month="2026-12",
            month_start=date(2026, 12, 1),
            month_end=date(2026, 12, 31),
            shift=shift,
            days=[day_row],
            totals=AttendanceWeekTotalsResponse(
                payable_days=19.0,
                present_days=15.0,
                duty_days=1.0,
                leave_days=1.0,
                holiday_days=1.0,
                weekend_days=2.0,
                absent_days=1.0,
                pending_days=0.0,
                worked_minutes=8100,
                on_duty_credit_minutes=540,
                expected_minutes=8640,
                deviation_minutes=0,
            ),
        )
        with patch("yo.services.payroll.AttendanceService.get_monthly_summary", AsyncMock(return_value=monthly_mock)):
            items = await service.list_my_published_payslips(emp)

        self.assertEqual(len(items), 1)
        self.assertEqual(items[0].run.status, "published")
        self.assertEqual(items[0].attendance.present_days, 15.0)
        self.assertEqual(items[0].attendance.loss_of_pay_days, 1.0)
        self.assertEqual(len(items[0].attendance.days), 1)

    async def test_discard_draft_requires_draft_status_and_soft_deletes(self):
        reviewed_run = PayrollRun(
            id=uuid4(),
            employee_id=uuid4(),
            payroll_month=date(2026, 12, 1),
            status="reviewed",
            version=1,
            gross_pay=30000.0,
            total_deductions=1500.0,
            net_pay=28500.0,
            details={},
            is_paid=False,
        )
        session = MagicMock()
        session.scalar = AsyncMock(return_value=reviewed_run)
        service = PayrollService(session)

        with self.assertRaises(HTTPException) as ctx:
            await service.discard_draft(reviewed_run.id, uuid4())
        self.assertEqual(ctx.exception.status_code, 400)

        draft_run = PayrollRun(
            id=uuid4(),
            employee_id=uuid4(),
            payroll_month=date(2026, 12, 1),
            status="draft",
            version=1,
            gross_pay=30000.0,
            total_deductions=1500.0,
            net_pay=28500.0,
            details={},
            is_paid=False,
        )
        actor_id = uuid4()
        session.scalar = AsyncMock(return_value=draft_run)
        session.commit = AsyncMock()

        res = await service.discard_draft(draft_run.id, actor_id)
        self.assertEqual(res["deleted_id"], str(draft_run.id))
        self.assertIsNotNone(draft_run.deleted_at)
        self.assertEqual(draft_run.deleted_by, actor_id)
