from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict


class NotificationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    workspace_id: UUID
    source_type: str
    source_id: UUID
    title: str
    message: str
    target_path: str
    read_at: datetime | None
    created_at: datetime


class NotificationListResponse(BaseModel):
    items: list[NotificationResponse]
    total: int
    unread_count: int
    page: int
    per_page: int


class TaskAssigneeUpdateRequest(BaseModel):
    status: str | None = None
    reply: str | None = None


class ActivityMailSettingResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    activity_type: str
    enabled: bool
    lead_minutes: int
    at_time_enabled: bool
    subject: str
    template: str


class TaskMailSettingResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    activity_type: str = "tasks"
    enabled: bool
    popup_lead_minutes: int
    subject: str
    template: str


class ActivityMailSettingsResponse(BaseModel):
    calls: ActivityMailSettingResponse
    meetings: ActivityMailSettingResponse
    tasks: TaskMailSettingResponse


class ActivityRecipientListsResponse(BaseModel):
    to_emails: list[str]
    cc_emails: list[str]


class ActivityNotificationRecipientsResponse(BaseModel):
    calls: ActivityRecipientListsResponse
    meetings: ActivityRecipientListsResponse
    tasks: ActivityRecipientListsResponse
    inventory: ActivityRecipientListsResponse | None = None
    attendance: ActivityRecipientListsResponse | None = None
    attendance_req: ActivityRecipientListsResponse | None = None


class CalendarOverviewItem(BaseModel):
    date: str
    workspace_id: UUID
    workspace_name: str
    task_count: int
    meeting_count: int
    call_count: int
