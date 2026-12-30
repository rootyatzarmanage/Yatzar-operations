"""Add office-specific attendance holidays and recurring Saturday rules."""

from alembic import op
import sqlalchemy as sa


revision = "20261230_office_holidays"
down_revision = "20261230_attendance_late_out"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "attendance_locations",
        sa.Column("second_saturday_holiday", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.add_column(
        "attendance_locations",
        sa.Column("fourth_saturday_holiday", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.add_column(
        "attendance_holidays",
        sa.Column("location_id", sa.Uuid(), nullable=True),
    )
    op.create_foreign_key(
        "fk_attendance_holidays_location_id_attendance_locations",
        "attendance_holidays", "attendance_locations", ["location_id"], ["id"], ondelete="CASCADE",
    )
    op.drop_index("uq_attendance_holidays_active_date", table_name="attendance_holidays")
    op.create_index(
        "uq_attendance_holidays_active_location_date",
        "attendance_holidays",
        [sa.text("COALESCE(location_id, '00000000-0000-0000-0000-000000000000'::uuid)"), "holiday_date"],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
    )


def downgrade():
    op.drop_index("uq_attendance_holidays_active_location_date", table_name="attendance_holidays")
    op.create_index(
        "uq_attendance_holidays_active_date", "attendance_holidays", ["holiday_date"],
        unique=True, postgresql_where=sa.text("deleted_at IS NULL"),
    )
    op.drop_constraint("fk_attendance_holidays_location_id_attendance_locations", "attendance_holidays", type_="foreignkey")
    op.drop_column("attendance_holidays", "location_id")
    op.drop_column("attendance_locations", "fourth_saturday_holiday")
    op.drop_column("attendance_locations", "second_saturday_holiday")
