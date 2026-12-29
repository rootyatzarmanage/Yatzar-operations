from dataclasses import dataclass
from datetime import date
from typing import TYPE_CHECKING
from uuid import UUID

from sqlalchemy import select

from yo.models.attendance import AttendanceRequest

if TYPE_CHECKING:
    from yo.services.attendance import AttendanceService


@dataclass(frozen=True)
class UnpaidLeaveOutcome:
    request: AttendanceRequest
    slots: tuple[str, ...]


async def unpaid_leave_outcomes(
    attendance: "AttendanceService", employee_id: UUID, year: int,
    *, include_pending: bool = False,
) -> list[UnpaidLeaveOutcome]:
    statuses = ("approved", "pending") if include_pending else ("approved",)
    requests = (await attendance.session.scalars(
        select(AttendanceRequest).where(
            AttendanceRequest.employee_id == employee_id,
            AttendanceRequest.request_type == "leave",
            AttendanceRequest.leave_key.in_(("casual", "lwp")),
            AttendanceRequest.status.in_(statuses),
            AttendanceRequest.request_date.between(date(year, 1, 1), date(year, 12, 31)),
            AttendanceRequest.deleted_at.is_(None),
        ).order_by(AttendanceRequest.status, AttendanceRequest.request_date, AttendanceRequest.created_at, AttendanceRequest.id)
    )).all()
    annual_remaining = 0
    monthly_remaining: dict[int, int] = {}
    if any(request.leave_key == "casual" for request in requests):
        yearly = await attendance.get_yearly_leave_policy(year)
        annual_remaining = int(yearly.casual_leave_days * 2)
        for month in sorted({request.request_date.month for request in requests if request.leave_key == "casual"}):
            policy = await attendance.get_monthly_leave_policy(year, month)
            monthly_remaining[month] = int(policy.max_casual_leave_days * 2)

    outcomes = []
    for request in requests:
        slots = ("morning", "afternoon") if request.slot == "full" else (request.slot,)
        if request.leave_key == "casual":
            month = request.request_date.month
            paid = min(len(slots), annual_remaining, monthly_remaining[month])
            annual_remaining -= paid
            monthly_remaining[month] -= paid
            slots = slots[paid:]
        if slots:
            outcomes.append(UnpaidLeaveOutcome(request, slots))
    return outcomes
