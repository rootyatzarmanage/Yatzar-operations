from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class ActivityMailSettingRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    enabled: bool
    lead_minutes: int = Field(ge=0, le=10080)
    at_time_enabled: bool
    subject: str = Field(min_length=1, max_length=500)
    template: str = Field(min_length=1, max_length=100000)


class TaskMailSettingRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    enabled: bool
    popup_lead_minutes: int = Field(ge=0, le=10080)
    subject: str = Field(min_length=1, max_length=500)
    template: str = Field(min_length=1, max_length=100000)


class ActivityMailSettingsRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    calls: ActivityMailSettingRequest
    meetings: ActivityMailSettingRequest
    tasks: TaskMailSettingRequest


class TaskAssigneeUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: str | None = None
    reply: str | None = Field(default=None, max_length=10000)

    @field_validator("reply")
    @classmethod
    def strip_reply(cls, value):
        return value.strip() if value is not None else None

    @model_validator(mode="after")
    def require_update(self):
        if self.status is None and not self.reply:
            raise ValueError("Provide a status or reply update.")
        if self.status is not None and self.status not in {"Not Started", "Deferred", "In Progress", "Waiting for input", "Completed"}:
            raise ValueError("Invalid task status.")
        return self
