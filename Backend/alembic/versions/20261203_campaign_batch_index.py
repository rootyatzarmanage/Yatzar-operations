"""Track sent campaign summaries and index pending recipients."""

import sqlalchemy as sa
from alembic import op


revision = "20261203_campaign_batch_index"
down_revision = "20261203_session_version"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("email_marketing", sa.Column("summary_sent_at", sa.DateTime(timezone=True), nullable=True))
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_email_marketing_recipients_pending "
        "ON email_marketing_recipients (email_marketing_id, sent, is_enabled) "
        "WHERE sent = false AND is_enabled = true"
    )


def downgrade():
    op.execute("DROP INDEX IF EXISTS ix_email_marketing_recipients_pending")
    op.drop_column("email_marketing", "summary_sent_at")
