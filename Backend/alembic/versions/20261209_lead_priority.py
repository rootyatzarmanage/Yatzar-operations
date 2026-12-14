"""Add a selectable priority to leads."""

import sqlalchemy as sa
from alembic import op


revision = "20261209_lead_priority"
down_revision = "20261208_utility_announcements"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("contacts", sa.Column("lead_priority", sa.String(length=10), nullable=True))


def downgrade():
    op.drop_column("contacts", "lead_priority")
