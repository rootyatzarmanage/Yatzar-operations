"""Add arbitrary uploaded files to CRM inventory records."""

from alembic import op
import sqlalchemy as sa

revision = "20261217_inventory_files"
down_revision = "20261216_inventory_doc_codes"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "inventory_files",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("workspace_id", sa.Uuid(), sa.ForeignKey("workspaces.id"), nullable=False, index=True),
        sa.Column("contact_id", sa.Uuid(), sa.ForeignKey("contacts.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("storage_name", sa.String(80), nullable=False, unique=True),
        sa.Column("content_type", sa.String(255), nullable=False),
        sa.Column("size", sa.Integer(), nullable=False),
        sa.Column("uploaded_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("uploaded_by", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
    )


def downgrade():
    op.drop_table("inventory_files")
