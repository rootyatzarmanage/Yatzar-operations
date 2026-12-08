from datetime import datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from yo.models.activity_workflow import UserNotification


async def create_user_reminder(
    session: AsyncSession, user_id: UUID, source_type: str, source_id: UUID,
    title: str, message: str, target_path: str, due_at: datetime,
    dedupe_key: str, workspace_id: UUID | None = None,
):
    if workspace_id is None:
        return None
    existing = await session.scalar(select(UserNotification.id).where(UserNotification.dedupe_key == dedupe_key))
    if existing:
        return None
    reminder = UserNotification(
        user_id=user_id, workspace_id=workspace_id, source_type=f"reminder:{source_type}",
        source_id=source_id, title=title, message=message, target_path=target_path,
        dedupe_key=dedupe_key,
    )
    session.add(reminder)
    await session.flush()
    return reminder
