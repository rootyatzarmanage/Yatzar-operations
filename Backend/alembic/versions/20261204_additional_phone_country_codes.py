"""Add country-code fields for additional contact phone numbers."""
import sqlalchemy as sa
from alembic import op

revision = "20261204_additional_phone_codes"
down_revision = "20261204_contact_phone_linkedin"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("contacts", sa.Column("other_phone_country_code", sa.String(length=10), nullable=True))
    op.add_column("contacts", sa.Column("home_phone_country_code", sa.String(length=10), nullable=True))
    op.add_column("contacts", sa.Column("mobile_country_code", sa.String(length=10), nullable=True))


def downgrade():
    op.drop_column("contacts", "mobile_country_code")
    op.drop_column("contacts", "home_phone_country_code")
    op.drop_column("contacts", "other_phone_country_code")
