"""Add parental and sabbatical allowances and allow unpaid leave requests."""

import sqlalchemy as sa
from alembic import op

revision = "20261229_attendance_leave_types"
down_revision = "20261229_employee_documents"
branch_labels = None
depends_on = None

NEW_ALLOWANCES = ("paternity", "maternity", "sabbatical")
OLD_KEYS = "'duty', 'casual', 'sick', 'priv'"
NEW_KEYS = OLD_KEYS + ", 'lwp', 'paternity', 'maternity', 'sabbatical'"
REQUEST_CONSTRAINT = "ck_attendance_requests_leave_key"


def upgrade():
    for category in NEW_ALLOWANCES:
        for table, prefix, default, maximum in (
            ("yearly_leave_policies", "", "0", 366),
            ("monthly_leave_policies", "max_", "31", 31),
        ):
            name = f"{prefix}{category}_leave_days"
            op.add_column(table, sa.Column(name, sa.Float(), nullable=False, server_default=default))
            op.create_check_constraint(f"ck_{table}_{name}", table, f"{name} BETWEEN 0 AND {maximum}")
    op.drop_constraint(REQUEST_CONSTRAINT, "attendance_requests", type_="check")
    op.create_check_constraint(REQUEST_CONSTRAINT, "attendance_requests", f"leave_key IN ({NEW_KEYS})")

    op.execute("""
        UPDATE attendance_requests
        SET detail_label = 'Earned Leave',
            detail_summary = regexp_replace(detail_summary, '^Privilege leave', 'Earned Leave', 'i')
        WHERE leave_key = 'priv' AND lower(detail_label) = 'privilege leave'
    """)
    for slot in ("morning", "afternoon"):
        op.execute(f"""
            UPDATE attendance_records SET {slot}_label = 'Earned Leave'
            WHERE {slot}_status = 'leave' AND lower({slot}_label) = 'privilege leave'
        """)


def downgrade():
    # An older application cannot represent requests in the new categories.
    op.drop_constraint(REQUEST_CONSTRAINT, "attendance_requests", type_="check")
    op.create_check_constraint(REQUEST_CONSTRAINT, "attendance_requests", f"leave_key IN ({OLD_KEYS})")
    for category in reversed(NEW_ALLOWANCES):
        for table, prefix in (("yearly_leave_policies", ""), ("monthly_leave_policies", "max_")):
            name = f"{prefix}{category}_leave_days"
            op.drop_constraint(f"ck_{table}_{name}", table, type_="check")
            op.drop_column(table, name)
