from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field


class StickyNoteResponse(BaseModel):
    id: UUID
    title: str
    content: str

    model_config = {"from_attributes": True}


class CustomReminderResponse(BaseModel):
    id: UUID
    title: str
    due_at: datetime
    completed: bool

    model_config = {"from_attributes": True}


class UtilityDataResponse(BaseModel):
    notes: list[StickyNoteResponse] = Field(default_factory=list)
    reminders: list[CustomReminderResponse] = Field(default_factory=list)


class TriggeredReminderResponse(BaseModel):
    id: UUID
    source_type: str
    source_id: UUID
    title: str
    message: str
    target_path: str
    due_at: datetime
    completed: bool
    created_at: datetime


class AnnouncementResponse(BaseModel):
    id: UUID
    title: str
    message: str
    created_at: datetime
    read_at: datetime | None = None

    model_config = {"from_attributes": True}


class AnnouncementRecipientResponse(BaseModel):
    user_id: UUID
    name: str
    email: str
