from typing import Sequence
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from yo.core.exceptions import AppException, ConflictException, NotFoundException
from yo.models.permission import Role, RolePermission
from yo.models.user import User, user_workspaces
from yo.repositories.role import RoleRepository
from yo.schemas.requests.role import ActivityVisibilityUpdateRequest, RoleCreateRequest
from yo.schemas.responses.role import WorkspaceActivityVisibilityResponse
from yo.schemas.responses.workspace import (
    WorkspaceTeamMemberResponse,
    WorkspaceTeamPermissionResponse,
    WorkspaceTeamResponse,
    WorkspaceTeamRoleResponse,
)
from yo.services.workspace import WorkspaceService
from yo.core.cache import AsyncTTLCache
from yo.core.config import settings


permission_cache = AsyncTTLCache[UUID, dict](settings.PERMISSION_CACHE_TTL_SECONDS, max_size=2048)

WORKSPACE_TEAM_MENU_KEYS = {
    "analytics", "workspaceTeam", "contacts", "leads", "customers", "tasks", "meetings",
    "calls", "inventory", "templates", "products", "campaigns", "emailMarketing", "eventWebinar", "tags",
}


async def clear_permission_cache() -> None:
    await permission_cache.clear()


class RoleService:
    def __init__(self, session: AsyncSession):
        self.session = session
        self.repository = RoleRepository(session)

    async def _save_permissions(self, role: Role, permissions: dict) -> None:
        menus = {menu.name: menu for menu in await self.repository.menus()}
        unknown_menus = set(permissions) - menus.keys()
        if unknown_menus:
            names = ", ".join(sorted(unknown_menus))
            raise ConflictException(f"Unknown menu permission(s): {names}.")

        existing_permissions = {
            permission.menu_id: permission
            for permission in await self.repository.permissions_for_role(role.id)
        }
        for menu_name, menu in menus.items():
            values = permissions.get(menu_name)
            existing = existing_permissions.get(menu.id)
            if not existing:
                existing = RolePermission(role_id=role.id, menu_id=menu.id)
                self.repository.add_permission(existing)
            existing.deleted_at = None
            existing.can_create = values.create if values else False
            existing.can_view = values.view if values else False
            existing.can_update = values.update if values else False
            existing.can_delete = values.delete if values else False
            is_tasks_menu = menu.key == "tasks"
            existing.task_visibility = values.task_visibility if values and is_tasks_menu else "individual"
            existing.can_reallocate = values.can_reallocate if values and is_tasks_menu else False

    async def create(self, request: RoleCreateRequest) -> Role:
        if await self.repository.get_by_name(request.name):
            raise ConflictException(f"Role '{request.name}' already exists.")
        role = Role(name=request.name.strip(), description=request.description)
        role = await self.repository.create(role)
        await self._save_permissions(role, request.permissions)
        role = await self.repository.update(role)
        await permission_cache.delete(role.id)
        return role

    async def list_all(self) -> Sequence[Role]:
        return await self.repository.list_all()

    async def get_by_id(self, role_id: UUID) -> Role:
        role = await self.repository.get_by_id(role_id)
        if not role:
            raise NotFoundException("Role", str(role_id))
        return role

    async def update(self, role_id: UUID, request: RoleCreateRequest) -> Role:
        role = await self.get_by_id(role_id)
        duplicate = await self.repository.get_by_name(request.name)
        if duplicate and duplicate.id != role.id:
            raise ConflictException(f"Role '{request.name}' already exists.")
        if role.is_system and request.name.strip() != role.name:
            raise ConflictException("System roles cannot be renamed.")
        role.name = request.name.strip()
        role.description = request.description
        await self._save_permissions(role, request.permissions)
        role = await self.repository.update(role)
        await permission_cache.delete(role.id)
        return role

    async def delete(self, role_id: UUID) -> None:
        role = await self.get_by_id(role_id)
        if role.is_system:
            raise ConflictException("System roles cannot be deleted.")
        await self.repository.soft_delete(role)
        await permission_cache.delete(role.id)

    async def _permission_map(self, role_id: UUID) -> dict:
        permission_map = await permission_cache.get(role_id)
        if permission_map is None:
            permission_map = await self.repository.permission_map_for_role(role_id)
            await permission_cache.set(role_id, permission_map)
        return permission_map

    async def activity_visibility_for_workspace(self, role_id: UUID | None, workspace_id: UUID | None) -> dict[str, dict]:
        if role_id is None or workspace_id is None:
            individual = {"visibility": "individual", "created_by_user_ids": [], "assigned_to_user_ids": [], "groups": []}
            return {key: individual.copy() for key in ("tasks", "calls", "meetings")}
        settings = await self.repository.activity_visibility_for_workspace(role_id, workspace_id)
        if any(setting["visibility"] == "other" for setting in settings.values()):
            member_ids = {member["user_id"] for member in await self.repository.active_workspace_activity_members(workspace_id)}
            settings = {
                key: {
                    **setting,
                    "groups": [{**group, "user_ids": [user_id for user_id in group["user_ids"] if user_id in member_ids]} for group in setting["groups"]],
                    "created_by_user_ids": [user_id for user_id in setting["created_by_user_ids"] if user_id in member_ids],
                    "assigned_to_user_ids": [user_id for user_id in setting["assigned_to_user_ids"] if user_id in member_ids],
                } if setting["visibility"] == "other" else setting
                for key, setting in settings.items()
            }
        return settings

    async def activity_visibility_for(self, role_id: UUID | None, workspace_id: UUID | None, menu_key: str) -> dict:
        settings = await self.activity_visibility_for_workspace(role_id, workspace_id)
        return settings.get(menu_key, {"visibility": "individual", "created_by_user_ids": [], "assigned_to_user_ids": [], "groups": []})

    async def workspace_activity_visibility(self, role_id: UUID, workspace_id: UUID, user_id: UUID) -> WorkspaceActivityVisibilityResponse:
        role = await self.repository.get_by_id(role_id)
        if not role:
            raise NotFoundException("Role", str(role_id))
        await WorkspaceService(self.session).ensure_access(user_id, workspace_id)
        settings = await self.repository.activity_visibility_for_workspace(role_id, workspace_id)
        members = await self.repository.active_workspace_activity_members(workspace_id)
        member_ids = {member["user_id"] for member in members}
        for setting in settings.values():
            if setting["visibility"] == "other":
                if not setting["groups"]:
                    legacy_ids = list(dict.fromkeys(setting["created_by_user_ids"] + setting["assigned_to_user_ids"]))
                    setting["groups"] = [{"name": "Group 1", "user_ids": legacy_ids}]
                setting["groups"] = [{**group, "user_ids": [selected_id for selected_id in group["user_ids"] if selected_id in member_ids]} for group in setting["groups"]]
                setting["created_by_user_ids"] = [selected_id for selected_id in setting["created_by_user_ids"] if selected_id in member_ids]
                setting["assigned_to_user_ids"] = [selected_id for selected_id in setting["assigned_to_user_ids"] if selected_id in member_ids]
        return WorkspaceActivityVisibilityResponse.model_validate({
            "workspace_id": workspace_id,
            "members": members,
            "settings": settings,
        })

    async def update_workspace_activity_visibility(
        self,
        role_id: UUID,
        workspace_id: UUID,
        request: ActivityVisibilityUpdateRequest,
        user_id: UUID,
    ) -> WorkspaceActivityVisibilityResponse:
        role = await self.repository.get_by_id(role_id)
        if not role:
            raise NotFoundException("Role", str(role_id))
        await WorkspaceService(self.session).ensure_access(user_id, workspace_id)
        member_ids = {member["user_id"] for member in await self.repository.active_workspace_activity_members(workspace_id)}
        settings = request.model_dump()
        for setting in settings.values():
            if setting["visibility"] == "other":
                if not setting["groups"]:
                    legacy_ids = list(dict.fromkeys(setting["created_by_user_ids"] + setting["assigned_to_user_ids"]))
                    if legacy_ids:
                        setting["groups"] = [{"name": "Group 1", "user_ids": legacy_ids}]
                group_user_ids = list(dict.fromkeys(user_id for group in setting["groups"] for user_id in group["user_ids"]))
                setting["created_by_user_ids"] = group_user_ids
                setting["assigned_to_user_ids"] = group_user_ids
            else:
                setting["groups"] = []
        selected_ids = {
            user_id
            for setting in settings.values()
            for field in ("created_by_user_ids", "assigned_to_user_ids")
            for user_id in setting[field]
        }
        if not selected_ids.issubset(member_ids):
            raise AppException("Visibility selections must contain only active members of this workspace.", 422)
        await self.repository.save_activity_visibility(role_id, workspace_id, settings, user_id)
        return await self.workspace_activity_visibility(role_id, workspace_id, user_id)

    async def check_permission(self, user, menu_key: str, action: str) -> None:
        role = user.role
        if user.is_active and user.deleted_at is None and role and role.deleted_at is None:
            if role.is_system and role.name == "Super Admin":
                return
            permissions = await self._permission_map(role.id)
            permission_key = "can_reallocate" if action == "reallocate" else action
            if permissions.get(menu_key, {}).get(permission_key, False):
                return
        raise AppException("You do not have permission to perform this action.", 403)

    async def effective_permissions(self, user) -> list[dict]:
        role = user.role
        if not role or role.deleted_at is not None:
            return []
        return list((await self._effective_permissions_by_menu(role)).values())

    async def _effective_permissions_by_menu(self, role: Role) -> dict[str, dict]:
        permissions = await self._permission_map(role.id)
        superadmin = role.is_system and role.name == "Super Admin"
        return {
            key: {
                "menu": values["menu"],
                **{
                    action: superadmin or bool(values[action])
                    for action in ("create", "view", "update", "delete")
                },
                "task_visibility": values.get("task_visibility", "individual"),
                "can_reallocate": key != "workspaceTeam" and (superadmin or bool(values.get("can_reallocate", False))),
            }
            for key, values in permissions.items()
        }

    async def workspace_team(self, workspace_id: UUID, viewer: User) -> WorkspaceTeamResponse:
        await self.check_workspace_team_access(workspace_id, viewer, "view")
        viewer_permissions = await self._effective_permissions_by_menu(viewer.role)
        superadmin = viewer.role.is_system and viewer.role.name == "Super Admin"
        can_inspect_roles = superadmin or (
            viewer_permissions.get("workspaceTeam", {}).get("update", False)
            and viewer_permissions.get("appPermission", {}).get("view", False)
        )

        members = []
        roles = {}
        workspace_members = await self.repository.active_workspace_members(workspace_id, include_inactive=True)
        if not any(user.id == viewer.id for user, _, _ in workspace_members):
            # The auth query does not load `viewer.employee`. Accessing that
            # relationship here would trigger sync lazy loading in an async
            # request and raise MissingGreenlet. Resolve the role explicitly
            # and omit the optional employee relation for this fallback row.
            viewer_role = await self.repository.get_by_id(viewer.role_id) if viewer.role_id else None
            workspace_members.append((viewer, None, viewer_role))
        for user, employee, role in workspace_members:
            members.append(WorkspaceTeamMemberResponse(
                user_id=user.id,
                name=self.repository.workspace_member_name(user, employee),
                email=user.email,
                photo=user.profile_image or (employee.photo if employee else None),
                role_id=role.id if role and (can_inspect_roles or user.id == viewer.id) else None,
                employment_status=employee.employment_status if employee else None,
                is_active=user.is_active,
            ))
            if role and role.id not in roles and (can_inspect_roles or user.id == viewer.id):
                permissions = await self._effective_permissions_by_menu(role)
                activity_modes = await self.repository.activity_visibility_modes_for_workspace(role.id, workspace_id)
                roles[role.id] = WorkspaceTeamRoleResponse(
                    id=role.id,
                    name=role.name,
                    editable=can_inspect_roles
                    and (superadmin or viewer_permissions.get("appPermission", {}).get("update", False))
                    and not (role.is_system and role.name == "Super Admin"),
                    permissions=[
                        WorkspaceTeamPermissionResponse(
                            **values,
                            visibility=activity_modes.get(key) if values["view"] else None,
                        )
                        for key, values in permissions.items()
                        if key in WORKSPACE_TEAM_MENU_KEYS
                    ],
                )
        members.sort(key=lambda member: (member.name.casefold(), member.email.casefold()))
        return WorkspaceTeamResponse(members=members, roles=list(roles.values()))

    async def check_workspace_team_access(self, workspace_id: UUID, viewer: User, action: str) -> None:
        await self.check_permission(viewer, "workspaceTeam", "view")
        if action != "view":
            await self.check_permission(viewer, "workspaceTeam", action)
        await WorkspaceService(self.session).ensure_access(viewer.id, workspace_id)

    async def update_workspace_member_permissions(
        self, workspace_id: UUID, viewer: User, user_id: UUID, role_id: UUID,
        changes: dict[str, dict[str, bool]],
    ) -> None:
        await self.check_workspace_team_access(workspace_id, viewer, "update")
        await self.check_permission(viewer, "appPermission", "view")
        await self.check_permission(viewer, "appPermission", "update")
        assigned_role = await self.session.scalar(
            select(User.role_id).join(user_workspaces, user_workspaces.c.user_id == User.id).where(
                User.id == user_id, User.is_active.is_(True), User.deleted_at.is_(None),
                user_workspaces.c.workspace_id == workspace_id,
            ).with_for_update(of=User)
        )
        if assigned_role != role_id:
            raise ConflictException("The member or their role has changed. Refresh the team and try again.")
        role = await self.session.scalar(select(Role).where(
            Role.id == role_id, Role.deleted_at.is_(None),
        ).with_for_update())
        if role is None or (role.is_system and role.name == "Super Admin"):
            raise AppException("This role cannot be edited here.", 403)

        menus = {menu.name: menu for menu in await self.repository.menus() if menu.key in WORKSPACE_TEAM_MENU_KEYS}
        actions = {"view", "create", "update", "delete"}
        if any(name not in menus or not values.keys() <= actions for name, values in changes.items()):
            raise AppException("Only workspace module permissions can be edited here.", 422)
        existing = {item.menu_id: item for item in await self.repository.permissions_for_role(role_id)}
        for name, values in changes.items():
            menu_id = menus[name].id
            permission = existing.get(menu_id)
            if permission is None:
                permission = RolePermission(role_id=role_id, menu_id=menu_id)
                self.repository.add_permission(permission)
            elif permission.deleted_at is not None:
                for action in actions:
                    setattr(permission, f"can_{action}", False)
                permission.can_reallocate = False
                permission.task_visibility = "individual"
                permission.deleted_at = None
            for action, enabled in values.items():
                setattr(permission, f"can_{action}", enabled)
        await self.session.flush()
        await permission_cache.delete(role_id)
