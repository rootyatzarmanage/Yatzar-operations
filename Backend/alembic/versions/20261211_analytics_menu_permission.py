"""Add Analytics to role based application permissions."""

from datetime import datetime, timezone
import uuid

from alembic import op
import sqlalchemy as sa


revision = "20261211_analytics_menu"
down_revision = "20261210_repair_schema"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    menus = sa.table(
        "menus",
        sa.column("id", sa.Uuid()),
        sa.column("name", sa.String()),
        sa.column("key", sa.String()),
        sa.column("path", sa.String()),
        sa.column("is_active", sa.Boolean()),
        sa.column("created_at", sa.DateTime(timezone=True)),
        sa.column("updated_at", sa.DateTime(timezone=True)),
        sa.column("deleted_at", sa.DateTime(timezone=True)),
        sa.column("deleted_by", sa.Uuid()),
        sa.column("created_by", sa.Uuid()),
        sa.column("updated_by", sa.Uuid()),
    )
    roles = sa.table("roles", sa.column("id", sa.Uuid()), sa.column("name", sa.String()))
    role_permissions = sa.table(
        "role_permissions",
        sa.column("id", sa.Uuid()),
        sa.column("role_id", sa.Uuid()),
        sa.column("menu_id", sa.Uuid()),
        sa.column("can_create", sa.Boolean()),
        sa.column("can_view", sa.Boolean()),
        sa.column("can_update", sa.Boolean()),
        sa.column("can_delete", sa.Boolean()),
        sa.column("task_visibility", sa.String()),
        sa.column("can_reallocate", sa.Boolean()),
        sa.column("created_at", sa.DateTime(timezone=True)),
        sa.column("updated_at", sa.DateTime(timezone=True)),
        sa.column("deleted_at", sa.DateTime(timezone=True)),
        sa.column("deleted_by", sa.Uuid()),
        sa.column("created_by", sa.Uuid()),
        sa.column("updated_by", sa.Uuid()),
    )

    menu = bind.execute(sa.select(menus).where(sa.or_(menus.c.key == "analytics", menus.c.name == "Analytics"))).mappings().first()
    now = datetime.now(timezone.utc)
    if menu is None:
        menu_id = uuid.uuid4()
        bind.execute(menus.insert().values(
            id=menu_id, name="Analytics", key="analytics", path="/analytics", is_active=True,
            created_at=now, updated_at=now, deleted_at=None, deleted_by=None,
            created_by=None, updated_by=None,
        ))
    else:
        menu_id = menu["id"]
        bind.execute(menus.update().where(menus.c.id == menu_id).values(
            name="Analytics", key="analytics", path="/analytics", is_active=True,
            updated_at=now, deleted_at=None, deleted_by=None,
        ))

    existing_role_ids = set(bind.execute(sa.select(role_permissions.c.role_id).where(role_permissions.c.menu_id == menu_id)).scalars())
    for role in bind.execute(sa.select(roles)).mappings():
        if role["id"] in existing_role_ids:
            continue
        is_super_admin = role["name"] == "Super Admin"
        bind.execute(role_permissions.insert().values(
            id=uuid.uuid4(), role_id=role["id"], menu_id=menu_id,
            can_create=is_super_admin, can_view=is_super_admin,
            can_update=is_super_admin, can_delete=is_super_admin,
            task_visibility="individual", can_reallocate=False,
            created_at=now, updated_at=now, deleted_at=None, deleted_by=None,
            created_by=None, updated_by=None,
        ))


def downgrade():
    bind = op.get_bind()
    menus = sa.table("menus", sa.column("id", sa.Uuid()), sa.column("key", sa.String()), sa.column("name", sa.String()))
    role_permissions = sa.table("role_permissions", sa.column("menu_id", sa.Uuid()))
    menu_ids = sa.select(menus.c.id).where(sa.or_(menus.c.key == "analytics", menus.c.name == "Analytics"))
    bind.execute(role_permissions.delete().where(role_permissions.c.menu_id.in_(menu_ids)))
    bind.execute(menus.delete().where(sa.or_(menus.c.key == "analytics", menus.c.name == "Analytics")))
