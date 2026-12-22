"""Allow nested folders in Inventory Register."""

import sqlalchemy as sa
from alembic import op

revision = "20261222_inventory_subfolders"
down_revision = "20261222_inventory_folders"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("inventory_folders", sa.Column("parent_id", sa.Uuid(), nullable=True))
    op.create_foreign_key(
        "fk_inventory_folders_parent_id", "inventory_folders", "inventory_folders",
        ["parent_id"], ["id"], ondelete="CASCADE",
    )
    op.drop_constraint("inventory_folders_contact_id_name_key", "inventory_folders", type_="unique")
    op.create_index(
        "ix_inventory_folders_root_name", "inventory_folders", ["contact_id", "name"],
        unique=True, postgresql_where=sa.text("parent_id IS NULL"),
    )
    op.create_index(
        "ix_inventory_folders_child_name", "inventory_folders", ["parent_id", "name"], unique=True,
    )


def downgrade():
    op.create_unique_constraint("inventory_folders_contact_id_name_key", "inventory_folders", ["contact_id", "name"])
    op.drop_index("ix_inventory_folders_child_name", table_name="inventory_folders")
    op.drop_index("ix_inventory_folders_root_name", table_name="inventory_folders")
    op.drop_constraint("fk_inventory_folders_parent_id", "inventory_folders", type_="foreignkey")
    op.drop_column("inventory_folders", "parent_id")
