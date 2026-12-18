from datetime import date, datetime, timedelta, timezone
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from yo.models.employee import Employee
from yo.models.payroll import PayrollProfile, PayrollRun
from yo.schemas.requests.payroll import (
    PayrollBulkStatusRequest,
    PayrollProfileRequest,
    PayrollRecordPaymentRequest,
    PayrollRunRequest,
)
from yo.schemas.responses.payroll import (
    PayrollAttendanceResponse,
    PayrollEmployeeMonthResponse,
    PayrollEmployeeResponse,
    PayrollPaymentItemResponse,
    PayrollProfileResponse,
    PayrollRunResponse,
)
from yo.services.attendance import AttendanceService


class PayrollService:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def list_employees(self) -> list[PayrollEmployeeResponse]:
        rows = await self.session.scalars(
            select(Employee)
            .where(Employee.status == 1, Employee.deleted_at.is_(None))
            .order_by(Employee.employee_name.asc(), Employee.employee_code.asc())
        )
        return [self._employee_response(employee) for employee in rows]

    async def get_employee_or_404(self, employee_id: UUID) -> Employee:
        employee = await self.session.scalar(
            select(Employee).where(
                Employee.id == employee_id,
                Employee.status == 1,
                Employee.deleted_at.is_(None),
            )
        )
        if employee is None:
            from yo.core.exceptions import NotFoundException

            raise NotFoundException("Employee", str(employee_id))
        return employee

    async def get_profile(self, employee_id: UUID) -> PayrollProfileResponse:
        await self.get_employee_or_404(employee_id)
        return await self._get_profile(employee_id)

    async def get_employee_month(
        self,
        employee_id: UUID,
        payroll_month: str,
    ) -> PayrollEmployeeMonthResponse:
        employee = await self.get_employee_or_404(employee_id)
        profile = await self._get_profile(employee_id)
        attendance = await self._monthly_attendance(employee, payroll_month)
        month_date = date.fromisoformat(f"{payroll_month}-01")
        run = await self.session.scalar(
            select(PayrollRun).where(
                PayrollRun.employee_id == employee_id,
                PayrollRun.payroll_month == month_date,
                PayrollRun.deleted_at.is_(None),
            )
        )
        return PayrollEmployeeMonthResponse(
            employee=self._employee_response(employee),
            profile=profile,
            attendance=attendance,
            run=self._run_response(run) if run is not None else None,
        )

    async def get_month_overview(
        self,
        payroll_month: str,
    ) -> list[PayrollEmployeeMonthResponse]:
        employees = list(
            await self.session.scalars(
                select(Employee)
                .where(Employee.status == 1, Employee.deleted_at.is_(None))
                .order_by(Employee.employee_name.asc(), Employee.employee_code.asc())
            )
        )
        if not employees:
            return []

        emp_ids = [employee.id for employee in employees]
        month_date = date.fromisoformat(f"{payroll_month}-01")
        profiles_rows = await self.session.scalars(
            select(PayrollProfile).where(
                PayrollProfile.employee_id.in_(emp_ids),
                PayrollProfile.deleted_at.is_(None),
            )
        )
        profile_by_emp = {
            row.employee_id: self._profile_response(row) for row in profiles_rows
        }

        runs_rows = await self.session.scalars(
            select(PayrollRun).where(
                PayrollRun.employee_id.in_(emp_ids),
                PayrollRun.payroll_month == month_date,
                PayrollRun.deleted_at.is_(None),
            )
        )
        run_by_emp = {row.employee_id: self._run_response(row) for row in runs_rows}

        result: list[PayrollEmployeeMonthResponse] = []
        for employee in employees:
            attendance = await self._monthly_attendance(employee, payroll_month)
            result.append(
                PayrollEmployeeMonthResponse(
                    employee=self._employee_response(employee),
                    profile=profile_by_emp.get(
                        employee.id, self._default_profile_response()
                    ),
                    attendance=attendance,
                    run=run_by_emp.get(employee.id),
                )
            )
        return result

    async def save_profile(
        self,
        employee_id: UUID,
        payload: PayrollProfileRequest,
        actor_id: UUID,
    ) -> PayrollProfileResponse:
        await self.get_employee_or_404(employee_id)
        profile = await self.session.scalar(
            select(PayrollProfile).where(
                PayrollProfile.employee_id == employee_id,
                PayrollProfile.deleted_at.is_(None),
            )
        )
        values = payload.model_dump()
        if profile is None:
            profile = PayrollProfile(employee_id=employee_id, **values)
            profile.created_by = actor_id
            self.session.add(profile)
        else:
            for key, value in values.items():
                setattr(profile, key, value)
            profile.updated_by = actor_id
        await self.session.commit()
        await self.session.refresh(profile)
        return self._profile_response(profile)

    async def save_run(
        self,
        employee_id: UUID,
        payload: PayrollRunRequest,
        actor_id: UUID,
    ) -> PayrollRunResponse:
        await self.get_employee_or_404(employee_id)
        payroll_month = date.fromisoformat(f"{payload.payroll_month}-01")
        run = await self.session.scalar(
            select(PayrollRun).where(
                PayrollRun.employee_id == employee_id,
                PayrollRun.payroll_month == payroll_month,
                PayrollRun.deleted_at.is_(None),
            )
        )
        details = dict(payload.details or {})
        if payload.create_correction and run is not None:
            if run.is_paid:
                details["prior_paid_version"] = run.version
                details["prior_paid_net"] = run.net_pay
            run.version = (run.version or 1) + 1
            run.status = "draft"
            run.is_paid = False
            run.paid_at = None
            run.paid_note = None
            run.paid_by = None
            run.gross_pay = payload.gross_pay
            run.total_deductions = payload.total_deductions
            run.net_pay = payload.net_pay
            run.details = details
            run.updated_by = actor_id
        else:
            if payload.status in {"reviewed", "approved", "published"} and payload.net_pay < 0:
                raise HTTPException(
                    status_code=400,
                    detail="Net pay cannot be negative before advancing payroll status",
                )
            values = {
                "status": payload.status,
                "gross_pay": payload.gross_pay,
                "total_deductions": payload.total_deductions,
                "net_pay": payload.net_pay,
                "details": details,
            }
            if run is None:
                run = PayrollRun(
                    employee_id=employee_id,
                    payroll_month=payroll_month,
                    version=1,
                    is_paid=False,
                    **values,
                )
                run.created_by = actor_id
                self.session.add(run)
            else:
                for key, value in values.items():
                    setattr(run, key, value)
                run.updated_by = actor_id
        await self.session.commit()
        await self.session.refresh(run)
        return self._run_response(run)

    async def bulk_update_status(
        self,
        payload: PayrollBulkStatusRequest,
        actor_id: UUID,
    ) -> list[PayrollRunResponse]:
        month_date = date.fromisoformat(f"{payload.payroll_month}-01")
        required_from = "reviewed" if payload.target_status == "approved" else "approved"
        runs = list(
            await self.session.scalars(
                select(PayrollRun).where(
                    PayrollRun.payroll_month == month_date,
                    PayrollRun.status == required_from,
                    PayrollRun.deleted_at.is_(None),
                )
            )
        )
        for run in runs:
            run.status = payload.target_status
            run.updated_by = actor_id
        await self.session.commit()
        for run in runs:
            await self.session.refresh(run)
        return [self._run_response(run) for run in runs]

    async def list_payments(
        self,
        payroll_month: str,
    ) -> list[PayrollPaymentItemResponse]:
        month_date = date.fromisoformat(f"{payroll_month}-01")
        rows = (
            await self.session.execute(
                select(PayrollRun, Employee)
                .join(Employee, Employee.id == PayrollRun.employee_id)
                .where(
                    PayrollRun.payroll_month == month_date,
                    PayrollRun.status == "published",
                    PayrollRun.deleted_at.is_(None),
                    Employee.status == 1,
                    Employee.deleted_at.is_(None),
                )
                .order_by(Employee.employee_name.asc(), Employee.employee_code.asc())
            )
        ).all()
        items: list[PayrollPaymentItemResponse] = []
        for run, employee in rows:
            details = run.details or {}
            prior_v = details.get("prior_paid_version")
            prior_net = details.get("prior_paid_net")
            items.append(
                PayrollPaymentItemResponse(
                    run=self._run_response(run),
                    employee=self._employee_response(employee),
                    prior_paid_version=int(prior_v) if prior_v is not None else None,
                    prior_paid_net=float(prior_net) if prior_net is not None else None,
                )
            )
        return items

    async def record_payment(
        self,
        run_id: UUID,
        payload: PayrollRecordPaymentRequest,
        actor_id: UUID,
    ) -> PayrollRunResponse:
        run = await self.session.scalar(
            select(PayrollRun).where(
                PayrollRun.id == run_id,
                PayrollRun.deleted_at.is_(None),
            )
        )
        if run is None:
            from yo.core.exceptions import NotFoundException

            raise NotFoundException("PayrollRun", str(run_id))
        if run.status != "published":
            raise HTTPException(
                status_code=400,
                detail="Only published payroll runs can be recorded as paid",
            )
        run.is_paid = True
        run.paid_at = datetime.now(timezone.utc)
        run.paid_by = actor_id
        run.paid_note = payload.paid_note.strip() if payload.paid_note else None
        run.updated_by = actor_id
        await self.session.commit()
        await self.session.refresh(run)
        return self._run_response(run)

    @staticmethod
    def _default_profile_response() -> PayrollProfileResponse:
        return PayrollProfileResponse(
            company="Yatzar Creations Pvt. Ltd.",
            cin="",
            signatory="Payroll Administrator",
            basic=0,
            hra=0,
            allowance=0,
            epf=0,
            esi=0,
            pt=0,
            tds=0,
        )

    async def _get_profile(self, employee_id: UUID) -> PayrollProfileResponse:
        profile = await self.session.scalar(
            select(PayrollProfile).where(
                PayrollProfile.employee_id == employee_id,
                PayrollProfile.deleted_at.is_(None),
            )
        )
        if profile is None:
            return self._default_profile_response()
        return self._profile_response(profile)

    async def _monthly_attendance(
        self,
        employee: Employee,
        payroll_month: str,
    ) -> PayrollAttendanceResponse:
        year, month = (int(part) for part in payroll_month.split("-"))
        days_in_month = (
            date(year + (month == 12), 1 if month == 12 else month + 1, 1)
            - timedelta(days=1)
        ).day
        first = date(year, month, 1)
        last = date(year, month, days_in_month)
        eligible = days_in_month
        if employee.date_of_joining and employee.date_of_joining > last:
            eligible = 0
        elif employee.date_of_joining and employee.date_of_joining >= first:
            eligible = days_in_month - employee.date_of_joining.day + 1

        attendance = AttendanceService(self.session)
        absent = leave = present = duty = holiday = weekend = pending = 0.0
        week_date = first - timedelta(days=(first.weekday() + 1) % 7)
        while week_date <= last:
            summary = await attendance.get_weekly_summary(employee, week_date)
            for day in summary.days:
                if first <= day.attendance_date <= last:
                    for slot in (day.morning, day.afternoon):
                        if slot.pending:
                            pending += 0.5
                        elif slot.status == "absent":
                            absent += 0.5
                        elif slot.status == "leave":
                            leave += 0.5
                        elif slot.status == "present":
                            present += 0.5
                        elif slot.status == "duty":
                            duty += 0.5
                        elif slot.status == "holiday":
                            holiday += 0.5
                        elif slot.status == "weekend":
                            weekend += 0.5
            week_date += timedelta(days=7)

        loss = absent + leave
        earned = max(0.0, eligible - loss)
        return PayrollAttendanceResponse(
            days_in_month=days_in_month,
            eligible_days=eligible,
            earned_days=earned,
            absent_days=absent,
            leave_days=leave,
            loss_of_pay_days=loss,
            present_days=present,
            duty_days=duty,
            holiday_days=holiday,
            weekend_days=weekend,
            pending_days=pending,
        )

    @staticmethod
    def _employee_response(employee: Employee) -> PayrollEmployeeResponse:
        return PayrollEmployeeResponse(
            id=employee.id,
            employee_code=employee.employee_code,
            employee_name=employee.employee_name or employee.display_name or employee.employee_code,
            date_of_birth=employee.date_of_birth,
            date_of_joining=employee.date_of_joining,
            designation=employee.designation,
            department=employee.department,
            bank_name=employee.bank_name,
            account_number=employee.account_number,
            ifsc_code=employee.ifsc_code,
            pan_number=employee.pan_number,
            aadhar_number=employee.aadhar_number,
            uan_number=employee.uan_number,
        )

    @staticmethod
    def _run_response(run: PayrollRun) -> PayrollRunResponse:
        return PayrollRunResponse(
            id=run.id,
            employee_id=run.employee_id,
            payroll_month=run.payroll_month,
            status=run.status or "draft",
            version=run.version or 1,
            gross_pay=run.gross_pay,
            total_deductions=run.total_deductions,
            net_pay=run.net_pay,
            details=run.details or {},
            is_paid=bool(run.is_paid),
            paid_at=run.paid_at,
            paid_note=run.paid_note,
            updated_at=run.updated_at,
        )

    @staticmethod
    def _profile_response(profile: PayrollProfile) -> PayrollProfileResponse:
        return PayrollProfileResponse(
            company=profile.company,
            cin=profile.cin,
            signatory=profile.signatory,
            signature=profile.signature,
            basic=profile.basic,
            hra=profile.hra,
            allowance=profile.allowance,
            epf=profile.epf,
            esi=profile.esi,
            pt=profile.pt,
            tds=profile.tds,
        )
