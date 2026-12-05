"""Add an optional local joining time to employees."""

import sqlalchemy as sa
from alembic import op


revision = "20261205_employee_joining_time"
down_revision = "20261205_task_due_time"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("employees", sa.Column("joining_time", sa.Time(), nullable=True))


def downgrade():
    op.drop_column("employees", "joining_time")
