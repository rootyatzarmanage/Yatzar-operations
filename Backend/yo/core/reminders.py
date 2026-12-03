import calendar
from datetime import datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import select

from yo.core.config import settings
from yo.core.mail_schedule import aware, occurrence, reminder_offset
from yo.core.mail_worker_notify import notify_mail_worker
from yo.models.calendar_event import CalendarEvent
from yo.models.call import Call
from yo.models.control_panel import EmailNotificationSettings
from yo.models.meeting import Meeting
from yo.models.task import Task


GRACE = timedelta(minutes=5)


def _advance(value: datetime, frequency: str) -> datetime:
    local = aware(value).astimezone(ZoneInfo(settings.MAIL_TIMEZONE))
    frequency = (frequency or "none").lower()
    if frequency == "daily":
        local += timedelta(days=1)
    elif frequency == "weekly":
        local += timedelta(days=7)
    elif frequency in {"monthly", "yearly"}:
        step = 1 if frequency == "monthly" else 12
        month_index = local.year * 12 + local.month - 1 + step
        year, month = divmod(month_index, 12)
        local = local.replace(year=year, month=month + 1,
                              day=min(local.day, calendar.monthrange(year, month + 1)[1]))
    return local.astimezone(timezone.utc)


def _next_trigger(start, frequency, offset, now, end=None, processed=False):
    if start is None:
        return None
    start = aware(start)
    if (frequency or "none").lower() == "none" and end is not None and aware(end) < now - GRACE:
        return None
    candidate = occurrence(start, frequency, now, offset)
    trigger = candidate - offset
    if processed and trigger <= now:
        if (frequency or "none").lower() == "none":
            return None
        return _advance(candidate, frequency) - offset
    if trigger > now or now - trigger <= GRACE:
        return trigger
    if (frequency or "none").lower() == "none":
        return None
    return _advance(candidate, frequency) - offset


def compute_next_task_reminder_at(task, now, settings_row=None, processed=False):
    if task.deleted_at is not None or task.status.lower() in {"completed", "cancelled", "canceled"}:
        return None
    candidates = []
    lead = settings_row.tasks_popup_lead_minutes if settings_row else 0
    if task.due_date:
        today = now.astimezone(ZoneInfo(settings.MAIL_TIMEZONE)).date()
        if task.due_date > today:
            local = datetime.combine(task.due_date, time.min, tzinfo=ZoneInfo(settings.MAIL_TIMEZONE))
            due = local.astimezone(timezone.utc) - timedelta(minutes=lead)
            candidates.append(max(due, now) if due <= now else due)
        elif task.due_date == today and not processed:
            candidates.append(now)
    if task.reminder_enabled and task.reminder_at:
        repeat = "Daily" if task.repeat_enabled else "None"
        trigger = _next_trigger(task.reminder_at, repeat, timedelta(), now, processed=processed)
        if trigger is not None:
            candidates.append(trigger)
    return min(candidates, default=None)


def compute_next_meeting_reminder_at(meeting, now, settings_row=None, processed=False):
    lead = settings_row.meetings_lead_minutes if settings_row else 15
    at_time = settings_row.meetings_at_time_enabled if settings_row else True
    enabled = settings_row.meetings_enabled if settings_row else True
    if meeting.deleted_at is not None or not enabled:
        return None
    offsets = ([timedelta(minutes=lead)] if lead > 0 else []) + ([timedelta()] if at_time else [])
    values = [_next_trigger(meeting.starts_at, meeting.repeat_frequency, offset, now, meeting.ends_at, processed)
              for offset in offsets]
    return min((value for value in values if value is not None), default=None)


def compute_next_call_reminder_at(call, now, settings_row=None, processed=False):
    lead = settings_row.calls_lead_minutes if settings_row else 15
    at_time = settings_row.calls_at_time_enabled if settings_row else True
    enabled = settings_row.calls_enabled if settings_row else True
    if call.deleted_at is not None or not enabled:
        return None
    offsets = ([timedelta(minutes=lead)] if lead > 0 else []) + ([timedelta()] if at_time else [])
    values = []
    if call.call_status == "Scheduled":
        values.extend(_next_trigger(call.call_start_time, "None", offset, now, processed=processed) for offset in offsets)
    if call.follow_up_at is not None:
        values.extend(_next_trigger(call.follow_up_at, "None", offset, now, processed=processed) for offset in offsets)
    return min((value for value in values if value is not None), default=None)


def compute_next_calendar_event_reminder_at(event, now, processed=False):
    if event.deleted_at is not None:
        return None
    offsets = {reminder_offset(event.reminder), reminder_offset(event.guests_reminder)} - {None}
    values = []
    duration = aware(event.ends_at) - aware(event.starts_at)
    for offset in offsets:
        candidate = occurrence(event.starts_at, event.repeat_frequency, now, offset)
        trigger = candidate - offset
        if not processed and trigger <= now < candidate + duration:
            values.append(trigger)
        else:
            values.append(_next_trigger(
                event.starts_at, event.repeat_frequency, offset, now, event.ends_at, processed,
            ))
    return min((value for value in values if value is not None), default=None)


async def refresh_next_reminder_at(session, item, now=None, settings_row=None, settings_loaded=False, processed=False):
    now = now or datetime.now(timezone.utc)
    if not settings_loaded:
        settings_row = await session.scalar(select(EmailNotificationSettings).where(
            EmailNotificationSettings.recipient_type == "template",
            EmailNotificationSettings.deleted_at.is_(None),
        ))
    if isinstance(item, Task):
        item.next_reminder_at = compute_next_task_reminder_at(item, now, settings_row, processed)
    elif isinstance(item, Meeting):
        item.next_reminder_at = compute_next_meeting_reminder_at(item, now, settings_row, processed)
    elif isinstance(item, Call):
        item.next_reminder_at = compute_next_call_reminder_at(item, now, settings_row, processed)
    elif isinstance(item, CalendarEvent):
        item.next_reminder_at = compute_next_calendar_event_reminder_at(item, now, processed)
    await session.flush()
    await notify_mail_worker(session)
    return item.next_reminder_at
