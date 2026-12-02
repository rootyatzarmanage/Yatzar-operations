"""Configure task reminder email and due-date popup defaults."""

import sqlalchemy as sa
from alembic import op


revision = "20261202_task_reminder_settings"
down_revision = "20261202_activity_workflow"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("email_notification_settings", sa.Column("tasks_enabled", sa.Boolean(), server_default=sa.true(), nullable=False))
    op.add_column("email_notification_settings", sa.Column("tasks_popup_lead_minutes", sa.Integer(), server_default="0", nullable=False))
    op.add_column("email_notification_settings", sa.Column("tasks_subject", sa.String(length=500), server_default="Reminder: {title}", nullable=False))
    op.add_column("email_notification_settings", sa.Column("tasks_template", sa.Text(), server_default="<h2>{title}</h2><p><strong>When:</strong> {when}</p><p>{details}</p>", nullable=False))


def downgrade():
    for suffix in ("template", "subject", "popup_lead_minutes", "enabled"):
        op.drop_column("email_notification_settings", f"tasks_{suffix}")
