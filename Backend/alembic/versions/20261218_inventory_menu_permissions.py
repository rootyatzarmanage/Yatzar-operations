"""Separate permissions for inventory templates and products."""

from alembic import op
import sqlalchemy as sa

revision = "20261218_inventory_menus"
down_revision = "20261217_inventory_files"
branch_labels = None
depends_on = None

MENUS = (
    ("1cb10ef8-4c69-44bf-a20e-e11b91744139", "Templates", "templates", "/inventory/templates"),
    ("3e7b5386-ecc5-4681-9313-a4ed2a32fdcc", "Products", "products", "/inventory/products"),
)


def upgrade():
    bind = op.get_bind()
    for menu_id, name, key, path in MENUS:
        bind.execute(sa.text("""
            INSERT INTO menus (id, name, key, path, is_active, created_at, updated_at)
            VALUES (CAST(:menu_id AS uuid), :name, :key, :path, true, now(), now())
            ON CONFLICT (key) DO NOTHING
        """), {"menu_id": menu_id, "name": name, "key": key, "path": path})
        bind.execute(sa.text("""
            INSERT INTO role_permissions
                (id, role_id, menu_id, can_create, can_view, can_update, can_delete, created_at, updated_at)
            SELECT CAST(md5(CAST(r.id AS text) || CAST(target.id AS text)) AS uuid),
                   r.id, target.id,
                   r.is_system AND r.name = 'Super Admin' OR COALESCE(old.can_create, false),
                   r.is_system AND r.name = 'Super Admin' OR COALESCE(old.can_view, false),
                   r.is_system AND r.name = 'Super Admin' OR COALESCE(old.can_update, false),
                   r.is_system AND r.name = 'Super Admin' OR COALESCE(old.can_delete, false),
                   now(), now()
            FROM roles r
            JOIN menus target ON target.key = :key
            LEFT JOIN menus source ON source.key = 'inventory' AND source.deleted_at IS NULL
            LEFT JOIN LATERAL (
                SELECT can_create, can_view, can_update, can_delete
                FROM role_permissions
                WHERE role_id = r.id AND menu_id = source.id AND deleted_at IS NULL
                ORDER BY updated_at DESC, id
                LIMIT 1
            ) old ON true
            WHERE r.deleted_at IS NULL
              AND NOT EXISTS (
                SELECT 1 FROM role_permissions p
                WHERE p.role_id = r.id AND p.menu_id = target.id AND p.deleted_at IS NULL
              )
            ON CONFLICT (id) DO NOTHING
        """), {"key": key})


def downgrade():
    bind = op.get_bind()
    for menu_id, _, key, _ in MENUS:
        params = {"menu_id": menu_id, "key": key}
        bind.execute(sa.text("""
            DELETE FROM role_permissions
            WHERE menu_id IN (SELECT id FROM menus WHERE id = CAST(:menu_id AS uuid) AND key = :key)
        """), params)
        bind.execute(sa.text("DELETE FROM menus WHERE id = CAST(:menu_id AS uuid) AND key = :key"), params)
