"""Create attendance_records and attendance_requests tables."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261216_attendance_summary"
down_revision: Union[str, Sequence[str], None] = "20261216_leave_holiday_policy"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "attendance_records",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("employee_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("attendance_date", sa.Date(), nullable=False),
        sa.Column("location_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("location_name", sa.String(length=150), nullable=True),
        sa.Column("check_in_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("check_out_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("check_in_note", sa.Text(), nullable=True),
        sa.Column("check_out_note", sa.Text(), nullable=True),
        sa.Column("check_in_latitude", sa.Float(), nullable=True),
        sa.Column("check_in_longitude", sa.Float(), nullable=True),
        sa.Column("check_in_ip", sa.String(length=64), nullable=True),
        sa.Column("check_in_distance_meters", sa.Float(), nullable=True),
        sa.Column("is_flagged", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("flag_reason", sa.Text(), nullable=True),
        sa.Column("morning_status", sa.String(length=20), server_default="none", nullable=False),
        sa.Column("morning_label", sa.String(length=150), nullable=True),
        sa.Column("morning_pending", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("afternoon_status", sa.String(length=20), server_default="none", nullable=False),
        sa.Column("afternoon_label", sa.String(length=150), nullable=True),
        sa.Column("afternoon_pending", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("worked_minutes", sa.Integer(), server_default="0", nullable=False),
        sa.Column("reg_pending", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("updated_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("deleted_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.CheckConstraint(
            "morning_status IN ('none', 'present', 'duty', 'leave', 'absent')",
            name="ck_attendance_records_morning_status",
        ),
        sa.CheckConstraint(
            "afternoon_status IN ('none', 'present', 'duty', 'leave', 'absent')",
            name="ck_attendance_records_afternoon_status",
        ),
        sa.CheckConstraint("worked_minutes >= 0", name="ck_attendance_records_worked_minutes"),
        sa.ForeignKeyConstraint(["employee_id"], ["employees.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["location_id"], ["attendance_locations.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_attendance_records_employee_id", "attendance_records", ["employee_id"])
    op.create_index("ix_attendance_records_attendance_date", "attendance_records", ["attendance_date"])
    op.create_index(
        "uq_attendance_records_active_emp_date",
        "attendance_records",
        ["employee_id", "attendance_date"],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
    )

    op.create_table(
        "attendance_requests",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("employee_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("request_type", sa.String(length=20), nullable=False),
        sa.Column("request_date", sa.Date(), nullable=False),
        sa.Column("slot", sa.String(length=20), server_default="full", nullable=False),
        sa.Column("leave_key", sa.String(length=20), nullable=True),
        sa.Column("location_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("detail_label", sa.String(length=150), nullable=False),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("detail_summary", sa.Text(), nullable=False),
        sa.Column("requested_in_minutes", sa.Integer(), nullable=True),
        sa.Column("requested_out_minutes", sa.Integer(), nullable=True),
        sa.Column("attendance_record_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("status", sa.String(length=20), server_default="pending", nullable=False),
        sa.Column("reviewed_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("review_note", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("updated_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("deleted_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.CheckConstraint("request_type IN ('duty', 'leave', 'reg', 'flag')", name="ck_attendance_requests_type"),
        sa.CheckConstraint("slot IN ('full', 'morning', 'afternoon')", name="ck_attendance_requests_slot"),
        sa.CheckConstraint("status IN ('pending', 'approved', 'rejected')", name="ck_attendance_requests_status"),
        sa.CheckConstraint(
            "leave_key IS NULL OR leave_key IN ('duty', 'casual', 'sick', 'priv')",
            name="ck_attendance_requests_leave_key",
        ),
        sa.ForeignKeyConstraint(["attendance_record_id"], ["attendance_records.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["employee_id"], ["employees.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["location_id"], ["attendance_locations.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["reviewed_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_attendance_requests_employee_id", "attendance_requests", ["employee_id"])
    op.create_index("ix_attendance_requests_request_type", "attendance_requests", ["request_type"])
    op.create_index("ix_attendance_requests_request_date", "attendance_requests", ["request_date"])
    op.create_index("ix_attendance_requests_leave_key", "attendance_requests", ["leave_key"])
    op.create_index("ix_attendance_requests_attendance_record_id", "attendance_requests", ["attendance_record_id"])
    op.create_index("ix_attendance_requests_status", "attendance_requests", ["status"])


def downgrade() -> None:
    op.drop_index("ix_attendance_requests_status", table_name="attendance_requests")
    op.drop_index("ix_attendance_requests_attendance_record_id", table_name="attendance_requests")
    op.drop_index("ix_attendance_requests_leave_key", table_name="attendance_requests")
    op.drop_index("ix_attendance_requests_request_date", table_name="attendance_requests")
    op.drop_index("ix_attendance_requests_request_type", table_name="attendance_requests")
    op.drop_index("ix_attendance_requests_employee_id", table_name="attendance_requests")
    op.drop_table("attendance_requests")
    op.drop_index("uq_attendance_records_active_emp_date", table_name="attendance_records")
    op.drop_index("ix_attendance_records_attendance_date", table_name="attendance_records")
    op.drop_index("ix_attendance_records_employee_id", table_name="attendance_records")
    op.drop_table("attendance_records")
