from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class DocumentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    code: str
    name: str
    reference: str
    revision: int
    template_version: int
    versioned: bool
    status: str
    issued_at: datetime
    meta: dict
    can_attach: bool = False


class InventoryMailResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    status: str
    summary_status: str
    sender: str
    template_code: str | None
    from_address: str
    to_emails: list[str]
    cc_emails: list[str]
    bcc_emails: list[str]
    subject: str
    attachment_ids: list[UUID]
    document_codes: list[str] = Field(default_factory=list)
    created_at: datetime
    scheduled_at: datetime | None
    completed_at: datetime | None
    error: str | None
