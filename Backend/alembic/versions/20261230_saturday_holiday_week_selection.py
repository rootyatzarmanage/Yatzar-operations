"""Allow Super Admin to choose recurring Saturday weeks per office."""

from alembic import op
import sqlalchemy as sa


revision = "20261230_saturday_weeks"
down_revision = "20261230_office_holidays"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("attendance_locations", sa.Column("saturday_holiday_weeks", sa.JSON(), nullable=True))
    op.execute(sa.text("""
        UPDATE attendance_locations
        SET saturday_holiday_weeks = CASE
            WHEN second_saturday_holiday AND fourth_saturday_holiday THEN '[2,4]'::json
            WHEN second_saturday_holiday THEN '[2]'::json
            WHEN fourth_saturday_holiday THEN '[4]'::json
            ELSE '[]'::json
        END
    """))
    op.alter_column("attendance_locations", "saturday_holiday_weeks", nullable=False, server_default=sa.text("'[]'"))
    op.drop_column("attendance_locations", "fourth_saturday_holiday")
    op.drop_column("attendance_locations", "second_saturday_holiday")


def downgrade():
    op.add_column("attendance_locations", sa.Column("second_saturday_holiday", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column("attendance_locations", sa.Column("fourth_saturday_holiday", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.execute(sa.text("""
        UPDATE attendance_locations
        SET second_saturday_holiday = saturday_holiday_weeks::jsonb @> '[2]'::jsonb,
            fourth_saturday_holiday = saturday_holiday_weeks::jsonb @> '[4]'::jsonb
    """))
    op.drop_column("attendance_locations", "saturday_holiday_weeks")
