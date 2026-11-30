"""Add the activation cutoff for admin email summaries."""
from alembic import op
import sqlalchemy as sa


revision = "20261130_email_summary_cutoff"
down_revision = "dc3f0e09a17c"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "email_notification_settings",
        sa.Column(
            "configured_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )
    op.add_column(
        "email_marketing",
        sa.Column("notification_eligible_at", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade():
    op.drop_column("email_marketing", "notification_eligible_at")
    op.drop_column("email_notification_settings", "configured_at")
