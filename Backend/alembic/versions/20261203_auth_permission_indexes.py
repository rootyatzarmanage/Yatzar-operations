"""Add authentication and role permission lookup indexes."""

from alembic import op


revision = "20261203_auth_permission_indexes"
down_revision = "20261203_next_reminders"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("CREATE INDEX IF NOT EXISTS ix_role_permissions_role_menu ON role_permissions (role_id, menu_id)")


def downgrade():
    op.execute("DROP INDEX IF EXISTS ix_role_permissions_role_menu")
