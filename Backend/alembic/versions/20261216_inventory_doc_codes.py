"""Keep selected document templates on inventory mail drafts."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

revision = "20261216_inventory_doc_codes"
down_revision = "20261216_inventory_bcc"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("inventory_mail", sa.Column(
        "document_codes", JSONB, nullable=False,
        server_default=sa.text("'[]'::jsonb"),
    ))


def downgrade():
    op.drop_column("inventory_mail", "document_codes")
