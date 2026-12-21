"""Add workflow status, version, and payment tracking columns to payroll_runs."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261218_payroll_payments"
down_revision: Union[str, Sequence[str], None] = "86cece581357"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "payroll_runs",
        sa.Column("status", sa.String(length=20), nullable=False, server_default="draft"),
    )
    op.add_column(
        "payroll_runs",
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
    )
    op.add_column(
        "payroll_runs",
        sa.Column("is_paid", sa.Boolean(), nullable=False, server_default=sa.text("false")),
    )
    op.add_column(
        "payroll_runs",
        sa.Column("paid_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "payroll_runs",
        sa.Column("paid_note", sa.Text(), nullable=True),
    )
    op.add_column(
        "payroll_runs",
        sa.Column("paid_by", sa.Uuid(as_uuid=True), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("payroll_runs", "paid_by")
    op.drop_column("payroll_runs", "paid_note")
    op.drop_column("payroll_runs", "paid_at")
    op.drop_column("payroll_runs", "is_paid")
    op.drop_column("payroll_runs", "version")
    op.drop_column("payroll_runs", "status")
