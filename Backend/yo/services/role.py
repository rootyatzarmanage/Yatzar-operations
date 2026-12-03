from typing import Sequence
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from yo.core.exceptions import AppException, ConflictException, NotFoundException
from yo.models.permission import Role, RolePermission
from yo.repositories.role import RoleRepository
from yo.schemas.requests.role import RoleCreateRequest
from yo.core.cache import AsyncTTLCache
from yo.core.config import settings


permission_cache = AsyncTTLCache[UUID, dict](settings.PERMISSION_CACHE_TTL_SECONDS, max_size=2048)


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

    async def check_permission(self, user, menu_key: str, action: str) -> None:
        role = user.role
        if user.is_active and user.deleted_at is None and role and role.deleted_at is None:
            if role.is_system and role.name == "Super Admin":
                return
            permissions = await self._permission_map(role.id)
            if permissions.get(menu_key, {}).get(action, False):
                return
        raise AppException("You do not have permission to perform this action.", 403)

    async def effective_permissions(self, user) -> list[dict]:
        role = user.role
        if not role or role.deleted_at is not None:
            return []
        permissions = await self._permission_map(role.id)
        superadmin = role.is_system and role.name == "Super Admin"
        return [
            {
                "menu": values["menu"],
                **{
                    action: superadmin or bool(values[action])
                    for action in ("create", "view", "update", "delete")
                },
            }
            for values in permissions.values()
        ]
