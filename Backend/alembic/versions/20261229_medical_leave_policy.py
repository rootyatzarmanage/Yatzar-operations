"""Set Casual and Medical Leave allowances and rename stored Medical Leave labels."""

import sqlalchemy as sa
from alembic import op

revision = "20261229_medical_leave_policy"
down_revision = "20261229_attendance_leave_types"
branch_labels = None
depends_on = None


def upgrade():
    for table, fields, amount in (
        ("yearly_leave_policies", ("casual_leave_days", "sick_leave_days"), 12),
        ("monthly_leave_policies", ("max_casual_leave_days", "max_sick_leave_days"), 1),
    ):
        for field in fields:
            op.alter_column(table, field, server_default=sa.text(str(amount)))
            op.execute(f"UPDATE {table} SET {field} = {amount} WHERE deleted_at IS NULL")
    op.execute("""
        UPDATE attendance_requests
        SET detail_label = 'Medical Leave',
            detail_summary = regexp_replace(detail_summary, '^Sick leave', 'Medical Leave', 'i')
        WHERE leave_key = 'sick' AND lower(detail_label) = 'sick leave'
    """)
    for slot in ("morning", "afternoon"):
        op.execute(f"""
            UPDATE attendance_records SET {slot}_label = 'Medical Leave'
            WHERE {slot}_status = 'leave' AND lower({slot}_label) = 'sick leave'
        """)


def downgrade():
    for table, fields, defaults in (
        ("yearly_leave_policies", ("casual_leave_days", "sick_leave_days"), (12, 8)),
        ("monthly_leave_policies", ("max_casual_leave_days", "max_sick_leave_days"), (2, 2)),
    ):
        for field, amount in zip(fields, defaults):
            op.alter_column(table, field, server_default=sa.text(str(amount)))
    op.execute("""
        UPDATE attendance_requests
        SET detail_label = 'Sick Leave',
            detail_summary = regexp_replace(detail_summary, '^Medical Leave', 'Sick Leave', 'i')
        WHERE leave_key = 'sick' AND detail_label = 'Medical Leave'
    """)
    for slot in ("morning", "afternoon"):
        op.execute(f"""
            UPDATE attendance_records SET {slot}_label = 'Sick Leave'
            WHERE {slot}_status = 'leave' AND {slot}_label = 'Medical Leave'
        """)
