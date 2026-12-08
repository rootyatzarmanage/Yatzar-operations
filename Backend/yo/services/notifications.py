from datetime import datetime, timezone
from uuid import UUID, uuid4

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from yo.models.activity_workflow import UserNotification


async def create_notification(
    session: AsyncSession, user_id: UUID, workspace_id: UUID, source_type: str,
    source_id: UUID, title: str, message: str, target_path: str, dedupe_key: str,
):
    existing = await session.scalar(select(UserNotification.id).where(UserNotification.dedupe_key == dedupe_key))
    if existing:
        return None
    notification = UserNotification(
        user_id=user_id, workspace_id=workspace_id, source_type=source_type,
        source_id=source_id, title=title, message=message, target_path=target_path,
        dedupe_key=dedupe_key,
    )
    session.add(notification)
    await session.flush()
    return notification


class NotificationService:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def list_for_user(self, user_id: UUID, unread_only: bool, page: int, per_page: int):
        where = [UserNotification.user_id == user_id, UserNotification.dedupe_key.not_like("reminder:%")]
        if unread_only:
            where.append(UserNotification.read_at.is_(None))
        total = await self.session.scalar(select(func.count(UserNotification.id)).where(*where)) or 0
        unread = await self.session.scalar(select(func.count(UserNotification.id)).where(
            UserNotification.user_id == user_id, UserNotification.read_at.is_(None),
            UserNotification.dedupe_key.not_like("reminder:%"),
        )) or 0
        items = list(await self.session.scalars(select(UserNotification).where(*where).order_by(
            UserNotification.created_at.desc(), UserNotification.id.desc(),
        ).offset((page - 1) * per_page).limit(per_page)))
        return {"items": items, "total": total, "unread_count": unread, "page": page, "per_page": per_page}

    async def mark_read(self, user_id: UUID, notification_id: UUID):
        item = await self.session.scalar(select(UserNotification).where(
            UserNotification.id == notification_id, UserNotification.user_id == user_id,
        ).with_for_update())
        if item is None:
            return None
        item.read_at = item.read_at or datetime.now(timezone.utc)
        await self.session.flush()
        return item
