"""Add per-user Microsoft Teams OAuth connections."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "20261203_user_meeting_providers"
down_revision = "20261203_meeting_provider_id"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "user_meeting_providers",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("provider", sa.String(length=50), nullable=False),
        sa.Column("access_token", sa.Text(), nullable=True),
        sa.Column("refresh_token", sa.Text(), nullable=True),
        sa.Column("token_expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("provider_user_id", sa.String(length=255), nullable=True),
        sa.Column("provider_email", sa.String(length=320), nullable=True),
        sa.Column("oauth_state", sa.String(length=128), nullable=True),
        sa.Column("state_expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("user_id", "provider", name="uq_user_meeting_provider"),
        sa.UniqueConstraint("oauth_state", name="uq_user_meeting_providers_oauth_state"),
    )
    op.create_index("ix_user_meeting_providers_user_id", "user_meeting_providers", ["user_id"], if_not_exists=True)


def downgrade():
    op.drop_index("ix_user_meeting_providers_user_id", table_name="user_meeting_providers")
    op.drop_table("user_meeting_providers")
