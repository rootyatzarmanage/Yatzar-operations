import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch
from uuid import uuid4

from yo.main import app
from yo.core.auth.permissions import can_assign_role, require_workspace_admin
from yo.core.exceptions import AppException
from yo.api.v1.endpoints.role import list_role_options


def make_user(role_name: str, *, is_system: bool = True):
    return SimpleNamespace(
        is_active=True,
        deleted_at=None,
        role=SimpleNamespace(
            name=role_name,
            is_system=is_system,
            deleted_at=None,
        ),
    )


class RoleOptionTests(unittest.IsolatedAsyncioTestCase):
    def test_role_options_route_is_registered(self):
        self.assertIn("/api/v1/roles/options", app.openapi()["paths"])

    async def test_workspace_admin_gets_only_assignable_role_options(self):
        admin = make_user("Admin")
        roles = [
            SimpleNamespace(id=uuid4(), name="Employee"),
            SimpleNamespace(id=uuid4(), name="Super Admin"),
        ]
        role_service = SimpleNamespace(list_all=AsyncMock(return_value=roles))

        with patch(
            "yo.api.v1.endpoints.role.RoleService",
            return_value=role_service,
        ):
            response = await list_role_options(object(), admin)

        self.assertEqual(
            [(option.id, option.name) for option in response.data],
            [(roles[0].id, "Employee")],
        )

    async def test_non_admin_cannot_access_workspace_role_options(self):
        with self.assertRaises(AppException) as raised:
            await require_workspace_admin(make_user("Employee", is_system=False))

        self.assertEqual(raised.exception.status_code, 403)

    def test_only_super_admin_can_assign_super_admin_role(self):
        self.assertFalse(can_assign_role(make_user("Admin"), "Super Admin"))
        self.assertTrue(can_assign_role(make_user("Super Admin"), "Super Admin"))
        self.assertTrue(can_assign_role(make_user("Admin"), "Employee"))


if __name__ == "__main__":
    unittest.main()
