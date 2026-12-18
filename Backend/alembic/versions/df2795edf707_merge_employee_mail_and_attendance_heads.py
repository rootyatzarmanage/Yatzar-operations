"""merge employee mail and attendance heads

Revision ID: df2795edf707
Revises: 20261218_emp_default_loc, 20261218_employee_mail
Create Date: 2026-12-18 15:31:17.468881

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'df2795edf707'
down_revision: Union[str, None] = ('20261218_emp_default_loc', '20261218_employee_mail')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
