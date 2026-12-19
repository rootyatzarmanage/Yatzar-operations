"""Create persistent employee expense requests and receipt metadata."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261219_expenses"
down_revision: Union[str, Sequence[str], None] = "b738ac2ad30b"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "expense_requests",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("request_code", sa.String(length=20), nullable=False),
        sa.Column("employee_id", sa.Uuid(), nullable=False),
        sa.Column("expense_date", sa.Date(), nullable=False),
        sa.Column("category", sa.String(length=50), nullable=False),
        sa.Column("other_category", sa.String(length=80), nullable=True),
        sa.Column("amount", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("remarks", sa.Text(), nullable=False),
        sa.Column(
            "status",
            sa.String(length=20),
            server_default="pending",
            nullable=False,
        ),
        sa.Column("review_note", sa.Text(), nullable=True),
        sa.Column("reviewed_by", sa.Uuid(), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("payment_date", sa.Date(), nullable=True),
        sa.Column("payment_reference", sa.String(length=150), nullable=True),
        sa.Column("paid_by", sa.Uuid(), nullable=True),
        sa.Column("created_by", sa.Uuid(), nullable=True),
        sa.Column("updated_by", sa.Uuid(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "status IN ('pending', 'approved', 'rejected', 'paid')",
            name="ck_expense_requests_status",
        ),
        sa.CheckConstraint("amount > 0", name="ck_expense_requests_amount_positive"),
        sa.ForeignKeyConstraint(
            ["employee_id"], ["employees.id"], ondelete="RESTRICT"
        ),
        sa.ForeignKeyConstraint(
            ["reviewed_by"], ["users.id"], ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(["paid_by"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["updated_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_expense_requests_employee_id",
        "expense_requests",
        ["employee_id"],
    )
    op.create_index(
        "ix_expense_requests_expense_date",
        "expense_requests",
        ["expense_date"],
    )
    op.create_index(
        "ix_expense_requests_status",
        "expense_requests",
        ["status"],
    )
    op.create_index(
        "ix_expense_requests_request_code",
        "expense_requests",
        ["request_code"],
        unique=True,
    )

    op.create_table(
        "expense_attachments",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("expense_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("storage_name", sa.String(length=80), nullable=False),
        sa.Column("content_type", sa.String(length=100), nullable=False),
        sa.Column("size", sa.Integer(), nullable=False),
        sa.Column("uploaded_by", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["expense_id"], ["expense_requests.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["uploaded_by"], ["users.id"], ondelete="RESTRICT"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("storage_name"),
    )
    op.create_index(
        "ix_expense_attachments_expense_id",
        "expense_attachments",
        ["expense_id"],
    )


def downgrade() -> None:
    op.drop_index("ix_expense_attachments_expense_id", table_name="expense_attachments")
    op.drop_table("expense_attachments")
    op.drop_index("ix_expense_requests_request_code", table_name="expense_requests")
    op.drop_index("ix_expense_requests_status", table_name="expense_requests")
    op.drop_index("ix_expense_requests_expense_date", table_name="expense_requests")
    op.drop_index("ix_expense_requests_employee_id", table_name="expense_requests")
    op.drop_table("expense_requests")
