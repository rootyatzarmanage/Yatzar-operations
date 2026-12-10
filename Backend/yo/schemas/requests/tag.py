from pydantic import BaseModel, ConfigDict, Field
from uuid import UUID


class TagCreateRequest(BaseModel):
    workspace_id: UUID
    name: str = Field(min_length=1, max_length=100)
    color: str = Field(pattern=r"^#[0-9A-Fa-f]{6}$")
    status: int = Field(default=1, ge=0, le=1)


class TagUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=100)
    color: str | None = Field(default=None, pattern=r"^#[0-9A-Fa-f]{6}$")
    status: int | None = Field(default=None, ge=0, le=1)
