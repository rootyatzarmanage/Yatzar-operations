"""Persist multiple contact tags and all lead form fields."""

from alembic import op
import sqlalchemy as sa


revision = "20261209_contact_tags"
down_revision = "20261209_activity_recipients"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "contact_tags",
        sa.Column("contact_id", sa.Uuid(), nullable=False),
        sa.Column("tag_id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["contact_id"], ["contacts.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["tag_id"], ["tags.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("contact_id", "tag_id", name="pk_contact_tags"),
    )
    op.create_index("ix_contact_tags_tag_id", "contact_tags", ["tag_id"])
    op.execute(sa.text("""
        INSERT INTO contact_tags (contact_id, tag_id, created_at)
        SELECT id, tag_id, CURRENT_TIMESTAMP
        FROM contacts
        WHERE tag_id IS NOT NULL
        ON CONFLICT (contact_id, tag_id) DO NOTHING
    """))
    op.add_column("contacts", sa.Column("website", sa.String(length=500), nullable=True))
    op.add_column("contacts", sa.Column("industry", sa.String(length=100), nullable=True))
    op.add_column("contacts", sa.Column("employee_count", sa.Integer(), nullable=True))
    op.add_column("contacts", sa.Column("annual_revenue", sa.String(length=40), nullable=True))
    op.add_column("contacts", sa.Column("skype_id", sa.String(length=100), nullable=True))
    op.add_column("contacts", sa.Column("twitter", sa.String(length=100), nullable=True))
    op.add_column("contacts", sa.Column("lead_status", sa.String(length=32), nullable=True))


def downgrade():
    op.drop_column("contacts", "lead_status")
    op.drop_column("contacts", "twitter")
    op.drop_column("contacts", "skype_id")
    op.drop_column("contacts", "annual_revenue")
    op.drop_column("contacts", "employee_count")
    op.drop_column("contacts", "industry")
    op.drop_column("contacts", "website")
    op.drop_index("ix_contact_tags_tag_id", table_name="contact_tags")
    op.drop_table("contact_tags")
