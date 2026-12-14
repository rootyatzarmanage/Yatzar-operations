"""Persist lead latitude and longitude."""

from alembic import op
import sqlalchemy as sa


revision = "20261210_lead_coordinates"
down_revision = "20261209_tag_colors"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("contacts", sa.Column("latitude", sa.Float(), nullable=True))
    op.add_column("contacts", sa.Column("longitude", sa.Float(), nullable=True))


def downgrade():
    op.drop_column("contacts", "longitude")
    op.drop_column("contacts", "latitude")
