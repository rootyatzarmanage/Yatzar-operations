"""Configure attendance punch windows and capture each open checkout deadline."""

from alembic import op
import sqlalchemy as sa


revision = "20261230_attendance_windows"
down_revision = "20261229_medical_leave_policy"
branch_labels = None
depends_on = None

SHIFT_DEFAULTS = {
    "end_minutes": (1080, 1020),
    "morning_end_minutes": (810, 780),
    "afternoon_start_minutes": (810, 780),
    "afternoon_end_minutes": (1080, 1020),
    "half_day_minutes": (270, 240),
    "full_day_minutes": (540, 480),
}


def upgrade():
    for field, (_, new) in SHIFT_DEFAULTS.items():
        op.alter_column("office_shift_policies", field, server_default=str(new))
    op.add_column("office_shift_policies", sa.Column("punch_windows", sa.JSON(), nullable=True))
    op.add_column("attendance_records", sa.Column("punch_slot", sa.String(10), nullable=True))
    for field in ("checkout_opens_at", "checkout_closes_at", "auto_checkout_at"):
        op.add_column("attendance_records", sa.Column(field, sa.DateTime(timezone=True), nullable=True))
    op.create_index(
        "ix_attendance_open_checkout_deadline", "attendance_records", ["auto_checkout_at"],
        postgresql_where=sa.text("check_out_at IS NULL AND deleted_at IS NULL"),
    )
    windows = (
        '{"morning_checkin_from":480,"morning_checkin_until":600,'
        '"afternoon_checkin_from":780,"afternoon_checkin_until":840,'
        '"morning_checkout_until":840,"afternoon_checkout_until":1080,"full_checkout_until":1320,"auto_checkout":1439}'
    )
    op.get_bind().execute(sa.text("""
        UPDATE office_shift_policies AS policy
        SET start_minutes = 540, end_minutes = 1020,
            morning_start_minutes = 540, morning_end_minutes = 780,
            afternoon_start_minutes = 780, afternoon_end_minutes = 1020,
            half_day_minutes = 240, full_day_minutes = 480,
            punch_windows = CAST(:windows AS JSON)
        FROM attendance_locations AS location
        WHERE policy.location_id = location.id AND location.deleted_at IS NULL
          AND policy.deleted_at IS NULL AND location.location_type = 'office'
          AND (
            location.is_default OR (
                policy.start_minutes = 540 AND policy.end_minutes = 1080
                AND policy.morning_start_minutes = 540 AND policy.morning_end_minutes = 810
                AND policy.afternoon_start_minutes = 810 AND policy.afternoon_end_minutes = 1080
            )
          )
    """), {"windows": windows})
    from yo.core.config import settings

    op.get_bind().execute(sa.text("""
        UPDATE attendance_records AS record
        SET punch_slot = CASE
                WHEN record.morning_status = 'leave' AND NOT record.morning_pending THEN 'afternoon'
                WHEN record.afternoon_status = 'leave' AND NOT record.afternoon_pending THEN 'morning'
                ELSE 'full'
            END,
            checkout_opens_at = CASE
                WHEN record.morning_status = 'leave' AND NOT record.morning_pending
                    THEN GREATEST(record.check_in_at, (record.attendance_date + TIME '13:00') AT TIME ZONE :zone)
                         + INTERVAL '4 hours'
                WHEN record.afternoon_status = 'leave' AND NOT record.afternoon_pending
                    THEN GREATEST(record.check_in_at + INTERVAL '1 minute',
                                  (record.attendance_date + TIME '13:00') AT TIME ZONE :zone)
                ELSE GREATEST(record.check_in_at, (record.attendance_date + TIME '09:00') AT TIME ZONE :zone)
                     + INTERVAL '8 hours'
            END,
            checkout_closes_at = (record.attendance_date + CASE
                WHEN record.morning_status = 'leave' AND NOT record.morning_pending THEN TIME '18:00'
                WHEN record.afternoon_status = 'leave' AND NOT record.afternoon_pending THEN TIME '14:00'
                ELSE TIME '22:00'
            END) AT TIME ZONE :zone,
            auto_checkout_at = (record.attendance_date + TIME '23:59') AT TIME ZONE :zone
        FROM office_shift_policies AS policy
        WHERE policy.location_id = record.location_id AND policy.deleted_at IS NULL
          AND policy.punch_windows IS NOT NULL AND record.deleted_at IS NULL
          AND record.check_in_at IS NOT NULL AND record.check_out_at IS NULL
          AND record.attendance_date = (CURRENT_TIMESTAMP AT TIME ZONE :zone)::date
          AND (record.check_in_at AT TIME ZONE :zone)::time <= TIME '14:00:59.999999'
    """), {"zone": settings.MAIL_TIMEZONE})


def downgrade():
    for field, (old, _) in SHIFT_DEFAULTS.items():
        op.alter_column("office_shift_policies", field, server_default=str(old))
    op.drop_index("ix_attendance_open_checkout_deadline", table_name="attendance_records")
    for field in ("auto_checkout_at", "checkout_closes_at", "checkout_opens_at", "punch_slot"):
        op.drop_column("attendance_records", field)
    op.drop_column("office_shift_policies", "punch_windows")
