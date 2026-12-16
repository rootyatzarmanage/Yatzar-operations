"""Add editable morning and afternoon slot columns to office_shift_policies."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261216_shift_slots"
down_revision: Union[str, Sequence[str], None] = "20261216_attendance_shifts"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "office_shift_policies",
        sa.Column("morning_start_minutes", sa.Integer(), server_default="540", nullable=False),
    )
    op.add_column(
        "office_shift_policies",
        sa.Column("morning_end_minutes", sa.Integer(), server_default="810", nullable=False),
    )
    op.add_column(
        "office_shift_policies",
        sa.Column("afternoon_start_minutes", sa.Integer(), server_default="810", nullable=False),
    )
    op.add_column(
        "office_shift_policies",
        sa.Column("afternoon_end_minutes", sa.Integer(), server_default="1080", nullable=False),
    )

    op.execute(
        """
        UPDATE office_shift_policies
        SET
            morning_start_minutes = start_minutes,
            morning_end_minutes = (
                start_minutes + (
                    CASE WHEN end_minutes > start_minutes
                         THEN end_minutes - start_minutes
                         ELSE 1440 - start_minutes + end_minutes
                    END
                ) / 2
            ) % 1440,
            afternoon_start_minutes = (
                start_minutes + (
                    CASE WHEN end_minutes > start_minutes
                         THEN end_minutes - start_minutes
                         ELSE 1440 - start_minutes + end_minutes
                    END
                ) / 2
            ) % 1440,
            afternoon_end_minutes = end_minutes,
            full_day_minutes = CASE WHEN end_minutes > start_minutes
                                    THEN end_minutes - start_minutes
                                    ELSE 1440 - start_minutes + end_minutes
                               END,
            half_day_minutes = (
                CASE WHEN end_minutes > start_minutes
                     THEN end_minutes - start_minutes
                     ELSE 1440 - start_minutes + end_minutes
                END
            ) / 2
        """
    )


def downgrade() -> None:
    op.drop_column("office_shift_policies", "afternoon_end_minutes")
    op.drop_column("office_shift_policies", "afternoon_start_minutes")
    op.drop_column("office_shift_policies", "morning_end_minutes")
    op.drop_column("office_shift_policies", "morning_start_minutes")
