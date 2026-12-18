from datetime import date, datetime, timezone
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import uuid4

from fastapi import HTTPException

from yo.models.payroll import PayrollRun
from yo.schemas.requests.payroll import (
    PayrollBulkStatusRequest,
    PayrollRecordPaymentRequest,
    PayrollRunRequest,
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
