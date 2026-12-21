"""Add dynamic earnings, effective month, and salary history to payroll_profiles."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261219_payroll_structure"
down_revision: Union[str, Sequence[str], None] = "20261218_payroll_payments"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "payroll_profiles",
        sa.Column("effective_month", sa.String(length=7), nullable=True),
    )
    op.add_column(
        "payroll_profiles",
        sa.Column("earnings", sa.JSON(), nullable=False, server_default=sa.text("'[]'")),
    )
    op.add_column(
        "payroll_profiles",
        sa.Column("salary_history", sa.JSON(), nullable=False, server_default=sa.text("'[]'")),
    )


def downgrade() -> None:
    op.drop_column("payroll_profiles", "salary_history")
    op.drop_column("payroll_profiles", "earnings")
    op.drop_column("payroll_profiles", "effective_month")
