"""Extend default afternoon and full-day manual check-out to 23:59."""

import sqlalchemy as sa
from alembic import op

revision = "20261230_attendance_late_out"
down_revision = "20261230_attendance_windows"
branch_labels = None
depends_on = None


def _move_close(slot: str, field: str, old: int, new: int) -> None:
    connection = op.get_bind()
    params = {"slot": slot, "field": field, "old": old, "new": new}
    # Update already checked-in employees whose saved deadline used the old default.
    connection.execute(sa.text("""
        UPDATE attendance_records AS record
        SET checkout_closes_at = record.auto_checkout_at - make_interval(mins => 1439 - :new)
        FROM office_shift_policies AS policy
        WHERE policy.location_id = record.location_id AND policy.deleted_at IS NULL
          AND CAST(policy.punch_windows ->> CAST(:field AS text) AS integer) = :old
          AND CAST(policy.punch_windows ->> 'auto_checkout' AS integer) = 1439
          AND record.punch_slot = :slot AND record.check_in_at IS NOT NULL
          AND record.check_out_at IS NULL AND record.deleted_at IS NULL
          AND record.checkout_closes_at = record.auto_checkout_at - make_interval(mins => 1439 - :old)
    """), params)
    connection.execute(sa.text("""
        UPDATE office_shift_policies
        SET punch_windows = CAST(jsonb_set(
            CAST(punch_windows AS jsonb), ARRAY[CAST(:field AS text)], to_jsonb(CAST(:new AS integer))
        ) AS json)
        WHERE deleted_at IS NULL AND CAST(punch_windows ->> CAST(:field AS text) AS integer) = :old
          AND CAST(punch_windows ->> 'auto_checkout' AS integer) = 1439
    """), params)


def upgrade():
    _move_close("afternoon", "afternoon_checkout_until", 1080, 1439)
    _move_close("full", "full_checkout_until", 1320, 1439)


def downgrade():
    _move_close("afternoon", "afternoon_checkout_until", 1439, 1080)
    _move_close("full", "full_checkout_until", 1439, 1320)
