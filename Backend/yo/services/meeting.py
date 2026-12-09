from datetime import datetime, timezone
from uuid import UUID

from fastapi import HTTPException
from starlette.concurrency import run_in_threadpool

from yo.core.exceptions import AppException
from yo.services.workspace import WorkspaceService
from yo.services.role import RoleService
from yo.models.user import User
from yo.core.assignee import validate_assignee
from yo.models.meeting import Meeting
from yo.repositories.meeting import MeetingRepository
from yo.repositories.contact import ContactRepository
from yo.schemas.requests.meeting import (
    MeetingCreateRequest,
    MeetingUpdateRequest,
)
from yo.core.reminders import refresh_next_reminder_at
from yo.core.mail_worker_notify import notify_mail_worker
from yo.core.microsoft_teams import create_online_meeting, get_online_meeting, update_online_meeting
from yo.services.meeting_provider import get_teams_access_token


class MeetingService:
    def __init__(self, repository: MeetingRepository, user_id: UUID):
        self.repository = repository
        self.user_id = user_id

    async def _activity_visibility(self) -> dict:
        user = await self.repository.session.get(User, self.user_id)
        return await RoleService(self.repository.session).activity_visibility_for(
            user.role_id if user else None, self.repository.workspace_id, "meetings",
        )

    async def get_meeting(self, meeting_id: UUID) -> Meeting:
        await WorkspaceService(self.repository.session).ensure_access(
            self.user_id, self.repository.workspace_id,
        )
        meeting = await self.repository.get_meeting(meeting_id, self.user_id, await self._activity_visibility())

        if meeting is None:
            raise HTTPException(404, "Meeting not found.")

        return meeting

    async def get_meetings(
        self,
        search: str | None = None,
        page: int = 1,
        per_page: int = 5,
    ) -> dict:
        if self.repository.workspace_id is not None:
            await WorkspaceService(self.repository.session).ensure_access(
                self.user_id, self.repository.workspace_id,
            )
        return await self.repository.list_meetings(
            user_id=self.user_id,
            search=search,
            page=page,
            per_page=per_page,
            visibility=await self._activity_visibility(),
        )


    @staticmethod
    def _serialize_participants(participants):
        return [
            {
                "id": str(participant.id),
                "type": participant.type,
            }
            for participant in participants
        ]

    async def create_meeting(
        self,
        payload: MeetingCreateRequest,
        user_id: UUID,
    ) -> Meeting:

        await WorkspaceService(self.repository.session).ensure_access(
            self.user_id, self.repository.workspace_id,
        )
        self._validate_schedule(payload.starts_at, payload.ends_at)
        await validate_assignee(self.repository.session, payload.assigned_to, self.repository.workspace_id)
        await self._validate_participants(payload.participants)
        values = payload.model_dump()

        values["participants"] = self._serialize_participants(
            payload.participants
        )

        values["created_by"] = user_id
        values["updated_by"] = user_id

        if (values.get("venue") or "").strip().lower() == "online" and values.get("meeting_provider") == "Microsoft Teams":
            requested_provider_id = values.pop("meeting_provider_id", None)
            access_token, provider_connection = await get_teams_access_token(self.repository.session, user_id)
            if requested_provider_id:
                provider_meeting = await run_in_threadpool(get_online_meeting, access_token, requested_provider_id)
                provider_id = provider_meeting["id"]
                meeting_link = provider_meeting["joinWebUrl"]
                await run_in_threadpool(
                    update_online_meeting,
                    access_token, provider_id, values["title"], values["starts_at"], values["ends_at"],
                )
            else:
                provider_id, meeting_link = await run_in_threadpool(
                    create_online_meeting,
                    access_token, values["title"], values["starts_at"], values["ends_at"],
                )
            values["meeting_provider_id"] = provider_id
            values["meeting_provider_user_id"] = provider_connection.provider_user_id
            values["meeting_link"] = meeting_link
        else:
            values.pop("meeting_provider_id", None)

        meeting = await self.repository.create_meeting(values)
        await refresh_next_reminder_at(self.repository.session, meeting)
        return meeting

    async def update_meeting(
        self,
        meeting_id: UUID,
        payload: MeetingUpdateRequest,
        user_id: UUID,
    ) -> Meeting:
        await WorkspaceService(self.repository.session).ensure_access(
            self.user_id, self.repository.workspace_id,
        )
        meeting = await self.get_meeting(meeting_id)
        if meeting.created_by != user_id:
            raise HTTPException(403, "Only the meeting owner can edit meeting details.")

        values = payload.model_dump(exclude_unset=True)

        starts_at = values.get("starts_at", meeting.starts_at)
        ends_at = values.get("ends_at", meeting.ends_at)
        venue = values.get("venue", meeting.venue)
        if (venue or "").strip().lower() == "online":
            if not values.get("meeting_provider", meeting.meeting_provider):
                raise AppException("meeting_provider is required for an online meeting", 400)
        elif "venue" in values or "meeting_provider" in values or "meeting_link" in values:
            values["meeting_provider"] = None
            values["meeting_link"] = None
            values["meeting_provider_id"] = None
            values["meeting_provider_user_id"] = None

        self._validate_schedule(starts_at, ends_at)
        if values.get("assigned_to") is not None:
            await validate_assignee(self.repository.session, values["assigned_to"], self.repository.workspace_id)

        if "participants" in values and values["participants"] is not None:
            await self._validate_participants(payload.participants)
            values["participants"] = self._serialize_participants(
                payload.participants
            )

        values["updated_by"] = user_id
        values["updated_at"] = datetime.now(timezone.utc)

        provider = values.get("meeting_provider", meeting.meeting_provider)
        if (venue or "").strip().lower() == "online" and provider == "Microsoft Teams":
            if meeting.meeting_provider_id:
                if any(key in values for key in ("title", "starts_at", "ends_at")):
                    access_token, provider_connection = await get_teams_access_token(self.repository.session, user_id)
                    if meeting.meeting_provider_user_id and provider_connection.provider_user_id != meeting.meeting_provider_user_id:
                        raise AppException("This meeting belongs to a different Microsoft account. Reconnect the original account to edit its Teams link.", 409)
                    if meeting.meeting_provider_user_id:
                        await run_in_threadpool(
                            update_online_meeting,
                            access_token,
                            meeting.meeting_provider_id,
                            values.get("title", meeting.title), starts_at, ends_at,
                        )
                        values["meeting_link"] = meeting.meeting_link
                        values["meeting_provider_id"] = meeting.meeting_provider_id
                        values["meeting_provider_user_id"] = meeting.meeting_provider_user_id
                    else:
                        provider_id, meeting_link = await run_in_threadpool(
                            create_online_meeting,
                            access_token,
                            values.get("title", meeting.title), starts_at, ends_at,
                        )
                        values["meeting_provider_id"] = provider_id
                        values["meeting_provider_user_id"] = provider_connection.provider_user_id
                        values["meeting_link"] = meeting_link
                else:
                    values["meeting_link"] = meeting.meeting_link
                    values["meeting_provider_id"] = meeting.meeting_provider_id
                    values["meeting_provider_user_id"] = meeting.meeting_provider_user_id
            else:
                access_token, provider_connection = await get_teams_access_token(self.repository.session, user_id)
                provider_id, meeting_link = await run_in_threadpool(
                    create_online_meeting,
                    access_token,
                    values.get("title", meeting.title), starts_at, ends_at,
                )
                values["meeting_provider_id"] = provider_id
                values["meeting_provider_user_id"] = provider_connection.provider_user_id
                values["meeting_link"] = meeting_link
        elif provider != "Microsoft Teams" and "meeting_provider" in values:
            values["meeting_provider_id"] = None
            values["meeting_provider_user_id"] = None

        meeting = await self.repository.update_meeting(meeting, values)
        await refresh_next_reminder_at(self.repository.session, meeting)
        return meeting

    async def delete_meeting(
        self,
        meeting_id: UUID,
        user_id: UUID,
    ) -> None:
        await WorkspaceService(self.repository.session).ensure_access(
            self.user_id, self.repository.workspace_id,
        )
        meeting = await self.get_meeting(meeting_id)
        if meeting.created_by != user_id:
            raise HTTPException(403, "Only the meeting owner can delete this meeting.")
        await self.repository.soft_delete_meeting(meeting, user_id)
        meeting.next_reminder_at = None
        await self.repository.session.flush()
        await notify_mail_worker(self.repository.session)

    @staticmethod
    def _validate_schedule(starts_at, ends_at) -> None:
        if starts_at is None or ends_at is None or ends_at <= starts_at:
            raise HTTPException(400, "Meeting end must be after its start.")

    async def _validate_participants(self, participants) -> None:
        repository = ContactRepository(self.repository.session)
        for participant in participants:
            if participant.type == "team":
                await validate_assignee(
                    self.repository.session, participant.id, self.repository.workspace_id,
                )
                continue
            contact = await repository.get_detail(participant.id, self.user_id)
            if (
                contact is None or contact.workspace_id != self.repository.workspace_id
                or contact.stage != participant.type
            ):
                raise HTTPException(400, "Selected participant is not in this workspace.")
