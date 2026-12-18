"""Add workspace inventory and the client document register."""

import uuid

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

revision = "20261216_inventory"
down_revision = "20261215_activity_logs_menu"
branch_labels = None
depends_on = None

MENU_ID = uuid.UUID("439b787b-24a0-444d-95f5-598a2540cf91")
RECIPIENT_CHECK = "ck_activity_notification_recipient_category"


def upgrade():
    op.add_column("workspaces", sa.Column("inventory_settings", JSONB))
    op.add_column("contacts", sa.Column("inventory_profile", JSONB))
    op.create_table(
        "inventory_documents",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("workspace_id", sa.Uuid(), sa.ForeignKey("workspaces.id"), nullable=False, index=True),
        sa.Column("contact_id", sa.Uuid(), sa.ForeignKey("contacts.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("code", sa.String(24), nullable=False),
        sa.Column("name", sa.String(150), nullable=False),
        sa.Column("reference", sa.String(90), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("template_version", sa.Integer(), nullable=False),
        sa.Column("versioned", sa.Boolean(), nullable=False),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("html", sa.Text(), nullable=False),
        sa.Column("meta", JSONB, nullable=False),
        sa.Column("issued_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("issued_by", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.UniqueConstraint("workspace_id", "reference", "revision"),
    )
    op.create_table(
        "inventory_mail",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("workspace_id", sa.Uuid(), sa.ForeignKey("workspaces.id"), nullable=False, index=True),
        sa.Column("contact_id", sa.Uuid(), sa.ForeignKey("contacts.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("created_by", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("scheduled_at", sa.DateTime(timezone=True), index=True),
        sa.Column("completed_at", sa.DateTime(timezone=True)),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("summary_status", sa.String(20), nullable=False),
        sa.Column("template_code", sa.String(24)),
        sa.Column("sender", sa.String(12), nullable=False),
        sa.Column("from_address", sa.String(320), nullable=False),
        sa.Column("subject", sa.String(500), nullable=False),
        sa.Column("html", sa.Text(), nullable=False),
        sa.Column("to_emails", JSONB, nullable=False),
        sa.Column("cc_emails", JSONB, nullable=False),
        sa.Column("attachment_ids", JSONB, nullable=False),
        sa.Column("error", sa.String(500)),
    )
    op.drop_constraint(RECIPIENT_CHECK, "activity_notification_recipients", type_="check")
    op.create_check_constraint(RECIPIENT_CHECK, "activity_notification_recipients", "activity_type IN ('calls','meetings','tasks','inventory')")
    op.execute(sa.text(
        "INSERT INTO menus (id, name, key, path, is_active, created_at, updated_at) "
        f"VALUES ('{MENU_ID}', 'Inventory', 'inventory', '/inventory/products', true, now(), now()) "
        "ON CONFLICT (key) DO NOTHING"
    ))


def downgrade():
    op.execute("DELETE FROM activity_notification_recipients WHERE activity_type = 'inventory'")
    op.drop_constraint(RECIPIENT_CHECK, "activity_notification_recipients", type_="check")
    op.create_check_constraint(RECIPIENT_CHECK, "activity_notification_recipients", "activity_type IN ('calls','meetings','tasks')")
    op.execute(sa.text(f"DELETE FROM role_permissions WHERE menu_id = '{MENU_ID}'"))
    op.execute(sa.text(f"DELETE FROM menus WHERE id = '{MENU_ID}'"))
    op.drop_table("inventory_mail")
    op.drop_table("inventory_documents")
    op.drop_column("contacts", "inventory_profile")
    op.drop_column("workspaces", "inventory_settings")
