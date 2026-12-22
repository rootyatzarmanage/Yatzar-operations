from datetime import datetime, timezone
from uuid import UUID, uuid4

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint, Uuid, false, text
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column

from yo.core.database.base import Base


class InventoryDocument(Base):
    __tablename__ = "inventory_documents"
    __table_args__ = (UniqueConstraint("workspace_id", "reference", "revision"),)

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True)
    workspace_id: Mapped[UUID] = mapped_column(ForeignKey("workspaces.id"), index=True)
    contact_id: Mapped[UUID] = mapped_column(ForeignKey("contacts.id", ondelete="CASCADE"), index=True)
    code: Mapped[str] = mapped_column(String(24))
    name: Mapped[str] = mapped_column(String(150))
    reference: Mapped[str] = mapped_column(String(90))
    revision: Mapped[int] = mapped_column(Integer)
    template_version: Mapped[int] = mapped_column(Integer)
    versioned: Mapped[bool]
    status: Mapped[str] = mapped_column(String(20), default="Issued")
    html: Mapped[str] = mapped_column(Text)
    meta: Mapped[dict] = mapped_column(JSONB)
    issued_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    issued_by: Mapped[UUID] = mapped_column(ForeignKey("users.id"))


class InventoryFile(Base):
    __tablename__ = "inventory_files"
    __table_args__ = (
        CheckConstraint(
            "is_folder OR (storage_name IS NOT NULL AND content_type IS NOT NULL AND size IS NOT NULL AND uploaded_by IS NOT NULL)",
            name="ck_inventory_files_required_metadata",
        ),
        Index(
            "ix_inventory_files_root_folder_name", "contact_id", "name", unique=True,
            postgresql_where=text("is_folder AND folder_id IS NULL"),
        ),
        Index(
            "ix_inventory_files_child_folder_name", "folder_id", "name", unique=True,
            postgresql_where=text("is_folder AND folder_id IS NOT NULL"),
        ),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    workspace_id: Mapped[UUID] = mapped_column(ForeignKey("workspaces.id"), index=True)
    contact_id: Mapped[UUID] = mapped_column(ForeignKey("contacts.id", ondelete="CASCADE"), index=True)
    folder_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("inventory_files.id", name="fk_inventory_files_folder_id", ondelete="SET NULL"), index=True,
    )
    is_folder: Mapped[bool] = mapped_column(default=False, server_default=false())
    name: Mapped[str] = mapped_column(String(255))
    storage_name: Mapped[str | None] = mapped_column(String(80), unique=True)
    content_type: Mapped[str | None] = mapped_column(String(255))
    size: Mapped[int | None] = mapped_column(Integer)
    uploaded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    uploaded_by: Mapped[UUID | None] = mapped_column(ForeignKey("users.id"))
    favourite_user_ids: Mapped[list[UUID]] = mapped_column(ARRAY(Uuid), default=list, server_default=text("'{}'"))


class InventoryMail(Base):
    __tablename__ = "inventory_mail"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    workspace_id: Mapped[UUID] = mapped_column(ForeignKey("workspaces.id"), index=True)
    contact_id: Mapped[UUID] = mapped_column(ForeignKey("contacts.id", ondelete="CASCADE"), index=True)
    created_by: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    scheduled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(String(20), default="Draft")
    summary_status: Mapped[str] = mapped_column(String(20), default="Skipped")
    template_code: Mapped[str | None] = mapped_column(String(24))
    sender: Mapped[str] = mapped_column(String(12))
    from_address: Mapped[str] = mapped_column(String(320))
    subject: Mapped[str] = mapped_column(String(500))
    html: Mapped[str] = mapped_column(Text)
    to_emails: Mapped[list] = mapped_column(JSONB)
    cc_emails: Mapped[list] = mapped_column(JSONB)
    bcc_emails: Mapped[list] = mapped_column(JSONB, default=list, server_default="[]")
    attachment_ids: Mapped[list] = mapped_column(JSONB)
    document_codes: Mapped[list] = mapped_column(JSONB, default=list, server_default="[]")
    error: Mapped[str | None] = mapped_column(String(500))
