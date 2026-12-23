"""Add the Workspace Team view permission."""

from alembic import op
import sqlalchemy as sa


revision = "20261223_workspace_team"
down_revision = "20261222_inventory_register"
branch_labels = None
depends_on = None

MENU_ID = "590acfa1-e2be-4b46-9784-cdd38ad8916e"


def upgrade():
    op.get_bind().execute(sa.text("""
        WITH new_menu AS (
            INSERT INTO menus (id, name, key, path, is_active, created_at, updated_at)
            VALUES (CAST(:menu_id AS uuid), 'Workspace Team', 'workspaceTeam', '/team', true, now(), now())
            ON CONFLICT (key) DO NOTHING
            RETURNING id
        )
        INSERT INTO role_permissions (
            id, role_id, menu_id, can_create, can_view, can_update, can_delete, created_at, updated_at
        )
        SELECT gen_random_uuid(), roles.id, new_menu.id,
               false, roles.is_system AND roles.name = 'Super Admin', false, false, now(), now()
        FROM roles CROSS JOIN new_menu
        WHERE roles.deleted_at IS NULL
    """), {"menu_id": MENU_ID})


def downgrade():
    bind = op.get_bind()
    bind.execute(sa.text("""
        DELETE FROM role_permissions
        WHERE menu_id IN (SELECT id FROM menus WHERE id = CAST(:menu_id AS uuid) AND key = 'workspaceTeam')
    """), {"menu_id": MENU_ID})
    bind.execute(sa.text("""
        DELETE FROM menus WHERE id = CAST(:menu_id AS uuid) AND key = 'workspaceTeam'
    """), {"menu_id": MENU_ID})
