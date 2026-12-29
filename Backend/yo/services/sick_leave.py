from __future__ import annotations

from calendar import monthrange
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import TYPE_CHECKING
from uuid import UUID

from sqlalchemy import func, select

from yo.core.leave_types import MEDICAL_DAYS_PER_MONTH
from yo.models.attendance import AttendanceLeaveAttachment, AttendanceRequest

if TYPE_CHECKING:
    from yo.services.attendance import AttendanceService


def sick_document_due_date(day: date) -> date:
    return day.replace(day=monthrange(day.year, day.month)[1])


@dataclass(frozen=True)
class SickLeaveOutcome:
    request: AttendanceRequest
    loss_slots: tuple[str, ...] = ()
    awaiting_document: bool = False


async def _medical_requests(
    attendance: AttendanceService, employee_id: UUID, start: date, end: date | None = None,
):
    first_document = (
        select(func.min(AttendanceLeaveAttachment.created_at))
        .where(AttendanceLeaveAttachment.request_id == AttendanceRequest.id)
        .scalar_subquery()
    )
    query = select(AttendanceRequest, first_document).where(
        AttendanceRequest.employee_id == employee_id,
        AttendanceRequest.deleted_at.is_(None),
        AttendanceRequest.request_type == "leave",
        AttendanceRequest.leave_key == "sick",
        AttendanceRequest.status.in_(("approved", "pending")),
        AttendanceRequest.request_date >= start,
    )
    if end is not None:
        query = query.where(AttendanceRequest.request_date <= end)
    return (await attendance.session.execute(query)).all()


def _has_timely_proof(
    attendance: AttendanceService, due: date, first_upload: datetime | None,
) -> bool:
    cutoff = attendance.local_date_minutes_to_utc(due + timedelta(days=1), 0)
    return first_upload is not None and first_upload < cutoff


async def sick_leave_outcomes(
    attendance: AttendanceService, employee_id: UUID, year: int,
) -> list[SickLeaveOutcome]:
    today = attendance.now_local().date()
    outcomes = []
    for request, first_upload in await _medical_requests(
        attendance, employee_id, date(year, 1, 1), date(year, 12, 31),
    ):
        if request.status != "approved" or not request.sick_document_required:
            continue
        due = sick_document_due_date(request.request_date)
        if _has_timely_proof(attendance, due, first_upload):
            continue
        if today <= due:
            outcomes.append(SickLeaveOutcome(request, awaiting_document=True))
        else:
            slots = ("morning", "afternoon") if request.slot == "full" else (request.slot,)
            outcomes.append(SickLeaveOutcome(request, loss_slots=slots))
    return outcomes


def _month_number(day: date) -> int:
    return day.year * 12 + day.month


async def medical_available_days(
    attendance: AttendanceService, employee_id: UUID, eligibility: date | None, period: date,
) -> float:
    if eligibility is None or period < eligibility:
        return 0.0

    today = attendance.now_local().date()
    used_by_month: dict[int, float] = defaultdict(float)
    for request, first_upload in await _medical_requests(attendance, employee_id, eligibility):
        due = sick_document_due_date(request.request_date)
        if request.sick_document_required and today > due and not _has_timely_proof(attendance, due, first_upload):
            continue
        used_by_month[_month_number(request.request_date)] += 1.0 if request.slot == "full" else 0.5

    starting_month = _month_number(eligibility)
    target_month = _month_number(period)
    used = sum(days for month, days in used_by_month.items() if month <= target_month)
    available = (target_month - starting_month + 1) * MEDICAL_DAYS_PER_MONTH - used
    # A new request must also leave enough credits for existing later bookings.
    for month, days in sorted(used_by_month.items()):
        if month > target_month:
            used += days
            available = min(available, (month - starting_month + 1) * MEDICAL_DAYS_PER_MONTH - used)
    return max(0.0, available)
