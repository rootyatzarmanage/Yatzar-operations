"""merge heads

Revision ID: 67af14004abe
Revises: 20261203_trigram_search
Create Date: 2026-12-04 11:10:53.845777

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '67af14004abe'
down_revision: Union[str, None] = '20261203_trigram_search'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
