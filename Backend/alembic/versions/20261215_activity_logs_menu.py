"""Ensure Activity Logs exists in role based application permissions."""

from datetime import datetime, timezone
import uuid

from alembic import op
import sqlalchemy as sa


revision = "20261215_activity_logs_menu"
down_revision = "20261215_tag_name_ci"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    op.create_table(
        "activity_logs_menu_migration_state",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("menu_id", sa.Uuid(), nullable=False),
        sa.Column("created_by_revision", sa.Boolean(), nullable=False),
        sa.Column("previous_name", sa.String(), nullable=True),
        sa.Column("previous_key", sa.String(), nullable=True),
        sa.Column("previous_path", sa.String(), nullable=True),
        sa.Column("previous_is_active", sa.Boolean(), nullable=True),
        sa.Column("previous_deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("previous_deleted_by", sa.Uuid(), nullable=True),
        sa.Column("previous_updated_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_table(
        "activity_logs_permission_migration_state",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("role_permission_id", sa.Uuid(), nullable=False),
        sa.Column("created_by_revision", sa.Boolean(), nullable=False),
        sa.Column("previous_can_create", sa.Boolean(), nullable=True),
        sa.Column("previous_can_view", sa.Boolean(), nullable=True),
        sa.Column("previous_can_update", sa.Boolean(), nullable=True),
        sa.Column("previous_can_delete", sa.Boolean(), nullable=True),
        sa.Column("previous_deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("previous_deleted_by", sa.Uuid(), nullable=True),
        sa.Column("previous_updated_at", sa.DateTime(timezone=True), nullable=True),
    )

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
    roles = sa.table(
        "roles",
        sa.column("id", sa.Uuid()),
        sa.column("name", sa.String()),
    )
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

    now = datetime.now(timezone.utc)
    menu = bind.execute(
        sa.select(menus).where(
            sa.or_(menus.c.key == "activityLogs", menus.c.name == "Activity Logs")
        )
    ).mappings().first()
    if menu is None:
        menu_id = uuid.uuid4()
        bind.execute(menus.insert().values(
            id=menu_id,
            name="Activity Logs",
            key="activityLogs",
            path="/activity-logs",
            is_active=True,
            created_at=now,
            updated_at=now,
            deleted_at=None,
            deleted_by=None,
            created_by=None,
            updated_by=None,
        ))
        menu_state = {
            "id": uuid.uuid4(),
            "menu_id": menu_id,
            "created_by_revision": True,
        }
    else:
        menu_id = menu["id"]
        menu_state = {
            "id": uuid.uuid4(),
            "menu_id": menu_id,
            "created_by_revision": False,
            "previous_name": menu["name"],
            "previous_key": menu["key"],
            "previous_path": menu["path"],
            "previous_is_active": menu["is_active"],
            "previous_deleted_at": menu["deleted_at"],
            "previous_deleted_by": menu["deleted_by"],
            "previous_updated_at": menu["updated_at"],
        }
        bind.execute(menus.update().where(menus.c.id == menu_id).values(
            name="Activity Logs",
            key="activityLogs",
            path="/activity-logs",
            is_active=True,
            updated_at=now,
            deleted_at=None,
            deleted_by=None,
        ))
    bind.execute(sa.table(
        "activity_logs_menu_migration_state",
        sa.column("id", sa.Uuid()),
        sa.column("menu_id", sa.Uuid()),
        sa.column("created_by_revision", sa.Boolean()),
        sa.column("previous_name", sa.String()),
        sa.column("previous_key", sa.String()),
        sa.column("previous_path", sa.String()),
        sa.column("previous_is_active", sa.Boolean()),
        sa.column("previous_deleted_at", sa.DateTime(timezone=True)),
        sa.column("previous_deleted_by", sa.Uuid()),
        sa.column("previous_updated_at", sa.DateTime(timezone=True)),
    ).insert().values(**menu_state))

    permission_state = sa.table(
        "activity_logs_permission_migration_state",
        sa.column("id", sa.Uuid()),
        sa.column("role_permission_id", sa.Uuid()),
        sa.column("created_by_revision", sa.Boolean()),
        sa.column("previous_can_create", sa.Boolean()),
        sa.column("previous_can_view", sa.Boolean()),
        sa.column("previous_can_update", sa.Boolean()),
        sa.column("previous_can_delete", sa.Boolean()),
        sa.column("previous_deleted_at", sa.DateTime(timezone=True)),
        sa.column("previous_deleted_by", sa.Uuid()),
        sa.column("previous_updated_at", sa.DateTime(timezone=True)),
    )
    for role in bind.execute(sa.select(roles)).mappings():
        permission = bind.execute(
            sa.select(role_permissions).where(
                role_permissions.c.role_id == role["id"],
                role_permissions.c.menu_id == menu_id,
            )
        ).mappings().first()
        is_super_admin = role["name"] == "Super Admin"
        if permission is None:
            permission_id = uuid.uuid4()
            bind.execute(role_permissions.insert().values(
                id=permission_id,
                role_id=role["id"],
                menu_id=menu_id,
                can_create=is_super_admin,
                can_view=is_super_admin,
                can_update=is_super_admin,
                can_delete=is_super_admin,
                task_visibility="individual",
                can_reallocate=False,
                created_at=now,
                updated_at=now,
                deleted_at=None,
                deleted_by=None,
                created_by=None,
                updated_by=None,
            ))
            bind.execute(permission_state.insert().values(
                id=uuid.uuid4(),
                role_permission_id=permission_id,
                created_by_revision=True,
            ))
            continue

        needs_restore = permission["deleted_at"] is not None
        needs_super_admin_access = is_super_admin and not all(
            permission[field]
            for field in ("can_create", "can_view", "can_update", "can_delete")
        )
        if not needs_restore and not needs_super_admin_access:
            continue

        bind.execute(permission_state.insert().values(
            id=uuid.uuid4(),
            role_permission_id=permission["id"],
            created_by_revision=False,
            previous_can_create=permission["can_create"],
            previous_can_view=permission["can_view"],
            previous_can_update=permission["can_update"],
            previous_can_delete=permission["can_delete"],
            previous_deleted_at=permission["deleted_at"],
            previous_deleted_by=permission["deleted_by"],
            previous_updated_at=permission["updated_at"],
        ))
        changes = {"updated_at": now, "deleted_at": None, "deleted_by": None}
        if is_super_admin:
            changes.update(
                can_create=True,
                can_view=True,
                can_update=True,
                can_delete=True,
            )
        bind.execute(
            role_permissions.update()
            .where(role_permissions.c.id == permission["id"])
            .values(**changes)
        )


def downgrade():
    bind = op.get_bind()
    state = sa.table(
        "activity_logs_permission_migration_state",
        sa.column("role_permission_id", sa.Uuid()),
        sa.column("created_by_revision", sa.Boolean()),
        sa.column("previous_can_create", sa.Boolean()),
        sa.column("previous_can_view", sa.Boolean()),
        sa.column("previous_can_update", sa.Boolean()),
        sa.column("previous_can_delete", sa.Boolean()),
        sa.column("previous_deleted_at", sa.DateTime(timezone=True)),
        sa.column("previous_deleted_by", sa.Uuid()),
        sa.column("previous_updated_at", sa.DateTime(timezone=True)),
    )
    role_permissions = sa.table(
        "role_permissions",
        sa.column("id", sa.Uuid()),
        sa.column("can_create", sa.Boolean()),
        sa.column("can_view", sa.Boolean()),
        sa.column("can_update", sa.Boolean()),
        sa.column("can_delete", sa.Boolean()),
        sa.column("updated_at", sa.DateTime(timezone=True)),
        sa.column("deleted_at", sa.DateTime(timezone=True)),
        sa.column("deleted_by", sa.Uuid()),
    )
    for previous in bind.execute(sa.select(state)).mappings():
        if previous["created_by_revision"]:
            bind.execute(role_permissions.delete().where(role_permissions.c.id == previous["role_permission_id"]))
        else:
            bind.execute(role_permissions.update().where(
                role_permissions.c.id == previous["role_permission_id"]
            ).values(
                can_create=previous["previous_can_create"],
                can_view=previous["previous_can_view"],
                can_update=previous["previous_can_update"],
                can_delete=previous["previous_can_delete"],
                updated_at=previous["previous_updated_at"],
                deleted_at=previous["previous_deleted_at"],
                deleted_by=previous["previous_deleted_by"],
            ))

    menu_state = sa.table(
        "activity_logs_menu_migration_state",
        sa.column("menu_id", sa.Uuid()),
        sa.column("created_by_revision", sa.Boolean()),
        sa.column("previous_name", sa.String()),
        sa.column("previous_key", sa.String()),
        sa.column("previous_path", sa.String()),
        sa.column("previous_is_active", sa.Boolean()),
        sa.column("previous_deleted_at", sa.DateTime(timezone=True)),
        sa.column("previous_deleted_by", sa.Uuid()),
        sa.column("previous_updated_at", sa.DateTime(timezone=True)),
    )
    menus = sa.table(
        "menus",
        sa.column("id", sa.Uuid()),
        sa.column("name", sa.String()),
        sa.column("key", sa.String()),
        sa.column("path", sa.String()),
        sa.column("is_active", sa.Boolean()),
        sa.column("updated_at", sa.DateTime(timezone=True)),
        sa.column("deleted_at", sa.DateTime(timezone=True)),
        sa.column("deleted_by", sa.Uuid()),
    )
    for previous in bind.execute(sa.select(menu_state)).mappings():
        if previous["created_by_revision"]:
            bind.execute(menus.delete().where(menus.c.id == previous["menu_id"]))
        else:
            bind.execute(menus.update().where(menus.c.id == previous["menu_id"]).values(
                name=previous["previous_name"],
                key=previous["previous_key"],
                path=previous["previous_path"],
                is_active=previous["previous_is_active"],
                updated_at=previous["previous_updated_at"],
                deleted_at=previous["previous_deleted_at"],
                deleted_by=previous["previous_deleted_by"],
            ))
    op.drop_table("activity_logs_permission_migration_state")
    op.drop_table("activity_logs_menu_migration_state")
