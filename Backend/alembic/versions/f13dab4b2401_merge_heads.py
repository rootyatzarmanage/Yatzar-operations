"""merge heads

Revision ID: f13dab4b2401
Revises: 20261211_analytics_menu, bccbbfacc13e
Create Date: 2026-12-14 11:25:09.660024

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'f13dab4b2401'
down_revision: Union[str, None] = ('20261211_analytics_menu', 'bccbbfacc13e')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
