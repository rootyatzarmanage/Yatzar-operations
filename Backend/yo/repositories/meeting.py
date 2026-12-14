import uuid
from datetime import datetime, timezone

from sqlalchemy import or_, select, func , cast, String, true
from sqlalchemy.ext.asyncio import AsyncSession

from yo.repositories.workspace import WorkspaceRepository

from yo.models.meeting import Meeting
from yo.repositories.base import BaseRepository
from yo.core.search import ilike_pattern


class MeetingRepository(BaseRepository):
    def __init__(self, session: AsyncSession, workspace_id: uuid.UUID | None):
        super().__init__(Meeting, session)
        self.workspace_id = workspace_id

    async def get_meeting(self, meeting_id: uuid.UUID, user_id: uuid.UUID, visibility: dict | None = None) -> Meeting | None:
        result = await self.session.execute(
            select(Meeting).where(
                Meeting.id == meeting_id,
                self.user_can_access(user_id, visibility),
                Meeting.deleted_at.is_(None),
                Meeting.workspace_id == self.workspace_id,
            )
        )
        return result.scalar_one_or_none()

    @staticmethod
    def user_can_access(user_id: uuid.UUID, visibility: dict | None = None):
        visibility = visibility or {"visibility": "individual"}
        if visibility.get("visibility") == "all":
            return true()
        if visibility.get("visibility") == "other":
            return or_(
                Meeting.created_by.in_(visibility.get("created_by_user_ids", [])),
                Meeting.assigned_to.in_(visibility.get("assigned_to_user_ids", [])),
            )
        return or_(
            Meeting.created_by == user_id,
            Meeting.assigned_to == user_id,
            Meeting.participants.contains([{"id": str(user_id), "type": "team"}]),
        )

    async def list_meetings(self, user_id: uuid.UUID, search: str | None = None,page: int = 1,per_page: int = 5, visibility: dict | None = None) -> dict:
        conditions = [
            Meeting.deleted_at.is_(None),
            WorkspaceRepository.scope_condition(Meeting.workspace_id, user_id, self.workspace_id),
            self.user_can_access(user_id, visibility),
        ]

        term = ilike_pattern(search)
        if term:
            conditions.append(
                or_(
                    Meeting.title.ilike(term, escape="\\"),
                    Meeting.location.ilike(term, escape="\\"),
                    Meeting.related_to.ilike(term, escape="\\"),
                    cast(Meeting.participants, String).ilike(term, escape="\\"),
                )
            )

        total_result = await self.session.execute(
            select(func.count(Meeting.id)).where(*conditions)
        )
        total = total_result.scalar_one()

        result = await self.session.execute(
            select(Meeting)
            .where(*conditions)
            .order_by(Meeting.starts_at.asc())
            .offset((page - 1) * per_page)
            .limit(per_page)
        )

        return {
            "items": list(result.scalars().all()),
            "total": total,
        }

    async def create_meeting(self, values: dict) -> Meeting:
        meeting = Meeting(**values)
        self.session.add(meeting)
        await self.session.flush()
        await self.session.refresh(meeting)
        return meeting

    async def update_meeting(self,meeting: Meeting,values: dict) -> Meeting:
        for field, value in values.items():
            setattr(meeting, field, value)

        meeting.updated_at = datetime.now(timezone.utc)
        await self.session.flush()
        await self.session.refresh(meeting)
        return meeting

    async def soft_delete_meeting(self,meeting: Meeting,deleted_by: uuid.UUID) -> None:
        now = datetime.now(timezone.utc)
        meeting.deleted_at = now
        meeting.deleted_by = deleted_by
        meeting.updated_at = now
        meeting.updated_by = deleted_by
        await self.session.flush()
