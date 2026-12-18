"""Create payroll profiles and payroll runs."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261218_payroll"
down_revision: Union[str, Sequence[str], None] = "20261218_emp_default_loc"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "payroll_profiles",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("employee_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("company", sa.String(length=150), nullable=False),
        sa.Column("cin", sa.String(length=100), nullable=False),
        sa.Column("signatory", sa.String(length=150), nullable=False),
        sa.Column("signature", sa.Text(), nullable=True),
        sa.Column("basic", sa.Float(), nullable=False),
        sa.Column("hra", sa.Float(), nullable=False),
        sa.Column("allowance", sa.Float(), nullable=False),
        sa.Column("epf", sa.Float(), nullable=False),
        sa.Column("esi", sa.Float(), nullable=False),
        sa.Column("pt", sa.Float(), nullable=False),
        sa.Column("tds", sa.Float(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("updated_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("deleted_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.ForeignKeyConstraint(["employee_id"], ["employees.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("employee_id", name="uq_payroll_profile_employee"),
    )
    op.create_index(
        "ix_payroll_profiles_employee_id",
        "payroll_profiles",
        ["employee_id"],
    )

    op.create_table(
        "payroll_runs",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("employee_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("payroll_month", sa.Date(), nullable=False),
        sa.Column("gross_pay", sa.Float(), nullable=False),
        sa.Column("total_deductions", sa.Float(), nullable=False),
        sa.Column("net_pay", sa.Float(), nullable=False),
        sa.Column("details", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("updated_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("deleted_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.ForeignKeyConstraint(["employee_id"], ["employees.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_payroll_runs_employee_id", "payroll_runs", ["employee_id"])
    op.create_index("ix_payroll_runs_payroll_month", "payroll_runs", ["payroll_month"])
    op.create_index(
        "uq_payroll_run_employee_month",
        "payroll_runs",
        ["employee_id", "payroll_month"],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
    )


def downgrade() -> None:
    op.drop_index("uq_payroll_run_employee_month", table_name="payroll_runs")
    op.drop_index("ix_payroll_runs_payroll_month", table_name="payroll_runs")
    op.drop_index("ix_payroll_runs_employee_id", table_name="payroll_runs")
    op.drop_table("payroll_runs")
    op.drop_index("ix_payroll_profiles_employee_id", table_name="payroll_profiles")
    op.drop_table("payroll_profiles")
