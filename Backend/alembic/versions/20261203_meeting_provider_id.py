"""Store the Microsoft Graph online meeting ID for updates."""

from alembic import op
import sqlalchemy as sa


revision = "20261203_meeting_provider_id"
down_revision = "20261203_trigram_search"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("meetings", sa.Column("meeting_provider_id", sa.String(length=255), nullable=True))
    op.add_column("meetings", sa.Column("meeting_provider_user_id", sa.String(length=255), nullable=True))


def downgrade():
    op.drop_column("meetings", "meeting_provider_id")
    op.drop_column("meetings", "meeting_provider_user_id")
