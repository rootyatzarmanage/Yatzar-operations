from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator


class StickyNote(BaseModel):
    id: UUID
    title: str = Field(max_length=60)
    content: str = Field(max_length=50000)


class CustomReminder(BaseModel):
    id: UUID
    title: str = Field(min_length=1, max_length=255)
    due_at: datetime
    completed: bool = False


class UtilityDataRequest(BaseModel):
    notes: list[StickyNote] = Field(default_factory=list, max_length=100)
    reminders: list[CustomReminder] = Field(default_factory=list, max_length=100)


class AnnouncementCreateRequest(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    message: str = Field(min_length=1, max_length=10000)
    all_employees: bool = False
    recipient_ids: list[UUID] = Field(default_factory=list, max_length=500)

    @field_validator("title", "message")
    @classmethod
    def strip_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("This field cannot be blank.")
        return value

    @model_validator(mode="after")
    def require_audience(self):
        if not self.all_employees and not self.recipient_ids:
            raise ValueError("Select all employees or at least one employee.")
        if self.all_employees and self.recipient_ids:
            raise ValueError("Choose all employees or specific employees, not both.")
        return self


class ReminderCompletionRequest(BaseModel):
    completed: bool
