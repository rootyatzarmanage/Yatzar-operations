"""Add user session version for token invalidation."""

import sqlalchemy as sa
from alembic import op


revision = "20261203_session_version"
down_revision = "20261202_task_reminder_settings"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "users",
        sa.Column("session_version", sa.Integer(), server_default="0", nullable=False),
    )


def downgrade():
    op.drop_column("users", "session_version")
