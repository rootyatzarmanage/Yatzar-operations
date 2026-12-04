"""merge heads

Revision ID: bccbbfacc13e
Revises: 20261203_user_meeting_providers, 67af14004abe
Create Date: 2026-12-04 11:14:16.121597

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'bccbbfacc13e'
down_revision: Union[str, None] = ('20261203_user_meeting_providers', '67af14004abe')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
