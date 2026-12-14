"""Add workspace-scoped activity visibility settings."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "20261209_activity_visibility"
down_revision = "20261209_task_reallocation"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "role_activity_visibility",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("role_id", sa.Uuid(), nullable=False),
        sa.Column("menu_id", sa.Uuid(), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("visibility", sa.String(length=20), server_default="individual", nullable=False),
        sa.Column("created_by_user_ids", postgresql.JSONB(), server_default=sa.text("'[]'::jsonb"), nullable=False),
        sa.Column("assigned_to_user_ids", postgresql.JSONB(), server_default=sa.text("'[]'::jsonb"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_by", sa.Uuid(), nullable=True),
        sa.Column("updated_by", sa.Uuid(), nullable=True),
        sa.CheckConstraint("visibility IN ('individual', 'all', 'other')", name="ck_role_activity_visibility_mode"),
        sa.ForeignKeyConstraint(["menu_id"], ["menus.id"], name="fk_role_activity_visibility_menu", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["role_id"], ["roles.id"], name="fk_role_activity_visibility_role", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["workspace_id"], ["workspaces.id"], name="fk_role_activity_visibility_workspace", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name="pk_role_activity_visibility"),
        sa.UniqueConstraint("role_id", "menu_id", "workspace_id", name="uq_role_activity_visibility_scope"),
    )

    op.execute(sa.text("""
        INSERT INTO role_activity_visibility (
            id, role_id, menu_id, workspace_id, visibility,
            created_by_user_ids, assigned_to_user_ids, created_at, updated_at
        )
        SELECT
            gen_random_uuid(), rp.role_id, rp.menu_id, uw.workspace_id,
            COALESCE(rp.task_visibility, 'individual'), '[]'::jsonb, '[]'::jsonb,
            now(), now()
        FROM role_permissions AS rp
        JOIN menus AS m ON m.id = rp.menu_id
        JOIN users AS u ON u.role_id = rp.role_id
        JOIN user_workspaces AS uw ON uw.user_id = u.id
        JOIN workspaces AS w ON w.id = uw.workspace_id
        WHERE m.key = 'tasks'
          AND rp.deleted_at IS NULL
          AND m.deleted_at IS NULL
          AND m.is_active IS TRUE
          AND u.deleted_at IS NULL
          AND u.is_active IS TRUE
          AND w.deleted_at IS NULL
        GROUP BY rp.role_id, rp.menu_id, uw.workspace_id, rp.task_visibility
        ON CONFLICT (role_id, menu_id, workspace_id) DO NOTHING
    """))


def downgrade():
    op.drop_table("role_activity_visibility")
