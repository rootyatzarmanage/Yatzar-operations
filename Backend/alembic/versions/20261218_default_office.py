"""Add is_default column to attendance_locations."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261218_default_office"
down_revision: Union[str, Sequence[str], None] = "20261216_attendance_summary"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "attendance_locations",
        sa.Column("is_default", sa.Boolean(), nullable=False, server_default=sa.text("false")),
    )
    op.create_index(
        "uq_attendance_locations_single_default",
        "attendance_locations",
        ["is_default"],
        unique=True,
        postgresql_where=sa.text("is_default IS TRUE AND deleted_at IS NULL"),
    )
    # Mark Coimbatore office (or oldest active office) as the initial default office
    op.execute(
        sa.text(
            """
            UPDATE attendance_locations
            SET is_default = TRUE
            WHERE id = (
                SELECT id
                FROM attendance_locations
                WHERE location_type = 'office' AND deleted_at IS NULL
                ORDER BY
                    CASE WHEN lower(name) = 'coimbatore office' THEN 0 ELSE 1 END,
                    created_at ASC
                LIMIT 1
            )
            """
        )
    )


def downgrade() -> None:
    op.drop_index("uq_attendance_locations_single_default", table_name="attendance_locations")
    op.drop_column("attendance_locations", "is_default")
