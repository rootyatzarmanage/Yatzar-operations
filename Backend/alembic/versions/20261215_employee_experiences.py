"""Add structured work experience entries for employee profiles."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261215_employee_experiences"
down_revision: Union[str, Sequence[str], None] = (
    "f13dab4b2401",
    "c244ef725dea",
)
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "employee_experiences",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("employee_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("job_title", sa.String(length=150), nullable=False),
        sa.Column("organization", sa.String(length=150), nullable=False),
        sa.Column("location", sa.String(length=150), nullable=True),
        sa.Column("location_type", sa.String(length=30), nullable=True),
        sa.Column("employment_type", sa.String(length=50), nullable=True),
        sa.Column("source", sa.String(length=100), nullable=True),
        sa.Column("is_current", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("start_month", sa.SmallInteger(), nullable=False),
        sa.Column("start_year", sa.SmallInteger(), nullable=False),
        sa.Column("end_month", sa.SmallInteger(), nullable=True),
        sa.Column("end_year", sa.SmallInteger(), nullable=True),
        sa.Column("highlights", sa.Text(), nullable=True),
        sa.Column("skills", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("updated_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("deleted_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.CheckConstraint(
            "start_month BETWEEN 1 AND 12",
            name="ck_employee_experiences_start_month",
        ),
        sa.CheckConstraint(
            "end_month IS NULL OR end_month BETWEEN 1 AND 12",
            name="ck_employee_experiences_end_month",
        ),
        sa.CheckConstraint(
            "is_current OR (end_month IS NOT NULL AND end_year IS NOT NULL)",
            name="ck_employee_experiences_end_date",
        ),
        sa.ForeignKeyConstraint(
            ["employee_id"], ["employees.id"], ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_employee_experiences_employee_id",
        "employee_experiences",
        ["employee_id"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_employee_experiences_employee_id",
        table_name="employee_experiences",
    )
    op.drop_table("employee_experiences")
