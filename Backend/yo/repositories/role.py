from datetime import datetime, timezone
from typing import Sequence
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from yo.models.permission import Menu, Role, RolePermission
from yo.models.employee import Employee
from yo.models.role_activity_visibility import RoleActivityVisibility
from yo.models.user import User, user_workspaces


class RoleRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def get_by_id(self, role_id: UUID) -> Role | None:
        result = await self.session.execute(
            select(Role).execution_options(populate_existing=True).options(selectinload(Role.permissions).selectinload(RolePermission.menu)).where(Role.id == role_id, Role.deleted_at.is_(None))
        )
        return result.scalars().first()

    async def get_by_name(self, name: str) -> Role | None:
        result = await self.session.execute(
            select(Role).where(
                func.lower(Role.name) == name.casefold(),
                Role.deleted_at.is_(None),
            )
        )
        return result.scalars().first()
        

    async def list_all(self) -> Sequence[Role]:
        result = await self.session.execute(
            select(Role).execution_options(populate_existing=True).options(selectinload(Role.permissions).selectinload(RolePermission.menu)).where(Role.deleted_at.is_(None)).order_by(Role.name)
        )
        return result.scalars().unique().all()

    async def menus(self) -> Sequence[Menu]:
        result = await self.session.execute(select(Menu).where(Menu.deleted_at.is_(None), Menu.is_active.is_(True)).order_by(Menu.name))
        return result.scalars().all()

    async def create(self, role: Role) -> Role:
        self.session.add(role)
        await self.session.flush()
        return await self.get_by_id(role.id)

    async def update(self, role: Role) -> Role:
        await self.session.flush()
        return await self.get_by_id(role.id)

    async def soft_delete(self, role: Role) -> None:
        role.deleted_at = datetime.now(timezone.utc)
        await self.session.flush()

    async def permissions_for_role(self, role_id: UUID):
        result = await self.session.execute(
            select(RolePermission).where(RolePermission.role_id == role_id)
        )
        return result.scalars().all()

    async def has_permission(self, role_id: UUID, menu_key: str, action: str) -> bool:
        return await self.session.scalar(
            select(RolePermission.id).join(Menu).where(
                RolePermission.role_id == role_id,
                RolePermission.deleted_at.is_(None),
                Menu.key == menu_key,
                Menu.deleted_at.is_(None),
                Menu.is_active.is_(True),
                getattr(RolePermission, f"can_{action}").is_(True),
            ).limit(1)
        ) is not None

    async def permission_map_for_role(self, role_id: UUID) -> dict[str, dict]:
        result = await self.session.execute(
            select(Menu.key, Menu.name, RolePermission.can_create, RolePermission.can_view,
                   RolePermission.can_update, RolePermission.can_delete,
                   RolePermission.task_visibility, RolePermission.can_reallocate)
            .select_from(Menu)
            .outerjoin(RolePermission, (RolePermission.menu_id == Menu.id) & (RolePermission.role_id == role_id) & RolePermission.deleted_at.is_(None))
            .where(Menu.deleted_at.is_(None), Menu.is_active.is_(True))
            .order_by(Menu.name)
        )
        return {
            key: {
                "menu": name,
                "create": bool(can_create), "view": bool(can_view),
                "update": bool(can_update), "delete": bool(can_delete),
                "task_visibility": task_visibility or "individual",
                "can_reallocate": bool(can_reallocate),
            }
            for key, name, can_create, can_view, can_update, can_delete, task_visibility, can_reallocate in result.all()
        }

    async def activity_visibility_for_workspace(self, role_id: UUID, workspace_id: UUID) -> dict[str, dict]:
        result = await self.session.execute(
            select(Menu.key, RoleActivityVisibility)
            .join(RoleActivityVisibility, RoleActivityVisibility.menu_id == Menu.id)
            .where(
                RoleActivityVisibility.role_id == role_id,
                RoleActivityVisibility.workspace_id == workspace_id,
                Menu.key.in_(("tasks", "calls", "meetings")),
                Menu.deleted_at.is_(None),
                Menu.is_active.is_(True),
            )
        )
        settings = {key: record for key, record in result.all()}
        return {
            key: {
                "visibility": settings[key].visibility if key in settings else "individual",
                "created_by_user_ids": [UUID(user_id) for user_id in settings[key].created_by_user_ids] if key in settings else [],
                "assigned_to_user_ids": [UUID(user_id) for user_id in settings[key].assigned_to_user_ids] if key in settings else [],
                "groups": [
                    {"name": group.get("name", f"Group {index + 1}"), "user_ids": [UUID(user_id) for user_id in group.get("user_ids", [])]}
                    for index, group in enumerate(settings[key].member_groups)
                ] if key in settings else [],
            }
            for key in ("tasks", "calls", "meetings")
        }

    async def activity_visibility_modes_for_workspace(self, role_id: UUID, workspace_id: UUID) -> dict[str, str]:
        result = await self.session.execute(
            select(Menu.key, RoleActivityVisibility.visibility)
            .join(RoleActivityVisibility, RoleActivityVisibility.menu_id == Menu.id)
            .where(
                RoleActivityVisibility.role_id == role_id,
                RoleActivityVisibility.workspace_id == workspace_id,
                Menu.key.in_(("tasks", "calls", "meetings")),
                Menu.deleted_at.is_(None),
                Menu.is_active.is_(True),
            )
        )
        return {key: mode for key, mode in result.all()}

    async def active_workspace_members(
        self, workspace_id: UUID, *, for_activity: bool = False, include_inactive: bool = False,
    ) -> list[tuple[User, Employee | None, Role | None]]:
        result = await self.session.execute(
            select(User, Employee, Role)
            .join(user_workspaces, user_workspaces.c.user_id == User.id)
            .outerjoin(Employee, Employee.user_id == User.id)
            .outerjoin(Role, (Role.id == User.role_id) & Role.deleted_at.is_(None))
            .where(
                user_workspaces.c.workspace_id == workspace_id,
                *([] if include_inactive else [User.is_active.is_(True)]),
                User.deleted_at.is_(None),
            )
            .order_by(User.first_name, User.last_name, User.username)
        )
        members = []
        for user, employee, role in result.all():
            if for_activity and employee and (
                employee.status != 1
                or employee.deleted_at is not None
                or (employee.employment_status and employee.employment_status.strip().lower() != "active")
            ):
                continue
            members.append((user, employee, role))
        return members

    @staticmethod
    def workspace_member_name(user: User, employee: Employee | None) -> str:
        name = (employee.display_name or employee.employee_name) if employee else None
        return name or " ".join(part for part in (user.first_name, user.last_name) if part).strip() or user.username

    async def active_workspace_activity_members(self, workspace_id: UUID) -> list[dict]:
        return [
            {"user_id": user.id, "name": self.workspace_member_name(user, employee)}
            for user, employee, _ in await self.active_workspace_members(workspace_id, for_activity=True)
        ]

    async def save_activity_visibility(
        self,
        role_id: UUID,
        workspace_id: UUID,
        settings_by_key: dict[str, dict],
        updated_by: UUID,
    ) -> None:
        menu_result = await self.session.execute(
            select(Menu.key, Menu.id).where(
                Menu.key.in_(settings_by_key), Menu.deleted_at.is_(None), Menu.is_active.is_(True),
            )
        )
        menu_ids = {key: menu_id for key, menu_id in menu_result.all()}
        existing_result = await self.session.execute(
            select(RoleActivityVisibility).where(
                RoleActivityVisibility.role_id == role_id,
                RoleActivityVisibility.workspace_id == workspace_id,
            )
        )
        existing_by_menu = {row.menu_id: row for row in existing_result.scalars().all()}
        for key, values in settings_by_key.items():
            menu_id = menu_ids.get(key)
            if menu_id is None:
                continue
            record = existing_by_menu.get(menu_id)
            if record is None:
                record = RoleActivityVisibility(
                    role_id=role_id,
                    menu_id=menu_id,
                    workspace_id=workspace_id,
                    created_by=updated_by,
                )
                self.session.add(record)
            record.visibility = values["visibility"]
            record.created_by_user_ids = [str(user_id) for user_id in values["created_by_user_ids"]]
            record.assigned_to_user_ids = [str(user_id) for user_id in values["assigned_to_user_ids"]]
            record.member_groups = [
                {"name": group["name"], "user_ids": [str(user_id) for user_id in group["user_ids"]]}
                for group in values["groups"]
            ]
            record.updated_by = updated_by
        await self.session.flush()

    def add_permission(self, permission: RolePermission) -> None:
        self.session.add(permission)
