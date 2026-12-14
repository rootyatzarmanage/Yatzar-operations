from datetime import date, datetime, time
import re
from uuid import UUID
from typing import Literal
from yo.core.mail_schedule import aware

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class ContactSelectionRequest(BaseModel):
    selection_type: Literal["name", "tag"] = "name"
    tag_id: UUID | None = None
    contact_ids: list[UUID] = Field(default_factory=list)

class TaskCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    @field_validator("reminder_at")
    @classmethod
    def normalize_mail_time(cls, value):
        return aware(value)

    @field_validator("due_time", mode="before")
    @classmethod
    def validate_due_time(cls, value):
        if value is None or isinstance(value, time):
            return value
        if isinstance(value, str) and re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d", value):
            return value
        raise ValueError("Use a 24-hour time in HH:MM format.")

    workspace_id: UUID
    subject: str = Field(min_length=1, max_length=255)
    due_date: date | None = None
    due_time: time | None = None
    contact_selection: ContactSelectionRequest = Field(default_factory=ContactSelectionRequest)
    account: str | None = None
    status: str = "Not Started"
    priority: str = "High"
    reminder_enabled: bool = False
    reminder_at: datetime | None = None
    reminder_type: str | None = None
    repeat_enabled: bool = False
    description: str | None = None
    assigned_to: UUID | None = None

class TaskUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    @field_validator("reminder_at")
    @classmethod
    def normalize_mail_time(cls, value):
        return aware(value)

    @field_validator("due_time", mode="before")
    @classmethod
    def validate_due_time(cls, value):
        if value is None or isinstance(value, time):
            return value
        if isinstance(value, str) and re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d", value):
            return value
        raise ValueError("Use a 24-hour time in HH:MM format.")

    subject: str | None = Field(default=None, min_length=1, max_length=255)
    due_date: date | None = None
    due_time: time | None = None
    contact_selection: ContactSelectionRequest | None = None
    account: str | None = None
    status: str | None = None
    priority: str | None = None
    reminder_enabled: bool | None = None
    reminder_at: datetime | None = None
    reminder_type: str | None = None
    repeat_enabled: bool | None = None
    description: str | None = None
    assigned_to: UUID | None = None


class TaskReallocationAssignmentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    task_id: UUID
    to_user_id: UUID


class TaskReallocationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    workspace_id: UUID
    from_user_id: UUID
    assignments: list[TaskReallocationAssignmentRequest] = Field(default_factory=list, min_length=1)
    to_user_id: UUID | None = None
    task_ids: list[UUID] | None = Field(default=None, min_length=1)

    @model_validator(mode="after")
    def validate_assignment_mode(self):
        if self.assignments and (self.to_user_id is not None or self.task_ids is not None):
            raise ValueError("Use either per-task assignments or the legacy single-destination fields.")
        if not self.assignments and (self.to_user_id is None or self.task_ids is None):
            raise ValueError("Provide per-task assignments or both legacy destination fields.")
        if self.assignments:
            task_ids = [item.task_id for item in self.assignments]
            if len(task_ids) != len(set(task_ids)):
                raise ValueError("Each task can be assigned only once.")
        elif self.task_ids and len(self.task_ids) != len(set(self.task_ids)):
            raise ValueError("Each task can be assigned only once.")
        return self
