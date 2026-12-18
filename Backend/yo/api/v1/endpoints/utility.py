from datetime import datetime, timezone
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select

from yo.core.auth.dependencies import CurrentUser
from yo.core.database.dependencies import DatabaseSession
from yo.core.schemas.responses import SuccessResponse
from yo.models.user import User
from yo.models.activity_workflow import UserNotification
from yo.models.utility import Announcement, AnnouncementRecipient, UserCustomReminder, UserStickyNote
from yo.schemas.requests.utility import AnnouncementCreateRequest, ReminderCompletionRequest, UtilityDataRequest
from yo.schemas.responses.utility import (
    AnnouncementRecipientResponse,
    AnnouncementResponse,
    TriggeredReminderResponse,
    UtilityDataResponse,
)

router = APIRouter(tags=["Utility Dock", "Announcements"])


def require_super_admin(current_user: CurrentUser):
    if not current_user.role or current_user.role.name != "Super Admin":
        raise HTTPException(status_code=403, detail="Super Admin role required")


@router.get("/utility/data", response_model=SuccessResponse[UtilityDataResponse])
async def get_utility_data(session: DatabaseSession, current_user: CurrentUser):
    notes = list(await session.scalars(select(UserStickyNote).where(UserStickyNote.user_id == current_user.id).order_by(UserStickyNote.updated_at.desc())))
    reminders = list(await session.scalars(select(UserCustomReminder).where(UserCustomReminder.user_id == current_user.id).order_by(UserCustomReminder.due_at.asc())))
    return SuccessResponse(data=UtilityDataResponse(
        notes=notes, reminders=reminders,
    ))


@router.put("/utility/data", response_model=SuccessResponse[UtilityDataResponse])
async def save_utility_data(payload: UtilityDataRequest, session: DatabaseSession, current_user: CurrentUser):
    existing_notes = {
        item.id: item for item in await session.scalars(
            select(UserStickyNote).where(UserStickyNote.user_id == current_user.id).with_for_update()
        )
    }
    submitted_note_ids = {item.id for item in payload.notes}
    for note_id, note in existing_notes.items():
        if note_id not in submitted_note_ids:
            await session.delete(note)
    for item in payload.notes:
        note = existing_notes.get(item.id)
        if note is None:
            session.add(UserStickyNote(id=item.id, user_id=current_user.id, title=item.title, content=item.content))
        else:
            note.title = item.title
            note.content = item.content

    existing_reminders = {
        item.id: item for item in await session.scalars(
            select(UserCustomReminder).where(UserCustomReminder.user_id == current_user.id).with_for_update()
        )
    }
    submitted_reminder_ids = {item.id for item in payload.reminders}
    for reminder_id, reminder in existing_reminders.items():
        if reminder_id not in submitted_reminder_ids:
            await session.delete(reminder)
    for item in payload.reminders:
        reminder = existing_reminders.get(item.id)
        if reminder is None:
            session.add(UserCustomReminder(
                id=item.id, user_id=current_user.id, title=item.title,
                due_at=item.due_at, completed=item.completed,
            ))
        else:
            reminder.title = item.title
            reminder.due_at = item.due_at
            reminder.completed = item.completed
    await session.flush()
    return SuccessResponse(data=UtilityDataResponse(notes=payload.notes, reminders=payload.reminders))


@router.get("/utility/reminders", response_model=SuccessResponse[list[TriggeredReminderResponse]])
async def list_utility_reminders(session: DatabaseSession, current_user: CurrentUser):
    rows = list(await session.scalars(select(UserNotification).where(
        UserNotification.user_id == current_user.id,
        UserNotification.dedupe_key.like("reminder:%"),
    ).order_by(UserNotification.read_at.asc().nulls_first(), UserNotification.created_at.desc()).limit(500)))
    return SuccessResponse(data=[TriggeredReminderResponse(
        id=row.id, source_type=row.source_type.removeprefix("reminder:"), source_id=row.source_id,
        title=row.title, message=row.message, target_path=row.target_path,
        due_at=row.created_at, completed=row.read_at is not None, created_at=row.created_at,
    ) for row in rows])


@router.patch("/utility/reminders/{reminder_id}", response_model=SuccessResponse[TriggeredReminderResponse])
async def update_utility_reminder(
    reminder_id: UUID, payload: ReminderCompletionRequest,
    session: DatabaseSession, current_user: CurrentUser,
):
    row = await session.scalar(select(UserNotification).where(
        UserNotification.id == reminder_id, UserNotification.user_id == current_user.id,
        UserNotification.dedupe_key.like("reminder:%"),
    ).with_for_update())
    if row is None:
        raise HTTPException(404, "Reminder not found")
    row.read_at = (row.read_at or datetime.now(timezone.utc)) if payload.completed else None
    await session.flush()
    return SuccessResponse(data=TriggeredReminderResponse(
        id=row.id, source_type=row.source_type.removeprefix("reminder:"), source_id=row.source_id,
        title=row.title, message=row.message, target_path=row.target_path,
        due_at=row.created_at, completed=row.read_at is not None, created_at=row.created_at,
    ))


@router.delete("/utility/reminders/{reminder_id}", response_model=SuccessResponse[dict[str, str]])
async def delete_utility_reminder(reminder_id: UUID, session: DatabaseSession, current_user: CurrentUser):
    row = await session.scalar(select(UserNotification).where(
        UserNotification.id == reminder_id, UserNotification.user_id == current_user.id,
        UserNotification.dedupe_key.like("reminder:%"),
    ).with_for_update())
    if row is None:
        raise HTTPException(404, "Reminder not found")
    await session.delete(row)
    return SuccessResponse(data={"deleted_id": str(reminder_id)})


@router.get("/announcements/recipients", response_model=SuccessResponse[list[AnnouncementRecipientResponse]])
async def list_announcement_recipients(session: DatabaseSession, current_user: CurrentUser):
    require_super_admin(current_user)
    users = list(await session.scalars(select(User).where(
        User.is_active.is_(True), User.deleted_at.is_(None),
    ).order_by(User.first_name, User.last_name, User.email)))
    return SuccessResponse(data=[AnnouncementRecipientResponse(
        user_id=user.id,
        name=(f"{user.first_name or ''} {user.last_name or ''}".strip() or user.username),
        email=user.email,
    ) for user in users])


@router.get("/announcements", response_model=SuccessResponse[list[AnnouncementResponse]])
async def list_announcements(session: DatabaseSession, current_user: CurrentUser):
    items = await session.execute(select(Announcement, AnnouncementRecipient.read_at).join(
        AnnouncementRecipient, AnnouncementRecipient.announcement_id == Announcement.id,
    ).where(AnnouncementRecipient.user_id == current_user.id).order_by(Announcement.created_at.desc()))
    return SuccessResponse(data=[AnnouncementResponse(
        id=item.id, title=item.title, message=item.message, created_at=item.created_at, read_at=read_at,
    ) for item, read_at in items])


@router.get("/announcements/sent", response_model=SuccessResponse[list[AnnouncementResponse]])
async def list_sent_announcements(session: DatabaseSession, current_user: CurrentUser):
    require_super_admin(current_user)
    items = list(await session.scalars(select(Announcement).where(
        Announcement.created_by == current_user.id,
    ).order_by(Announcement.created_at.desc()).limit(500)))
    return SuccessResponse(data=[AnnouncementResponse.model_validate(item) for item in items])


@router.post("/announcements", status_code=status.HTTP_201_CREATED, response_model=SuccessResponse[AnnouncementResponse])
async def create_announcement(
    payload: AnnouncementCreateRequest, session: DatabaseSession, current_user: CurrentUser,
):
    require_super_admin(current_user)
    if payload.all_employees:
        recipients = list(await session.scalars(select(User.id).where(
            User.is_active.is_(True), User.deleted_at.is_(None),
        )))
    else:
        recipients = list(await session.scalars(select(User.id).where(
            User.id.in_(payload.recipient_ids), User.is_active.is_(True), User.deleted_at.is_(None),
        )))
        if len(set(recipients)) != len(set(payload.recipient_ids)):
            raise HTTPException(422, "One or more selected employees are inactive or unavailable.")
    announcement_id = uuid4()
    now = datetime.now(timezone.utc)
    announcement = Announcement(
        id=announcement_id, created_by=current_user.id, title=payload.title,
        message=payload.message, created_at=now,
    )
    session.add(announcement)
    recipient_ids = set(recipients) | {current_user.id}
    session.add_all(AnnouncementRecipient(announcement_id=announcement_id, user_id=user_id) for user_id in recipient_ids)
    await session.flush()
    return SuccessResponse(data=AnnouncementResponse(
        id=announcement_id, title=payload.title, message=payload.message,
        created_at=now, read_at=None,
    ))


@router.patch("/announcements/{announcement_id}/read", response_model=SuccessResponse[AnnouncementResponse])
async def mark_announcement_read(announcement_id: UUID, session: DatabaseSession, current_user: CurrentUser):
    item = await session.get(AnnouncementRecipient, (announcement_id, current_user.id))
    if item is None:
        raise HTTPException(404, "Announcement not found")
    item.read_at = item.read_at or datetime.now(timezone.utc)
    await session.flush()
    announcement = await session.get(Announcement, announcement_id)
    return SuccessResponse(data=AnnouncementResponse(
        id=announcement_id, title=announcement.title, message=announcement.message,
        created_at=announcement.created_at, read_at=item.read_at,
    ))
