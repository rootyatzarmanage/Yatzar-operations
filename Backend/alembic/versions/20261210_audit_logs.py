"""Capture authenticated application write activity."""

from alembic import op
import sqlalchemy as sa


revision = "20261210_audit_logs"
down_revision = "20261210_lead_coordinates"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "audit_logs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=True),
        sa.Column("workspace_name", sa.String(length=150), nullable=True),
        sa.Column("actor_user_id", sa.Uuid(), nullable=True),
        sa.Column("actor_name", sa.String(length=255), nullable=False),
        sa.Column("menu_name", sa.String(length=100), nullable=False),
        sa.Column("action", sa.String(length=40), nullable=False),
        sa.Column("entity_type", sa.String(length=100), nullable=False),
        sa.Column("entity_id", sa.String(length=100), nullable=True),
        sa.Column("outcome", sa.String(length=20), nullable=False),
        sa.Column("request_method", sa.String(length=10), nullable=True),
        sa.Column("request_path", sa.String(length=500), nullable=True),
        sa.Column("changed_fields", sa.JSON(), nullable=False),
        sa.Column("summary", sa.Text(), nullable=False),
        sa.Column("event_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["actor_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["workspace_id"], ["workspaces.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id", name="pk_audit_logs"),
    )
    op.create_index("ix_audit_logs_workspace_event", "audit_logs", ["workspace_id", "event_at"])
    op.create_index("ix_audit_logs_actor_event", "audit_logs", ["actor_user_id", "event_at"])
    op.create_index("ix_audit_logs_menu_action", "audit_logs", ["menu_name", "action"])


def downgrade():
    op.drop_index("ix_audit_logs_menu_action", table_name="audit_logs")
    op.drop_index("ix_audit_logs_actor_event", table_name="audit_logs")
    op.drop_index("ix_audit_logs_workspace_event", table_name="audit_logs")
    op.drop_table("audit_logs")
