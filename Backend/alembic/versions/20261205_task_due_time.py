"""Add optional task due time."""

import sqlalchemy as sa
from alembic import op


revision = "20261205_task_due_time"
down_revision = "20261204_additional_phone_codes"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("tasks", sa.Column("due_time", sa.Time(), nullable=True))


def downgrade():
    op.drop_column("tasks", "due_time")
