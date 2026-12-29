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
    PayrollLineItemResponse,
    PayrollPaymentItemResponse,
    PayrollProfileResponse,
    PayrollRunResponse,
    PayrollSalaryHistoryResponse,
)
from yo.services.attendance import AttendanceService
from yo.services.sick_leave import sick_leave_outcomes
from yo.services.unpaid_leave import unpaid_leave_outcomes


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
        profile = self._profile_for_month(await self._get_profile(employee_id), payroll_month)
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
            emp_profile = self._profile_for_month(
                profile_by_emp.get(employee.id, self._default_profile_response()),
                payroll_month,
            )
            result.append(
                PayrollEmployeeMonthResponse(
                    employee=self._employee_response(employee),
                    profile=emp_profile,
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

        if payload.earnings:
            seen_names: set[str] = set()
            normalized_earnings: list[dict] = []
            for item in payload.earnings:
                clean_name = " ".join(item.name.split())
                if not clean_name:
                    raise HTTPException(
                        status_code=400,
                        detail="Each salary component must have a name",
                    )
                key = clean_name.lower()
                if key in seen_names:
                    raise HTTPException(
                        status_code=400,
                        detail="Each salary component must have a unique name",
                    )
                seen_names.add(key)
                normalized_earnings.append(
                    {"name": clean_name, "amount": round(float(item.amount), 2)}
                )
            basic = 0.0
            hra = 0.0
            allowance = 0.0
            for item in normalized_earnings:
                lower = item["name"].lower()
                if lower == "basic":
                    basic += item["amount"]
                elif lower in {"hra", "house rent allowance (hra)", "house rent allowance"}:
                    hra += item["amount"]
                else:
                    allowance += item["amount"]
            basic = round(basic, 2)
            hra = round(hra, 2)
            allowance = round(allowance, 2)
        else:
            basic = round(float(payload.basic), 2)
            hra = round(float(payload.hra), 2)
            allowance = round(float(payload.allowance), 2)
            normalized_earnings = [
                {"name": "Basic", "amount": basic},
                {"name": "House rent allowance (HRA)", "amount": hra},
                {"name": "Other allowance", "amount": allowance},
            ]

        existing_history = (
            list(profile.salary_history or [])
            if profile is not None
            else []
        )
        history_by_month: dict[str, dict] = {}
        base_history = (
            [item.model_dump() for item in payload.salary_history]
            if payload.salary_history
            else existing_history
        )
        for entry in base_history:
            eff = entry.get("effective_month")
            if isinstance(eff, str) and eff:
                history_by_month[eff] = {
                    "effective_month": eff,
                    "earnings": list(entry.get("earnings") or []),
                    "monthly_gross": round(float(entry.get("monthly_gross") or 0), 2),
                }

        effective_month = payload.effective_month or (
            profile.effective_month if profile is not None else None
        )
        if effective_month:
            monthly_gross = round(
                sum(float(item["amount"]) for item in normalized_earnings), 2
            )
            history_by_month[effective_month] = {
                "effective_month": effective_month,
                "earnings": normalized_earnings,
                "monthly_gross": monthly_gross,
            }

        sorted_history = [
            history_by_month[key] for key in sorted(history_by_month.keys())
        ]

        values = {
            "company": payload.company,
            "cin": payload.cin,
            "signatory": payload.signatory,
            "signature": payload.signature,
            "basic": basic,
            "hra": hra,
            "allowance": allowance,
            "epf": round(float(payload.epf), 2),
            "esi": round(float(payload.esi), 2),
            "pt": round(float(payload.pt), 2),
            "tds": round(float(payload.tds), 2),
            "effective_month": effective_month,
            "salary_template": (
                payload.salary_template.strip()
                if payload.salary_template and payload.salary_template.strip()
                else None
            ),
            "earnings": normalized_earnings,
            "salary_history": sorted_history,
        }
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
        await self._validate_leave_for_run(
            employee_id, payroll_month, details, publishing=payload.status == "published" and not payload.create_correction,
        )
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

    async def discard_draft(
        self,
        run_id: UUID,
        actor_id: UUID,
    ) -> dict[str, str]:
        run = await self.session.scalar(
            select(PayrollRun).where(
                PayrollRun.id == run_id,
                PayrollRun.deleted_at.is_(None),
            )
        )
        if run is None:
            from yo.core.exceptions import NotFoundException

            raise NotFoundException("PayrollRun", str(run_id))
        if (run.status or "draft") != "draft":
            raise HTTPException(
                status_code=400,
                detail="Only draft payroll runs can be discarded",
            )
        run.deleted_at = datetime.now(timezone.utc)
        run.deleted_by = actor_id
        run.updated_by = actor_id
        await self.session.commit()
        return {"deleted_id": str(run_id)}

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
            await self._validate_leave_for_run(
                run.employee_id, month_date, run.details or {}, publishing=payload.target_status == "published",
            )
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

    async def list_my_published_payslips(
        self,
        employee: Employee,
    ) -> list[PayrollEmployeeMonthResponse]:
        runs = list(
            await self.session.scalars(
                select(PayrollRun)
                .where(
                    PayrollRun.employee_id == employee.id,
                    PayrollRun.status == "published",
                    PayrollRun.deleted_at.is_(None),
                )
                .order_by(PayrollRun.payroll_month.desc())
            )
        )
        if not runs:
            return []

        base_profile = await self._get_profile(employee.id)
        emp_resp = self._employee_response(employee)
        result: list[PayrollEmployeeMonthResponse] = []
        for run in runs:
            month_str = run.payroll_month.strftime("%Y-%m")
            month_profile = self._profile_for_month(base_profile, month_str)
            attendance = await self._monthly_attendance(employee, month_str)
            result.append(
                PayrollEmployeeMonthResponse(
                    employee=emp_resp,
                    profile=month_profile,
                    attendance=attendance,
                    run=self._run_response(run),
                )
            )
        return result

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
            effective_month=None,
            salary_template=None,
            earnings=[
                PayrollLineItemResponse(name="Basic", amount=0),
                PayrollLineItemResponse(name="House rent allowance (HRA)", amount=0),
                PayrollLineItemResponse(name="Other allowance", amount=0),
            ],
            salary_history=[],
        )

    @staticmethod
    def _profile_for_month(
        profile: PayrollProfileResponse,
        payroll_month: str,
    ) -> PayrollProfileResponse:
        if not profile.salary_history:
            return profile
        matching = [
            entry
            for entry in profile.salary_history
            if entry.effective_month <= payroll_month
        ]
        if not matching:
            return profile.model_copy(
                update={
                    "basic": 0.0,
                    "hra": 0.0,
                    "allowance": 0.0,
                    "earnings": [],
                }
            )
        latest = max(matching, key=lambda entry: entry.effective_month)
        basic = 0.0
        hra = 0.0
        allowance = 0.0
        for item in latest.earnings:
            lower = item.name.strip().lower()
            if lower == "basic":
                basic += item.amount
            elif lower in {"hra", "house rent allowance (hra)", "house rent allowance"}:
                hra += item.amount
            else:
                allowance += item.amount
        return profile.model_copy(
            update={
                "basic": round(basic, 2),
                "hra": round(hra, 2),
                "allowance": round(allowance, 2),
                "effective_month": latest.effective_month,
                "earnings": list(latest.earnings),
            }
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

    async def _validate_leave_for_run(
        self, employee_id: UUID, month: date, details: dict, *, publishing: bool,
    ) -> None:
        attendance = AttendanceService(self.session)
        outcomes = [
            outcome for outcome in await sick_leave_outcomes(attendance, employee_id, month.year)
            if outcome.request.request_date.month == month.month
        ]
        if publishing and any(outcome.awaiting_document for outcome in outcomes):
            raise HTTPException(
                status_code=409,
                detail="Sick Leave proof is outstanding. Wait until the upload deadline or until proof is uploaded before publishing.",
            )
        sick_loss = sum(len(outcome.loss_slots) for outcome in outcomes) / 2
        unpaid_loss = sum(
            len(outcome.slots)
            for outcome in await unpaid_leave_outcomes(attendance, employee_id, month.year)
            if outcome.request.request_date.month == month.month
        ) / 2
        required_loss = sick_loss + unpaid_loss
        unpaid_leave = details.get("unpaid_leave_days", 0)
        if (
            details.get("sick_document_loss_days", 0) != sick_loss
            or details.get("leave_without_pay_days", 0) != unpaid_loss
            or (required_loss and (not isinstance(unpaid_leave, (int, float)) or not unpaid_leave >= required_loss))
        ):
            raise HTTPException(
                status_code=409,
                detail="Leave loss of pay has changed. Refresh the payroll draft and save it before proceeding.",
            )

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
        monthly_summary = await attendance.get_monthly_summary(
            employee,
            year=year,
            month=month,
        )
        totals = monthly_summary.totals
        loss = totals.absent_days
        earned = max(0.0, eligible - loss)
        return PayrollAttendanceResponse(
            days_in_month=days_in_month,
            eligible_days=eligible,
            earned_days=earned,
            absent_days=totals.absent_days,
            leave_days=totals.leave_days,
            loss_of_pay_days=loss,
            sick_document_loss_days=totals.sick_document_loss_days,
            leave_without_pay_days=totals.leave_without_pay_days,
            present_days=totals.present_days,
            duty_days=totals.duty_days,
            holiday_days=totals.holiday_days,
            weekend_days=totals.weekend_days,
            pending_days=totals.pending_days,
            days=monthly_summary.days,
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
            work_location=getattr(employee, "work_location", None),
            bank_name=employee.bank_name,
            bank_branch=employee.bank_branch,
            esi_number=employee.esi_number,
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
        raw_earnings = getattr(profile, "earnings", None) or []
        if raw_earnings:
            earnings = [
                PayrollLineItemResponse(
                    name=str(item.get("name", "")),
                    amount=float(item.get("amount", 0)),
                )
                for item in raw_earnings
                if isinstance(item, dict)
            ]
        else:
            earnings = [
                PayrollLineItemResponse(name="Basic", amount=float(profile.basic or 0)),
                PayrollLineItemResponse(
                    name="House rent allowance (HRA)",
                    amount=float(profile.hra or 0),
                ),
                PayrollLineItemResponse(
                    name="Other allowance",
                    amount=float(profile.allowance or 0),
                ),
            ]

        raw_history = getattr(profile, "salary_history", None) or []
        history: list[PayrollSalaryHistoryResponse] = []
        for entry in raw_history:
            if not isinstance(entry, dict) or not entry.get("effective_month"):
                continue
            entry_earnings = [
                PayrollLineItemResponse(
                    name=str(item.get("name", "")),
                    amount=float(item.get("amount", 0)),
                )
                for item in (entry.get("earnings") or [])
                if isinstance(item, dict)
            ]
            gross = entry.get("monthly_gross")
            if gross is None:
                gross = sum(item.amount for item in entry_earnings)
            history.append(
                PayrollSalaryHistoryResponse(
                    effective_month=str(entry["effective_month"]),
                    earnings=entry_earnings,
                    monthly_gross=round(float(gross), 2),
                )
            )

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
            effective_month=getattr(profile, "effective_month", None),
            salary_template=getattr(profile, "salary_template", None),
            earnings=earnings,
            salary_history=history,
        )
