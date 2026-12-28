import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, Index, String, Uuid, text
from sqlalchemy.orm import Mapped, mapped_column

from yo.core.database.base import Base, TimestampMixin


class ActivityNotificationRecipient(Base, TimestampMixin):
    __tablename__ = "activity_notification_recipients"
    __table_args__ = (
        CheckConstraint("activity_type IN ('calls', 'meetings', 'tasks', 'inventory', 'attendance', 'attendance_req')", name="ck_activity_notification_recipient_category"),
        CheckConstraint("recipient_type IN ('to', 'cc')", name="ck_activity_notification_recipient_type"),
        Index(
            "uq_activity_notification_recipient_active",
            "activity_type", "recipient_type", "email",
            unique=True,
            postgresql_where=text("deleted_at IS NULL"),
        ),
    )
    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    activity_type: Mapped[str] = mapped_column(String(16), nullable=False)
    recipient_type: Mapped[str] = mapped_column(String(2), nullable=False)
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_by: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)
    updated_by: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    deleted_by: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)
