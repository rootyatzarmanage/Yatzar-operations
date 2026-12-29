"""Add bank branch and ESI number to employee records."""

import sqlalchemy as sa
from alembic import op

revision = "20261229_payslip_employee_fields"
down_revision = "20261228_attendance_approval"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("employees", sa.Column("bank_branch", sa.String(150), nullable=True))
    op.add_column("employees", sa.Column("esi_number", sa.String(30), nullable=True))


def downgrade():
    op.drop_column("employees", "esi_number")
    op.drop_column("employees", "bank_branch")
