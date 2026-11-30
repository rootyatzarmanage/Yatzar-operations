"""Store notification recipients individually and configure summary templates."""
import json
import uuid
from datetime import datetime, timezone

from alembic import op
import sqlalchemy as sa


revision = "20261201_email_notify_audit"
down_revision = "20261130_email_summary_cutoff"
branch_labels = None
depends_on = None


DEFAULT_SUBJECT = "Email delivery summary: {campaign_name}"
DEFAULT_TEMPLATE = (
    "<h2>Email marketing delivery summary</h2>"
    "<p><strong>Campaign:</strong> {campaign_name}</p>"
    "<p><strong>Subject:</strong> {campaign_subject}</p>"
    "<p><strong>Sent on:</strong> {sent_on}</p>"
    "<p>{successful_count} successful email(s) sent; {failed_count} unsuccessful.</p>"
    "<p><strong>Successful:</strong> {successful_count}</p>"
    "<p><strong>Unsuccessful recipients:</strong></p><ul>{failed_recipients}</ul>"
)


def _addresses(value):
    if value is None:
        return []
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except json.JSONDecodeError:
            return []
    if not isinstance(value, (list, tuple)):
        return []
    return list(dict.fromkeys(str(item).strip().lower() for item in value if str(item).strip()))


def _create_recipient_table():
    op.create_table(
        "email_notification_settings",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("email", sa.String(length=320), nullable=True),
        sa.Column("recipient_type", sa.String(length=8), nullable=False),
        sa.Column("summary_subject", sa.String(length=500), nullable=True),
        sa.Column("summary_template", sa.Text(), nullable=True),
        sa.Column("configured_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_by", sa.Uuid(), nullable=True),
        sa.Column("updated_by", sa.Uuid(), nullable=True),
        sa.Column("deleted_by", sa.Uuid(), nullable=True),
        sa.CheckConstraint(
            "(recipient_type = 'template' AND email IS NULL "
            "AND summary_subject IS NOT NULL AND summary_template IS NOT NULL) OR "
            "(recipient_type IN ('to', 'cc') AND email IS NOT NULL "
            "AND summary_subject IS NULL AND summary_template IS NULL)",
            name="ck_email_notification_recipient_type",
        ),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["updated_by"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["deleted_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_email_notification_settings_email", "email_notification_settings", ["email"])
    op.create_index("ix_email_notification_settings_recipient_type", "email_notification_settings", ["recipient_type"])
    op.create_index("ix_email_notification_settings_deleted_at", "email_notification_settings", ["deleted_at"])
    op.create_index(
        "uq_email_notification_template_row",
        "email_notification_settings",
        ["recipient_type"],
        unique=True,
        postgresql_where=sa.text("recipient_type = 'template'"),
    )


def upgrade():
    inspector = sa.inspect(op.get_bind())
    legacy_table = "email_notification_settings_legacy"
    template_subject = DEFAULT_SUBJECT
    template_body = DEFAULT_TEMPLATE
    template_configured_at = None
    if inspector.has_table(legacy_table):
        raise RuntimeError(
            "A prior email notification settings migration left an unexpected "
            "legacy table; inspect it before upgrading to avoid discarding data."
        )
    if inspector.has_table("email_notification_settings"):
        op.rename_table("email_notification_settings", legacy_table)

    _create_recipient_table()
    if sa.inspect(op.get_bind()).has_table(legacy_table):
        bind = op.get_bind()
        legacy_columns = {
            column["name"] for column in sa.inspect(bind).get_columns(legacy_table)
        }
        subject_column = "summary_subject" if "summary_subject" in legacy_columns else "NULL AS summary_subject"
        body_column = "summary_template" if "summary_template" in legacy_columns else "NULL AS summary_template"
        old_rows = list(bind.execute(sa.text(
            f"SELECT to_emails, cc_emails, configured_at, {subject_column}, {body_column} "
            f"FROM {legacy_table}"
        )).mappings())
        for old_row in old_rows:
            if old_row.get("summary_subject"):
                template_subject = old_row["summary_subject"]
            if old_row.get("summary_template"):
                template_body = old_row["summary_template"]
            if old_row.get("configured_at") and (
                template_configured_at is None
                or old_row["configured_at"] > template_configured_at
            ):
                template_configured_at = old_row["configured_at"]
        insert = sa.text(
            "INSERT INTO email_notification_settings "
            "(id, email, recipient_type, configured_at, created_at, updated_at) "
            "VALUES (:id, :email, :recipient_type, :configured_at, :created_at, :updated_at)"
        )
        for old_row in old_rows:
            configured_at = old_row.get("configured_at") or datetime.now(timezone.utc)
            for recipient_type, column in (("to", "to_emails"), ("cc", "cc_emails")):
                for email in _addresses(old_row.get(column)):
                    bind.execute(insert, {
                        "id": uuid.uuid4(),
                        "email": email,
                        "recipient_type": recipient_type,
                        "configured_at": configured_at,
                        "created_at": configured_at,
                        "updated_at": configured_at,
                    })
        op.drop_table(legacy_table)

    now = datetime.now(timezone.utc)
    template_configured_at = template_configured_at or now
    op.get_bind().execute(sa.text(
        "INSERT INTO email_notification_settings "
        "(id, email, recipient_type, summary_subject, summary_template, configured_at, created_at, updated_at) "
        "VALUES (:id, NULL, 'template', :subject, :body_template, :configured_at, :now, :now)"
    ), {
        "id": uuid.uuid4(),
        "subject": template_subject,
        "body_template": template_body,
        "configured_at": template_configured_at,
        "now": now,
    })


def downgrade():
    bind = op.get_bind()
    rows = bind.execute(sa.text(
        "SELECT email, recipient_type, summary_subject, summary_template, configured_at "
        "FROM email_notification_settings WHERE deleted_at IS NULL ORDER BY email"
    )).mappings()
    to_emails = []
    cc_emails = []
    summary_subject = DEFAULT_SUBJECT
    summary_template = DEFAULT_TEMPLATE
    configured_at = None
    for row in rows:
        if row["recipient_type"] == "template":
            summary_subject = row["summary_subject"] or DEFAULT_SUBJECT
            summary_template = row["summary_template"] or DEFAULT_TEMPLATE
        elif row["recipient_type"] == "to":
            to_emails.append(row["email"])
        elif row["recipient_type"] == "cc":
            cc_emails.append(row["email"])
        if row["configured_at"] and (configured_at is None or row["configured_at"] > configured_at):
            configured_at = row["configured_at"]
    configured_at = configured_at or datetime.now(timezone.utc)

    op.rename_table("email_notification_settings", "email_notification_settings_recipients")
    op.create_table(
        "email_notification_settings",
        sa.Column("singleton", sa.Boolean(), nullable=False),
        sa.Column("to_emails", sa.JSON(), nullable=False),
        sa.Column("cc_emails", sa.JSON(), nullable=False),
        sa.Column("configured_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("summary_subject", sa.String(length=500), nullable=False),
        sa.Column("summary_template", sa.Text(), nullable=False),
        sa.PrimaryKeyConstraint("singleton"),
    )
    insert = sa.text(
        "INSERT INTO email_notification_settings "
        "(singleton, to_emails, cc_emails, configured_at, summary_subject, summary_template) "
        "VALUES (TRUE, :to_emails, :cc_emails, :configured_at, :summary_subject, :summary_template)"
    ).bindparams(
        sa.bindparam("to_emails", type_=sa.JSON()),
        sa.bindparam("cc_emails", type_=sa.JSON()),
    )
    bind.execute(insert, {
        "to_emails": to_emails,
        "cc_emails": cc_emails,
        "configured_at": configured_at,
        "summary_subject": summary_subject,
        "summary_template": summary_template,
    })
    op.drop_table("email_notification_settings_recipients")
