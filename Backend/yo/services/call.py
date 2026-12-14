from uuid import UUID

from fastapi import HTTPException

from yo.services.workspace import WorkspaceService
from yo.services.role import RoleService
from yo.models.user import User
from yo.core.assignee import validate_assignee
from yo.repositories.call import CallRepository
from yo.schemas.requests.call import CallCreateRequest, CallUpdateRequest
from yo.core.reminders import refresh_next_reminder_at
from yo.core.mail_worker_notify import notify_mail_worker


class CallService:
    VALID_STATUSES = {"Completed", "Scheduled", "Missed"}

    def __init__(self, repository: CallRepository, user_id: UUID):
        self.repository = repository
        self.user_id = user_id

    async def _activity_visibility(self) -> dict:
        user = await self.repository.session.get(User, self.user_id)
        return await RoleService(self.repository.session).activity_visibility_for(
            user.role_id if user else None, self.repository.workspace_id, "calls",
        )

    async def get_call(self, call_id: UUID, user_id: UUID):
        await WorkspaceService(self.repository.session).ensure_access(
            self.user_id, self.repository.workspace_id,
        )
        call = await self.repository.get_call(call_id, user_id, await self._activity_visibility())
        if not call:
            raise HTTPException(status_code=404, detail="Call not found.")
        return call

    async def _validate_contact(self, contact_id: UUID, user_id: UUID):
        contact = await self.repository.get_contact(contact_id, user_id)
        if not contact:
            raise HTTPException(
                status_code=400,
                detail="Selected contact does not exist.",
            )
        return contact

    def _validate_status(self, call_status: str | None):
        if (
            call_status is not None
            and call_status not in self.VALID_STATUSES
        ):
            raise HTTPException(
                status_code=400,
                detail="Status must be Completed, Scheduled, or Missed.",
            )

    async def list_calls(
        self,
        user_id: UUID,
        search: str | None = None,
        page: int = 1,
        per_page: int = 5,
        call_id: UUID | None = None,
    ):
        if self.repository.workspace_id is not None:
            await WorkspaceService(self.repository.session).ensure_access(
                self.user_id, self.repository.workspace_id,
            )
        result = await self.repository.list_calls(
            user_id=user_id,
            search=search,
            page=page,
            per_page=per_page,
            call_id=call_id,
            visibility=await self._activity_visibility(),
        )

        if call_id is not None and not result["items"]:
            raise HTTPException(
                status_code=404,
                detail="Call not found.",
            )

        return result

    async def create_call(
        self,
        payload: CallCreateRequest,
        user_id: UUID,
    ):
        await WorkspaceService(self.repository.session).ensure_access(
            self.user_id, self.repository.workspace_id,
        )
        await self._validate_contact(payload.contact_id, user_id)
        await validate_assignee(self.repository.session, payload.assigned_to, self.repository.workspace_id)
        self._validate_status(payload.call_status)

        values = payload.model_dump()
        values["created_by"] = user_id
        values["updated_by"] = user_id

        call = await self.repository.create_call(values)
        await refresh_next_reminder_at(self.repository.session, call)
        return call

    async def update_call(
        self,
        call_id: UUID,
        payload: CallUpdateRequest,
        user_id: UUID,
    ):
        await WorkspaceService(self.repository.session).ensure_access(
            self.user_id, self.repository.workspace_id,
        )
        call = await self.get_call(call_id, user_id)
        if call.created_by != user_id:
            raise HTTPException(403, "Only the call owner can edit call details.")
        values = payload.model_dump(exclude_unset=True)

        if values.get("contact_id") is not None:
            await self._validate_contact(values["contact_id"], user_id)
        if values.get("assigned_to") is not None:
            await validate_assignee(self.repository.session, values["assigned_to"], self.repository.workspace_id)

        self._validate_status(values.get("call_status"))

        values["updated_by"] = user_id
        call = await self.repository.update_call(call, values)
        await refresh_next_reminder_at(self.repository.session, call)
        return call

    async def delete_call(self, call_id: UUID, user_id: UUID):
        await WorkspaceService(self.repository.session).ensure_access(
            self.user_id, self.repository.workspace_id,
        )
        call = await self.get_call(call_id, user_id)
        if call.created_by != user_id:
            raise HTTPException(403, "Only the call owner can delete this call.")
        await self.repository.soft_delete_call(call, user_id)
        call.next_reminder_at = None
        await self.repository.session.flush()
        await notify_mail_worker(self.repository.session)
