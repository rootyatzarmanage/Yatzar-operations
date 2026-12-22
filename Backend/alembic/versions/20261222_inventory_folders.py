"""Add record folders and file placement to Inventory Register."""

import sqlalchemy as sa
from alembic import op

revision = "20261222_inventory_folders"
down_revision = "20261219_expenses"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "inventory_folders",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("workspace_id", sa.Uuid(), sa.ForeignKey("workspaces.id"), nullable=False),
        sa.Column("contact_id", sa.Uuid(), sa.ForeignKey("contacts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(100), nullable=False),
        sa.UniqueConstraint("contact_id", "name"),
    )
    op.add_column("inventory_files", sa.Column("folder_id", sa.Uuid(), nullable=True))
    op.create_foreign_key(
        "fk_inventory_files_folder_id", "inventory_files", "inventory_folders",
        ["folder_id"], ["id"], ondelete="SET NULL",
    )
    op.create_index("ix_inventory_files_folder_id", "inventory_files", ["folder_id"])


def downgrade():
    op.drop_index("ix_inventory_files_folder_id", table_name="inventory_files")
    op.drop_constraint("fk_inventory_files_folder_id", "inventory_files", type_="foreignkey")
    op.drop_column("inventory_files", "folder_id")
    op.drop_table("inventory_folders")
