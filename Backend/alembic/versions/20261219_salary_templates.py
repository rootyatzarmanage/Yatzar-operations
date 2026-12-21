"""Add salary_template column to payroll_profiles and seed default salary_template dropdown options."""

from datetime import datetime, timezone
import json
from typing import Sequence, Union
import uuid

from alembic import op
import sqlalchemy as sa


revision: str = "20261219_salary_templates"
down_revision: Union[str, Sequence[str], None] = "20261219_payroll_structure"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

DEFAULT_TEMPLATES = [
    (
        "Engineering",
        [
            {"name": "Basic", "amount": 30000},
            {"name": "House rent allowance (HRA)", "amount": 15000},
            {"name": "Other allowance", "amount": 10000},
        ],
    ),
    (
        "Operations",
        [
            {"name": "Basic", "amount": 14000},
            {"name": "House rent allowance (HRA)", "amount": 5000},
            {"name": "Other allowance", "amount": 3000},
        ],
    ),
    (
        "Standard",
        [
            {"name": "Basic", "amount": 15000},
            {"name": "House rent allowance (HRA)", "amount": 9000},
            {"name": "Other allowance", "amount": 6000},
        ],
    ),
]


def upgrade() -> None:
    op.add_column(
        "payroll_profiles",
        sa.Column("salary_template", sa.String(length=150), nullable=True),
    )

    conn = op.get_bind()
    existing_count = conn.execute(
        sa.text("SELECT COUNT(*) FROM dropdown_options WHERE kind = 'salary_template'")
    ).scalar()
    if not existing_count:
        now = datetime.now(timezone.utc)
        for name, items in DEFAULT_TEMPLATES:
            conn.execute(
                sa.text(
                    """
                    INSERT INTO dropdown_options (id, kind, value, description, created_at, updated_at)
                    VALUES (:id, 'salary_template', :value, :description, :created_at, :updated_at)
                    """
                ),
                {
                    "id": uuid.uuid4(),
                    "value": name,
                    "description": json.dumps(items),
                    "created_at": now,
                    "updated_at": now,
                },
            )


def downgrade() -> None:
    op.drop_column("payroll_profiles", "salary_template")
