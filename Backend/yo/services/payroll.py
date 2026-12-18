from datetime import date, timedelta
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from yo.models.employee import Employee
from yo.models.payroll import PayrollProfile, PayrollRun
from yo.schemas.requests.payroll import PayrollProfileRequest, PayrollRunRequest
from yo.schemas.responses.payroll import (
    PayrollAttendanceResponse,
    PayrollEmployeeMonthResponse,
    PayrollEmployeeResponse,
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

    async def get_employee_month(
        self,
        employee_id: UUID,
        payroll_month: str,
    ) -> PayrollEmployeeMonthResponse:
        employee = await self.get_employee_or_404(employee_id)
        profile = await self._get_profile(employee_id)
        attendance = await self._monthly_attendance(employee, payroll_month)
        return PayrollEmployeeMonthResponse(
            employee=self._employee_response(employee),
            profile=profile,
            attendance=attendance,
        )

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
        values = {
            "gross_pay": payload.gross_pay,
            "total_deductions": payload.total_deductions,
            "net_pay": payload.net_pay,
            "details": payload.details,
        }
        if run is None:
            run = PayrollRun(
                employee_id=employee_id,
                payroll_month=payroll_month,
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
        return PayrollRunResponse(
            id=run.id,
            employee_id=run.employee_id,
            payroll_month=run.payroll_month,
            gross_pay=run.gross_pay,
            total_deductions=run.total_deductions,
            net_pay=run.net_pay,
        )

    async def _get_profile(self, employee_id: UUID) -> PayrollProfileResponse:
        profile = await self.session.scalar(
            select(PayrollProfile).where(
                PayrollProfile.employee_id == employee_id,
                PayrollProfile.deleted_at.is_(None),
            )
        )
        if profile is None:
            return PayrollProfileResponse(
                company="Yatzar Creations Pvt. Ltd.",
                cin="DEMO-CIN",
                signatory="Payroll Administrator",
                basic=0,
                hra=0,
                allowance=0,
                epf=0,
                esi=0,
                pt=0,
                tds=0,
            )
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
