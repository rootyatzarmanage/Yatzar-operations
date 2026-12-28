"""Add attendance mail settings and role permissions."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

revision = "20261228_attendance_mail"
down_revision = "20261223_workspace_team"
branch_labels = None
depends_on = None

MENU_ID = "ede78fef-96a6-458b-b75d-0a393a80477a"
RECIPIENT_CHECK = "ck_activity_notification_recipient_category"


def upgrade():
    op.add_column("email_notification_settings", sa.Column("attendance_smtp", JSONB()))
    op.add_column("email_notification_settings", sa.Column("attendance_templates", JSONB()))
    op.drop_constraint(RECIPIENT_CHECK, "activity_notification_recipients", type_="check")
    op.create_check_constraint(RECIPIENT_CHECK, "activity_notification_recipients",
                               "activity_type IN ('calls', 'meetings', 'tasks', 'inventory', 'attendance')")
    op.get_bind().execute(sa.text("""
        WITH new_menu AS (
            INSERT INTO menus (id, name, key, path, is_active, created_at, updated_at)
            VALUES (CAST(:menu_id AS uuid), 'Attendance', 'attendance', '/attendance', true, now(), now())
            ON CONFLICT (key) DO NOTHING
            RETURNING id
        )
        INSERT INTO role_permissions (
            id, role_id, menu_id, can_create, can_view, can_update, can_delete, created_at, updated_at
        )
        SELECT gen_random_uuid(), roles.id, new_menu.id,
               roles.name IN ('Super Admin', 'Admin', 'Employee'),
               roles.name IN ('Super Admin', 'Admin', 'Employee'),
               roles.name IN ('Super Admin', 'Admin'),
               false, now(), now()
        FROM roles CROSS JOIN new_menu
        WHERE roles.deleted_at IS NULL
    """), {"menu_id": MENU_ID})


def downgrade():
    bind = op.get_bind()
    bind.execute(sa.text("DELETE FROM role_permissions WHERE menu_id = CAST(:menu_id AS uuid)"), {"menu_id": MENU_ID})
    bind.execute(sa.text("DELETE FROM menus WHERE id = CAST(:menu_id AS uuid)"), {"menu_id": MENU_ID})
    op.execute("DELETE FROM activity_notification_recipients WHERE activity_type = 'attendance'")
    op.drop_constraint(RECIPIENT_CHECK, "activity_notification_recipients", type_="check")
    op.create_check_constraint(RECIPIENT_CHECK, "activity_notification_recipients",
                               "activity_type IN ('calls', 'meetings', 'tasks', 'inventory')")
    op.drop_column("email_notification_settings", "attendance_templates")
    op.drop_column("email_notification_settings", "attendance_smtp")
