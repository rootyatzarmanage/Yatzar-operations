"""Add task completion attribution and role task controls."""

import sqlalchemy as sa
from alembic import op


revision = "20261209_task_reallocation"
down_revision = "20261209_lead_priority"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "tasks",
        sa.Column("completed_by", sa.Uuid(), nullable=True),
    )
    op.create_foreign_key(
        "fk_tasks_completed_by_users",
        "tasks",
        "users",
        ["completed_by"],
        ["id"],
        ondelete="SET NULL",
    )
    op.add_column(
        "role_permissions",
        sa.Column(
            "task_visibility",
            sa.String(length=20),
            nullable=False,
            server_default="individual",
        ),
    )
    op.add_column(
        "role_permissions",
        sa.Column(
            "can_reallocate",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
    )


def downgrade():
    op.drop_column("role_permissions", "can_reallocate")
    op.drop_column("role_permissions", "task_visibility")
    op.drop_constraint("fk_tasks_completed_by_users", "tasks", type_="foreignkey")
    op.drop_column("tasks", "completed_by")
