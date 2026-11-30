"""Add the activation cutoff for admin email summaries."""
from alembic import op
import sqlalchemy as sa


revision = "20261130_email_summary_cutoff"
down_revision = "dc3f0e09a17c"
branch_labels = None
depends_on = None


def upgrade():
    inspector = sa.inspect(op.get_bind())
    if inspector.has_table("email_notification_settings"):
        columns = {column["name"] for column in inspector.get_columns("email_notification_settings")}
        if "configured_at" not in columns:
            op.add_column(
                "email_notification_settings",
                sa.Column(
                    "configured_at",
                    sa.DateTime(timezone=True),
                    nullable=False,
                    server_default=sa.func.now(),
                ),
            )
    if inspector.has_table("email_marketing"):
        columns = {column["name"] for column in inspector.get_columns("email_marketing")}
        if "notification_eligible_at" not in columns:
            op.add_column(
                "email_marketing",
                sa.Column("notification_eligible_at", sa.DateTime(timezone=True), nullable=True),
            )


def downgrade():
    inspector = sa.inspect(op.get_bind())
    if inspector.has_table("email_marketing"):
        columns = {column["name"] for column in inspector.get_columns("email_marketing")}
        if "notification_eligible_at" in columns:
            op.drop_column("email_marketing", "notification_eligible_at")
    if inspector.has_table("email_notification_settings"):
        columns = {column["name"] for column in inspector.get_columns("email_notification_settings")}
        if "configured_at" in columns:
            op.drop_column("email_notification_settings", "configured_at")
