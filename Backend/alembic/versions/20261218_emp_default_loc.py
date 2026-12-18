"""Add default_attendance_location_id column to employees."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261218_emp_default_loc"
down_revision: Union[str, Sequence[str], None] = "20261218_default_office"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "employees",
        sa.Column(
            "default_attendance_location_id",
            sa.Uuid(as_uuid=True),
            nullable=True,
        ),
    )
    op.create_foreign_key(
        "fk_employees_default_attendance_location",
        "employees",
        "attendance_locations",
        ["default_attendance_location_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint(
        "fk_employees_default_attendance_location",
        "employees",
        type_="foreignkey",
    )
    op.drop_column("employees", "default_attendance_location_id")
