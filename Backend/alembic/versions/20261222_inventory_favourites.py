"""Store personal favourites for Inventory Register files."""

import sqlalchemy as sa
from alembic import op

revision = "20261222_inventory_favourites"
down_revision = "20261222_inventory_subfolders"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "inventory_file_favourites",
        sa.Column("file_id", sa.Uuid(), sa.ForeignKey("inventory_files.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
    )
    op.create_index("ix_inventory_file_favourites_user_id", "inventory_file_favourites", ["user_id"])


def downgrade():
    op.drop_index("ix_inventory_file_favourites_user_id", table_name="inventory_file_favourites")
    op.drop_table("inventory_file_favourites")
