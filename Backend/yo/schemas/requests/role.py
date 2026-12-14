from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class PermissionInput(BaseModel):
    create: bool = False
    view: bool = False
    update: bool = False
    delete: bool = False
    task_visibility: str = Field(default="individual", pattern="^(individual|all)$")
    can_reallocate: bool = False

    model_config = ConfigDict(extra="forbid")


class RoleCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    description: str | None = None
    permissions: dict[str, PermissionInput] = Field(default_factory=dict)

    model_config = ConfigDict(extra="forbid")

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("must not be blank")
        return value


class RoleUpdateRequest(RoleCreateRequest):
    pass


class ActivityVisibilityGroupRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=60)
    user_ids: list[UUID] = Field(default_factory=list)

    model_config = ConfigDict(extra="forbid")

    @field_validator("name")
    @classmethod
    def normalized_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Group name must not be blank.")
        return value

    @field_validator("user_ids")
    @classmethod
    def unique_members(cls, values: list[UUID]) -> list[UUID]:
        if len(values) != len(set(values)):
            raise ValueError("A group can include each member only once.")
        return values


class ActivityVisibilitySettingRequest(BaseModel):
    visibility: Literal["individual", "all", "other"] = "individual"
    created_by_user_ids: list[UUID] = Field(default_factory=list)
    assigned_to_user_ids: list[UUID] = Field(default_factory=list)
    groups: list[ActivityVisibilityGroupRequest] = Field(default_factory=list)

    model_config = ConfigDict(extra="forbid")

    @field_validator("created_by_user_ids", "assigned_to_user_ids")
    @classmethod
    def unique_user_ids(cls, values: list[UUID]) -> list[UUID]:
        if len(values) != len(set(values)):
            raise ValueError("Each member can be selected only once.")
        return values

    @model_validator(mode="after")
    def member_lists_only_for_other(self):
        if self.visibility != "other" and (self.created_by_user_ids or self.assigned_to_user_ids or self.groups):
            raise ValueError("Creator and assignee selections are only allowed for Other visibility.")
        if self.visibility == "other" and len({group.name.casefold() for group in self.groups}) != len(self.groups):
            raise ValueError("Group names must be unique.")
        return self


class ActivityVisibilityUpdateRequest(BaseModel):
    tasks: ActivityVisibilitySettingRequest
    calls: ActivityVisibilitySettingRequest
    meetings: ActivityVisibilitySettingRequest

    model_config = ConfigDict(extra="forbid")
