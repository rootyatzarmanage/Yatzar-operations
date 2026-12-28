import uuid
from datetime import datetime, timezone

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, Text, Uuid, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from yo.core.database.base import Base


def utcnow():
    return datetime.now(timezone.utc)


DEFAULT_EMAIL_SUMMARY_SUBJECT = "Email delivery summary: {campaign_name}"
DEFAULT_EMAIL_SUMMARY_TEMPLATE = (
    "<h2>Email marketing delivery summary</h2>"
    "<p><strong>Campaign:</strong> {campaign_name}</p>"
    "<p><strong>Subject:</strong> {campaign_subject}</p>"
    "<p><strong>Sent on:</strong> {sent_on}</p>"
    "<p>{successful_count} successful email(s) sent; {failed_count} unsuccessful.</p>"
    "<p><strong>Successful:</strong> {successful_count}</p>"
    "<p><strong>Unsuccessful recipients:</strong></p><ul><li><p>{failed_recipients}</p></li></ul><p></p>"
)
LEGACY_EMAIL_SUMMARY_TEMPLATE = (
    "<h2>Email marketing delivery summary</h2><p><strong>Campaign:</strong> {campaign_name}</p>"
    "<p><strong>Subject:</strong> {campaign_subject}</p><p><strong>Sent on:</strong> {sent_on}</p>"
    "<p>{successful_count} successful email(s) sent; {failed_count} unsuccessful.</p>"
    "<p><strong>Successful:</strong> {successful_count}</p>"
    "<p><strong>Unsuccessful recipients:</strong></p><ul>{failed_recipients}</ul>"
)
DEFAULT_ACTIVITY_EMAIL_TEMPLATE = (
    '<h2>{title}</h2><p><strong>When:</strong> {when}</p><p>{details}</p>'
    '<p>{location}</p><p><a href="{meeting_link}">Join meeting</a></p>'
)
DEFAULT_TASK_EMAIL_TEMPLATE = '<h2>{title}</h2><p><strong>When:</strong> {when}</p><p>{details}</p>'


class EmailNotificationSettings(Base):
    __tablename__ = "email_notification_settings"
    __table_args__ = (
        CheckConstraint(
            "(recipient_type = 'template' AND email IS NULL "
            "AND summary_subject IS NOT NULL AND summary_template IS NOT NULL) OR "
            "(recipient_type IN ('to', 'cc') AND email IS NOT NULL "
            "AND summary_subject IS NULL AND summary_template IS NULL)",
            name="ck_email_notification_recipient_type",
        ),
        Index(
            "uq_email_notification_template_row",
            "recipient_type",
            unique=True,
            postgresql_where=text("recipient_type = 'template'"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email: Mapped[str | None] = mapped_column(String(320), nullable=True, index=True)
    recipient_type: Mapped[str] = mapped_column(String(8), nullable=False, index=True)
    summary_subject: Mapped[str | None] = mapped_column(String(500), nullable=True)
    summary_template: Mapped[str | None] = mapped_column(Text, nullable=True)
    calls_enabled: Mapped[bool] = mapped_column(default=True, nullable=False, server_default="true")
    calls_lead_minutes: Mapped[int] = mapped_column(default=15, nullable=False, server_default="15")
    calls_at_time_enabled: Mapped[bool] = mapped_column(default=True, nullable=False, server_default="true")
    calls_subject: Mapped[str] = mapped_column(String(500), default="Reminder: {title}", nullable=False, server_default="Reminder: {title}")
    calls_template: Mapped[str] = mapped_column(Text, default=DEFAULT_ACTIVITY_EMAIL_TEMPLATE, nullable=False, server_default=DEFAULT_ACTIVITY_EMAIL_TEMPLATE)
    meetings_enabled: Mapped[bool] = mapped_column(default=True, nullable=False, server_default="true")
    meetings_lead_minutes: Mapped[int] = mapped_column(default=15, nullable=False, server_default="15")
    meetings_at_time_enabled: Mapped[bool] = mapped_column(default=True, nullable=False, server_default="true")
    meetings_subject: Mapped[str] = mapped_column(String(500), default="Reminder: {title}", nullable=False, server_default="Reminder: {title}")
    meetings_template: Mapped[str] = mapped_column(Text, default=DEFAULT_ACTIVITY_EMAIL_TEMPLATE, nullable=False, server_default=DEFAULT_ACTIVITY_EMAIL_TEMPLATE)
    tasks_enabled: Mapped[bool] = mapped_column(default=True, nullable=False, server_default="true")
    tasks_popup_lead_minutes: Mapped[int] = mapped_column(default=0, nullable=False, server_default="0")
    tasks_subject: Mapped[str] = mapped_column(String(500), default="Reminder: {title}", nullable=False, server_default="Reminder: {title}")
    tasks_template: Mapped[str] = mapped_column(Text, default=DEFAULT_TASK_EMAIL_TEMPLATE, nullable=False, server_default=DEFAULT_TASK_EMAIL_TEMPLATE)
    attendance_smtp: Mapped[dict | None] = mapped_column(JSONB)
    attendance_templates: Mapped[dict | None] = mapped_column(JSONB)
    configured_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    created_by: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    updated_by: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    deleted_by: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
