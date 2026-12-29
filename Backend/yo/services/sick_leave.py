from __future__ import annotations

from calendar import monthrange
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, timedelta
from typing import TYPE_CHECKING
from uuid import UUID

from sqlalchemy import func, or_, select

from yo.models.attendance import AttendanceLeaveAttachment, AttendanceRequest

if TYPE_CHECKING:
    from yo.services.attendance import AttendanceService


def sick_document_due_date(day: date) -> date:
    return day.replace(day=monthrange(day.year, day.month)[1])


@dataclass(frozen=True)
class SickLeaveOutcome:
    request: AttendanceRequest
    casual_slots: tuple[str, ...] = ()
    loss_slots: tuple[str, ...] = ()
    awaiting_document: bool = False


async def sick_leave_outcomes(
    attendance: AttendanceService, employee_id: UUID, year: int,
) -> list[SickLeaveOutcome]:
    today = attendance.now_local().date()
    first_document = (
        select(func.min(AttendanceLeaveAttachment.created_at))
        .where(AttendanceLeaveAttachment.request_id == AttendanceRequest.id)
        .scalar_subquery()
    )
    rows = (
        await attendance.session.execute(
            select(AttendanceRequest, first_document)
            .where(
                AttendanceRequest.employee_id == employee_id,
                AttendanceRequest.deleted_at.is_(None),
                AttendanceRequest.request_type == "leave",
                AttendanceRequest.request_date.between(date(year, 1, 1), date(year, 12, 31)),
                or_(
                    (AttendanceRequest.leave_key == "casual") & AttendanceRequest.status.in_(("approved", "pending")),
                    (AttendanceRequest.status == "approved")
                    & (AttendanceRequest.leave_key == "sick")
                    & AttendanceRequest.sick_document_required.is_(True),
                ),
            )
            .order_by(AttendanceRequest.request_date, AttendanceRequest.created_at, AttendanceRequest.id)
        )
    ).all()
    casual_used: dict[int, int] = defaultdict(int)
    undocumented: dict[int, list[AttendanceRequest]] = defaultdict(list)
    outcomes: list[SickLeaveOutcome] = []
    for request, first_upload in rows:
        month = request.request_date.month
        if request.leave_key == "casual":
            casual_used[month] += 2 if request.slot == "full" else 1
            continue
        due = sick_document_due_date(request.request_date)
        cutoff = attendance.local_date_minutes_to_utc(due + timedelta(days=1), 0)
        if first_upload is not None and first_upload < cutoff:
            continue
        if today <= due:
            outcomes.append(SickLeaveOutcome(request, awaiting_document=True))
        else:
            undocumented[month].append(request)

    if not undocumented:
        return outcomes

    yearly = await attendance.get_yearly_leave_policy(year)
    months = casual_used.keys() | undocumented.keys()
    monthly_caps = {
        month: int((await attendance.get_monthly_leave_policy(year, month)).max_casual_leave_days * 2)
        for month in months
    }
    annual_available = max(0, int(yearly.casual_leave_days * 2) - sum(
        min(used, monthly_caps[month]) for month, used in casual_used.items()
    ))
    for month, requests in sorted(undocumented.items()):
        monthly_available = max(0, monthly_caps[month] - casual_used[month])
        for request in requests:
            slots = ("morning", "afternoon") if request.slot == "full" else (request.slot,)
            paid = min(annual_available, monthly_available, len(slots))
            outcomes.append(SickLeaveOutcome(request, slots[:paid], slots[paid:]))
            annual_available -= paid
            monthly_available -= paid
    return outcomes
