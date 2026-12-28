"""Add a separate recipient list for attendance approval requests."""

from alembic import op

revision = "20261228_attendance_approval"
down_revision = "20261228_attendance_mail"
branch_labels = None
depends_on = None

TABLE = "activity_notification_recipients"
CONSTRAINT = "ck_activity_notification_recipient_category"
CATEGORIES = "'calls', 'meetings', 'tasks', 'inventory', 'attendance'"


def upgrade():
    op.drop_constraint(CONSTRAINT, TABLE, type_="check")
    op.create_check_constraint(CONSTRAINT, TABLE, f"activity_type IN ({CATEGORIES}, 'attendance_req')")


def downgrade():
    op.execute("DELETE FROM activity_notification_recipients WHERE activity_type = 'attendance_req'")
    op.drop_constraint(CONSTRAINT, TABLE, type_="check")
    op.create_check_constraint(CONSTRAINT, TABLE, f"activity_type IN ({CATEGORIES})")
