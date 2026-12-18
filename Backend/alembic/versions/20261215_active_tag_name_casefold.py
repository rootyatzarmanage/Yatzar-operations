"""Allow case-insensitive tag names to be reused after deletion."""

from alembic import op
import sqlalchemy as sa


revision = "20261215_tag_name_ci"
down_revision = "20261211_analytics_menu"
branch_labels = None
depends_on = None


def upgrade():
    op.drop_index("uq_tags_workspace_name", table_name="tags")
    op.create_index(
        "uq_tags_workspace_name",
        "tags",
        ["workspace_id", sa.text("lower(name)")],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
        sqlite_where=sa.text("deleted_at IS NULL"),
    )


def downgrade():
    op.drop_index("uq_tags_workspace_name", table_name="tags")
    op.create_index(
        "uq_tags_workspace_name",
        "tags",
        ["workspace_id", "name"],
        unique=True,
    )
