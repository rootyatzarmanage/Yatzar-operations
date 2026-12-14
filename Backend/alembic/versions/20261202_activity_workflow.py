"""Add follow-up, task reply fields, notifications, and reminder settings."""

import sqlalchemy as sa
from alembic import op


revision = "20261202_activity_workflow"
down_revision = "20261201_email_notify_audit"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("calls", sa.Column("follow_up_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("tasks", sa.Column("reply", sa.Text(), nullable=True))
    op.add_column("tasks", sa.Column("reply_by", sa.Uuid(), nullable=True))
    op.add_column("tasks", sa.Column("reply_at", sa.DateTime(timezone=True), nullable=True))
    op.create_foreign_key("fk_tasks_reply_by_users", "tasks", "users", ["reply_by"], ["id"], ondelete="SET NULL")
    inspector = sa.inspect(op.get_bind())
    if not inspector.has_table("user_notifications"):
        op.create_table(
            "user_notifications",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("user_id", sa.Uuid(), nullable=False),
            sa.Column("workspace_id", sa.Uuid(), nullable=False),
            sa.Column("source_type", sa.String(length=30), nullable=False),
            sa.Column("source_id", sa.Uuid(), nullable=False),
            sa.Column("dedupe_key", sa.String(length=255), nullable=False),
            sa.Column("title", sa.String(length=255), nullable=False),
            sa.Column("message", sa.Text(), nullable=False),
            sa.Column("target_path", sa.String(length=1000), nullable=False),
            sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["workspace_id"], ["workspaces.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("dedupe_key", name="uq_user_notifications_dedupe_key"),
            sa.CheckConstraint("length(dedupe_key) > 0", name="ck_user_notification_dedupe_key"),
        )
    else:
        required = {"id", "user_id", "workspace_id", "source_type", "source_id", "dedupe_key", "title", "message", "target_path", "read_at", "created_at"}
        existing = {column["name"] for column in inspector.get_columns("user_notifications")}
        missing = required - existing
        if missing:
            raise RuntimeError(f"Existing user_notifications table is missing required columns: {sorted(missing)}")
    inspector = sa.inspect(op.get_bind())
    if "ix_user_notifications_user_read_created" not in {index["name"] for index in inspector.get_indexes("user_notifications")}:
        op.create_index("ix_user_notifications_user_read_created", "user_notifications", ["user_id", "read_at", "created_at"])
    for prefix in ("calls", "meetings"):
        op.add_column("email_notification_settings", sa.Column(f"{prefix}_enabled", sa.Boolean(), server_default=sa.true(), nullable=False))
        op.add_column("email_notification_settings", sa.Column(f"{prefix}_lead_minutes", sa.Integer(), server_default="15", nullable=False))
        op.add_column("email_notification_settings", sa.Column(f"{prefix}_at_time_enabled", sa.Boolean(), server_default=sa.true(), nullable=False))
        op.add_column("email_notification_settings", sa.Column(f"{prefix}_subject", sa.String(length=500), server_default="Reminder: {title}", nullable=False))
        op.add_column("email_notification_settings", sa.Column(f"{prefix}_template", sa.Text(), server_default="<h2>{title}</h2><p><strong>When:</strong> {when}</p><p>{details}</p><p>{location}</p><p><a href=\"{meeting_link}\">Join meeting</a></p>", nullable=False))
    op.create_index("ix_calls_follow_up_at", "calls", ["follow_up_at"])


def downgrade():
    op.drop_index("ix_calls_follow_up_at", table_name="calls")
    for prefix in ("meetings", "calls"):
        for suffix in ("template", "subject", "at_time_enabled", "lead_minutes", "enabled"):
            op.drop_column("email_notification_settings", f"{prefix}_{suffix}")
    # Keep notifications intact: this table may predate this revision and can contain user data.
    op.drop_constraint("fk_tasks_reply_by_users", "tasks", type_="foreignkey")
    op.drop_column("tasks", "reply_at")
    op.drop_column("tasks", "reply_by")
    op.drop_column("tasks", "reply")
    op.drop_column("calls", "follow_up_at")
