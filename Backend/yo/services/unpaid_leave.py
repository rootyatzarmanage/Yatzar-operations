from dataclasses import dataclass
from datetime import date, timedelta
from typing import TYPE_CHECKING
from uuid import UUID

from sqlalchemy import case, func, select

from yo.core.leave_types import CASUAL_DAYS_PER_MONTH
from yo.models.attendance import AttendanceHoliday, AttendanceRequest

if TYPE_CHECKING:
    from yo.services.attendance import AttendanceService


FULL_DAY_SLOTS = ("morning", "afternoon")


@dataclass(frozen=True)
class UnpaidLeaveOutcome:
    day: date
    slots: tuple[str, ...]
    request: AttendanceRequest | None = None
    spans_holidays: bool = False


async def _casual_holiday_spans(
    attendance: "AttendanceService", employee_id: UUID, start: date, end: date,
) -> tuple[set[date], set[date]]:
    # Include the nearest approved Casual Leave on either side of the year
    # so a single holiday block can be split correctly between payroll months.
    days = (await attendance.session.scalars(
        select(AttendanceRequest.request_date).where(
            AttendanceRequest.employee_id == employee_id,
            AttendanceRequest.request_type == "leave",
            AttendanceRequest.leave_key == "casual",
            AttendanceRequest.status == "approved",
            AttendanceRequest.deleted_at.is_(None),
        )
        .group_by(AttendanceRequest.request_date)
        .having(func.sum(case((AttendanceRequest.slot == "full", 2), else_=1)) >= 2)
        .order_by(AttendanceRequest.request_date)
    )).all()
    pairs = [
        (left, right)
        for left, right in zip(days, days[1:])
        if left <= end and right >= start and (right - left).days >= 2
    ]
    if not pairs:
        return set(), set()

    named_holidays = set(await attendance.session.scalars(
        select(AttendanceHoliday.holiday_date).where(
            AttendanceHoliday.holiday_date.between(pairs[0][0], pairs[-1][1]),
            AttendanceHoliday.deleted_at.is_(None),
        )
    ))
    boundaries: set[date] = set()
    holiday_days: set[date] = set()
    for left, right in pairs:
        day = left + timedelta(days=1)
        holidays = []
        while day < right and (day.weekday() == 6 or day in named_holidays):
            holidays.append(day)
            day += timedelta(days=1)
        if day == right:
            boundaries.update((left, right))
            holiday_days.update(holiday for holiday in holidays if start <= holiday <= end)
    return boundaries, holiday_days


async def unpaid_leave_outcomes(
    attendance: "AttendanceService", employee_id: UUID, year: int,
    *, include_pending: bool = False,
) -> list[UnpaidLeaveOutcome]:
    start, end = date(year, 1, 1), date(year, 12, 31)
    statuses = ("approved", "pending") if include_pending else ("approved",)
    requests = (await attendance.session.scalars(
        select(AttendanceRequest).where(
            AttendanceRequest.employee_id == employee_id,
            AttendanceRequest.request_type == "leave",
            AttendanceRequest.leave_key.in_(("casual", "lwp")),
            AttendanceRequest.status.in_(statuses),
            AttendanceRequest.request_date.between(start, end),
            AttendanceRequest.deleted_at.is_(None),
        ).order_by(AttendanceRequest.status, AttendanceRequest.request_date, AttendanceRequest.created_at, AttendanceRequest.id)
    )).all()
    boundaries, holiday_days = await _casual_holiday_spans(attendance, employee_id, start, end)
    monthly_remaining: dict[int, int] = {}
    outcomes = [
        UnpaidLeaveOutcome(day, FULL_DAY_SLOTS, spans_holidays=True)
        for day in sorted(holiday_days)
    ]
    for request in requests:
        day = request.request_date
        slots = FULL_DAY_SLOTS if request.slot == "full" else (request.slot,)
        spans_holidays = request.leave_key == "casual" and request.status == "approved" and day in boundaries
        if request.leave_key == "casual" and not spans_holidays:
            remaining = monthly_remaining.get(day.month, CASUAL_DAYS_PER_MONTH * 2)
            paid = min(len(slots), remaining)
            monthly_remaining[day.month] = remaining - paid
            slots = slots[paid:]
        if slots:
            outcomes.append(UnpaidLeaveOutcome(day, slots, request, spans_holidays))

    return outcomes
