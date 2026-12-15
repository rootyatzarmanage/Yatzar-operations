from datetime import datetime
from uuid import UUID
from typing import Literal

from pydantic import BaseModel


class PermissionResponse(BaseModel):
    menu: str
    create: bool
    view: bool
    update: bool
    delete: bool
    task_visibility: str = "individual"
    can_reallocate: bool = False


class RoleResponse(BaseModel):
    id: UUID
    name: str
    description: str | None
    is_system: bool
    permissions: list[PermissionResponse]
    created_at: datetime
    created_by: UUID | None
    updated_at: datetime
    updated_by: UUID | None


class RoleOptionResponse(BaseModel):
    id: UUID
    name: str


class WorkspaceActivityMember(BaseModel):
    user_id: UUID
    name: str


class ActivityVisibilityGroupResponse(BaseModel):
    name: str
    user_ids: list[UUID]


class ActivityVisibilitySettingResponse(BaseModel):
    visibility: Literal["individual", "all", "other"]
    created_by_user_ids: list[UUID]
    assigned_to_user_ids: list[UUID]
    groups: list[ActivityVisibilityGroupResponse]


class ActivityVisibilitySettingsResponse(BaseModel):
    tasks: ActivityVisibilitySettingResponse
    calls: ActivityVisibilitySettingResponse
    meetings: ActivityVisibilitySettingResponse


class WorkspaceActivityVisibilityResponse(BaseModel):
    workspace_id: UUID
    members: list[WorkspaceActivityMember]
    settings: ActivityVisibilitySettingsResponse
