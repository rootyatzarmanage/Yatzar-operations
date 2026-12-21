"""merge

Revision ID: b738ac2ad30b
Revises: 20261219_salary_templates, 7b87f59e413d
Create Date: 2026-12-19 14:54:54.820731

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b738ac2ad30b'
down_revision: Union[str, None] = ('20261219_salary_templates', '7b87f59e413d')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
