"""Add contact phone country code and LinkedIn URL."""
import sqlalchemy as sa
from alembic import op

revision = "20261204_contact_phone_linkedin"
down_revision = "20261203_user_meeting_providers"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("contacts", sa.Column("phone_country_code", sa.String(length=10), nullable=True))
    op.add_column("contacts", sa.Column("linkedin_url", sa.String(length=500), nullable=True))


def downgrade():
    op.drop_column("contacts", "linkedin_url")
    op.drop_column("contacts", "phone_country_code")
