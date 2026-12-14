from datetime import date, datetime, time
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_serializer


class ContactSelectionResponse(BaseModel):
    selection_type: Literal["name", "tag"] = "name"
    tag_id: UUID | None = None
    contact_ids: list[UUID] = Field(default_factory=list)


class TaskResponse(BaseModel):
    workspace_id: UUID

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    subject: str
    due_date: date | None = None
    due_time: time | None = None
    task_owner_id: UUID
    task_owner_name: str | None = None
    reply: str | None = None
    reply_by: UUID | None = None
    reply_by_name: str | None = None
    reply_at: datetime | None = None
    completed_by: UUID | None = None
    completed_by_name: str | None = None
    assigned_to: UUID | None = None
    assigned_to_name: str | None = None
    contact_selection: ContactSelectionResponse
    account: str | None = None
    status: str
    priority: str
    reminder_enabled: bool
    reminder_at: datetime | None = None
    reminder_type: str | None = None
    repeat_enabled: bool
    description: str | None = None
    created_at: datetime
    updated_at: datetime

    @field_serializer("due_time")
    def serialize_due_time(self, value: time | None) -> str | None:
        return value.strftime("%H:%M") if value else None


class WorkspaceTaskPerson(BaseModel):
    user_id: UUID
    name: str


class FormerTaskAssignee(WorkspaceTaskPerson):
    pending_tasks: int
    completed_tasks: int


class TaskReallocationOptionsResponse(BaseModel):
    former_assignees: list[FormerTaskAssignee]
    active_members: list[WorkspaceTaskPerson]


class ReallocationPreviewTask(BaseModel):
    id: UUID
    subject: str
    status: str
    task_owner_name: str
    assigned_to_name: str
    completed_by_name: str | None = None


class TaskReallocationPreviewResponse(BaseModel):
    from_user: WorkspaceTaskPerson
    to_user: WorkspaceTaskPerson
    task_count: int
    pending_count: int
    completed_count: int
    tasks: list[ReallocationPreviewTask]


class TaskReallocationResultResponse(BaseModel):
    moved_count: int
    pending_count: int
    completed_count: int
