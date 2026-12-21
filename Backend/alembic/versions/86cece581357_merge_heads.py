"""merge heads

Revision ID: 86cece581357
Revises: 20261218_payroll, df2795edf707
Create Date: 2026-12-18 16:58:09.568327

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '86cece581357'
down_revision: Union[str, None] = ('20261218_payroll', 'df2795edf707')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
