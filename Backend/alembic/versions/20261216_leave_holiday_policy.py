"""Create yearly_leave_policies, monthly_leave_policies, and attendance_holidays tables."""

from datetime import date, datetime, timezone
from typing import Sequence, Union
import uuid

from alembic import op
import sqlalchemy as sa


revision: str = "20261216_leave_holiday_policy"
down_revision: Union[str, Sequence[str], None] = "20261216_shift_slots"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "yearly_leave_policies",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("year", sa.Integer(), nullable=False),
        sa.Column("paid_holidays", sa.Float(), server_default="12", nullable=False),
        sa.Column("on_duty_days", sa.Float(), server_default="20", nullable=False),
        sa.Column("casual_leave_days", sa.Float(), server_default="12", nullable=False),
        sa.Column("sick_leave_days", sa.Float(), server_default="8", nullable=False),
        sa.Column("privilege_leave_days", sa.Float(), server_default="15", nullable=False),
        sa.Column("carry_forward_days", sa.Float(), server_default="5", nullable=False),
        sa.Column("planned_leave_notice_days", sa.Float(), server_default="3", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("updated_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("deleted_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.CheckConstraint("year BETWEEN 2000 AND 2100", name="ck_yearly_leave_year"),
        sa.CheckConstraint(
            "paid_holidays >= 0 AND paid_holidays <= 366 "
            "AND on_duty_days >= 0 AND on_duty_days <= 366 "
            "AND casual_leave_days >= 0 AND casual_leave_days <= 366 "
            "AND sick_leave_days >= 0 AND sick_leave_days <= 366 "
            "AND privilege_leave_days >= 0 AND privilege_leave_days <= 366 "
            "AND carry_forward_days >= 0 AND carry_forward_days <= 366 "
            "AND planned_leave_notice_days >= 0 AND planned_leave_notice_days <= 366",
            name="ck_yearly_leave_bounds",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_yearly_leave_policies_year", "yearly_leave_policies", ["year"])
    op.create_index(
        "uq_yearly_leave_active_year",
        "yearly_leave_policies",
        ["year"],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
    )

    op.create_table(
        "monthly_leave_policies",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("year", sa.Integer(), nullable=False),
        sa.Column("month", sa.Integer(), nullable=False),
        sa.Column("max_on_duty_days", sa.Float(), server_default="4", nullable=False),
        sa.Column("max_casual_leave_days", sa.Float(), server_default="2", nullable=False),
        sa.Column("max_sick_leave_days", sa.Float(), server_default="2", nullable=False),
        sa.Column("max_privilege_leave_days", sa.Float(), server_default="3", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("updated_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("deleted_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.CheckConstraint("year BETWEEN 2000 AND 2100", name="ck_monthly_leave_year"),
        sa.CheckConstraint("month BETWEEN 1 AND 12", name="ck_monthly_leave_month"),
        sa.CheckConstraint(
            "max_on_duty_days >= 0 AND max_on_duty_days <= 31 "
            "AND max_casual_leave_days >= 0 AND max_casual_leave_days <= 31 "
            "AND max_sick_leave_days >= 0 AND max_sick_leave_days <= 31 "
            "AND max_privilege_leave_days >= 0 AND max_privilege_leave_days <= 31",
            name="ck_monthly_leave_bounds",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_monthly_leave_policies_year", "monthly_leave_policies", ["year"])
    op.create_index("ix_monthly_leave_policies_month", "monthly_leave_policies", ["month"])
    op.create_index(
        "uq_monthly_leave_active_period",
        "monthly_leave_policies",
        ["year", "month"],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
    )

    op.create_table(
        "attendance_holidays",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("holiday_date", sa.Date(), nullable=False),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("updated_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("deleted_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_attendance_holidays_holiday_date", "attendance_holidays", ["holiday_date"])
    op.create_index(
        "uq_attendance_holidays_active_date",
        "attendance_holidays",
        ["holiday_date"],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
    )

    now = datetime.now(timezone.utc)
    yearly_tbl = sa.table(
        "yearly_leave_policies",
        sa.column("id", sa.Uuid(as_uuid=True)),
        sa.column("year", sa.Integer),
        sa.column("paid_holidays", sa.Float),
        sa.column("on_duty_days", sa.Float),
        sa.column("casual_leave_days", sa.Float),
        sa.column("sick_leave_days", sa.Float),
        sa.column("privilege_leave_days", sa.Float),
        sa.column("carry_forward_days", sa.Float),
        sa.column("planned_leave_notice_days", sa.Float),
        sa.column("created_at", sa.DateTime(timezone=True)),
        sa.column("updated_at", sa.DateTime(timezone=True)),
    )
    monthly_tbl = sa.table(
        "monthly_leave_policies",
        sa.column("id", sa.Uuid(as_uuid=True)),
        sa.column("year", sa.Integer),
        sa.column("month", sa.Integer),
        sa.column("max_on_duty_days", sa.Float),
        sa.column("max_casual_leave_days", sa.Float),
        sa.column("max_sick_leave_days", sa.Float),
        sa.column("max_privilege_leave_days", sa.Float),
        sa.column("created_at", sa.DateTime(timezone=True)),
        sa.column("updated_at", sa.DateTime(timezone=True)),
    )
    holidays_tbl = sa.table(
        "attendance_holidays",
        sa.column("id", sa.Uuid(as_uuid=True)),
        sa.column("holiday_date", sa.Date),
        sa.column("name", sa.String),
        sa.column("created_at", sa.DateTime(timezone=True)),
        sa.column("updated_at", sa.DateTime(timezone=True)),
    )

    op.bulk_insert(
        yearly_tbl,
        [
            {
                "id": uuid.uuid4(),
                "year": 2026,
                "paid_holidays": 12.0,
                "on_duty_days": 20.0,
                "casual_leave_days": 12.0,
                "sick_leave_days": 8.0,
                "privilege_leave_days": 15.0,
                "carry_forward_days": 5.0,
                "planned_leave_notice_days": 3.0,
                "created_at": now,
                "updated_at": now,
            }
        ],
    )
    op.bulk_insert(
        monthly_tbl,
        [
            {
                "id": uuid.uuid4(),
                "year": 2026,
                "month": 12,
                "max_on_duty_days": 4.0,
                "max_casual_leave_days": 2.0,
                "max_sick_leave_days": 2.0,
                "max_privilege_leave_days": 3.0,
                "created_at": now,
                "updated_at": now,
            }
        ],
    )
    sample_holidays = [
        (date(2026, 1, 14), "Pongal"),
        (date(2026, 1, 15), "Thiruvalluvar Day"),
        (date(2026, 1, 26), "Republic Day"),
        (date(2026, 3, 20), "Ugadi"),
        (date(2026, 4, 14), "Tamil New Year"),
        (date(2026, 5, 1), "May Day"),
        (date(2026, 8, 15), "Independence Day"),
        (date(2026, 9, 14), "Vinayaka Chaturthi"),
        (date(2026, 10, 2), "Gandhi Jayanti"),
        (date(2026, 10, 20), "Ayudha Pooja"),
        (date(2026, 11, 8), "Deepavali"),
        (date(2026, 12, 25), "Christmas"),
    ]
    op.bulk_insert(
        holidays_tbl,
        [
            {
                "id": uuid.uuid4(),
                "holiday_date": hd,
                "name": name,
                "created_at": now,
                "updated_at": now,
            }
            for hd, name in sample_holidays
        ],
    )


def downgrade() -> None:
    op.drop_index("uq_attendance_holidays_active_date", table_name="attendance_holidays")
    op.drop_index("ix_attendance_holidays_holiday_date", table_name="attendance_holidays")
    op.drop_table("attendance_holidays")
    op.drop_index("uq_monthly_leave_active_period", table_name="monthly_leave_policies")
    op.drop_index("ix_monthly_leave_policies_month", table_name="monthly_leave_policies")
    op.drop_index("ix_monthly_leave_policies_year", table_name="monthly_leave_policies")
    op.drop_table("monthly_leave_policies")
    op.drop_index("uq_yearly_leave_active_year", table_name="yearly_leave_policies")
    op.drop_index("ix_yearly_leave_policies_year", table_name="yearly_leave_policies")
    op.drop_table("yearly_leave_policies")
