import re
import calendar
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from yo.core.config import settings


def aware(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=ZoneInfo(settings.MAIL_TIMEZONE))
    return value.astimezone(timezone.utc)


def reminder_offset(value: str | None) -> timedelta | None:
    value = (value or "").strip().lower()
    if value in {"at time of call", "at time of meeting", "at start time"}:
        return timedelta()
    match = re.fullmatch(r"(\d+) (minute|hour|day)s? before", value)
    if not match:
        return None
    return timedelta(**{match[2] + "s": int(match[1])})


def validate_reminder(value: str | None) -> str | None:
    if value and value.strip().lower() != "none" and reminder_offset(value) is None:
        raise ValueError("Use None, At time of meeting/call, or a lead time such as 5 minutes before.")
    return value


def occurrence(start, frequency, now, lead=timedelta()):
    """Latest occurrence whose reminder could be due (no historical replay)."""
    start = aware(start).astimezone(ZoneInfo(settings.MAIL_TIMEZONE))
    horizon = (now + lead).astimezone(start.tzinfo)
    frequency = (frequency or "none").lower()
    if start > horizon or frequency == "none":
        return start.astimezone(timezone.utc)
    if frequency in {"daily", "weekly"}:
        days = 1 if frequency == "daily" else 7
        count = max(0, (horizon.date() - start.date()).days // days)
        result = start + timedelta(days=count * days)
        if result > horizon:
            result -= timedelta(days=days)
    elif frequency in {"monthly", "yearly"}:
        step = 1 if frequency == "monthly" else 12
        months = (horizon.year - start.year) * 12 + horizon.month - start.month
        count = max(0, months // step)

        def at(index):
            year, month = divmod(start.year * 12 + start.month - 1 + index * step, 12)
            return start.replace(year=year, month=month + 1,
                                 day=min(start.day, calendar.monthrange(year, month + 1)[1]))

        result = at(count)
        if result > horizon and count:
            result = at(count - 1)
    else:
        return start.astimezone(timezone.utc)
    return result.astimezone(timezone.utc)
