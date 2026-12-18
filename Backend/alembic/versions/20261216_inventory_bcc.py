"""Store blind-copy recipients for inventory messages."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

revision = "20261216_inventory_bcc"
down_revision = "20261216_inventory"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("inventory_mail", sa.Column("bcc_emails", JSONB, nullable=False, server_default=sa.text("'[]'::jsonb")))


def downgrade():
    op.drop_column("inventory_mail", "bcc_emails")
