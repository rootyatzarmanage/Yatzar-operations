"""Repair schema objects missing from databases stamped at the current head.

Some deployed databases have an Alembic revision marker at head while omitting
objects from the contact tags and activity notification migrations. This
revision reconciles those specific objects without dropping existing data.
"""

from alembic import op
import sqlalchemy as sa


revision = "20261210_repair_schema"
down_revision = "20261210_audit_values"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    contact_columns = {column["name"] for column in inspector.get_columns("contacts")}

    missing_contact_columns = (
        ("website", sa.String(length=500)),
        ("industry", sa.String(length=100)),
        ("employee_count", sa.Integer()),
        ("annual_revenue", sa.String(length=40)),
        ("skype_id", sa.String(length=100)),
        ("twitter", sa.String(length=100)),
        ("lead_status", sa.String(length=32)),
    )
    for name, column_type in missing_contact_columns:
        if name not in contact_columns:
            op.add_column("contacts", sa.Column(name, column_type, nullable=True))

    if not inspector.has_table("contact_tags"):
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
    elif not any(index["name"] == "ix_contact_tags_tag_id" for index in inspector.get_indexes("contact_tags")):
        op.create_index("ix_contact_tags_tag_id", "contact_tags", ["tag_id"])

    if "tag_id" in contact_columns:
        op.execute(sa.text("""
            INSERT INTO contact_tags (contact_id, tag_id, created_at)
            SELECT id, tag_id, CURRENT_TIMESTAMP
            FROM contacts
            WHERE tag_id IS NOT NULL
            ON CONFLICT (contact_id, tag_id) DO NOTHING
        """))

    if not inspector.has_table("activity_notification_recipients"):
        op.create_table(
            "activity_notification_recipients",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("activity_type", sa.String(length=16), nullable=False),
            sa.Column("recipient_type", sa.String(length=2), nullable=False),
            sa.Column("email", sa.String(length=320), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("created_by", sa.Uuid(), nullable=True),
            sa.Column("updated_by", sa.Uuid(), nullable=True),
            sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("deleted_by", sa.Uuid(), nullable=True),
            sa.CheckConstraint(
                "activity_type IN ('calls', 'meetings', 'tasks')",
                name="ck_activity_notification_recipient_category",
            ),
            sa.CheckConstraint(
                "recipient_type IN ('to', 'cc')",
                name="ck_activity_notification_recipient_type",
            ),
            sa.PrimaryKeyConstraint("id", name="pk_activity_notification_recipients"),
        )
        op.create_index(
            "uq_activity_notification_recipient_active",
            "activity_notification_recipients",
            ["activity_type", "recipient_type", "email"],
            unique=True,
            postgresql_where=sa.text("deleted_at IS NULL"),
        )


def downgrade():
    # This migration repairs drift and may encounter objects created outside
    # Alembic; dropping them during downgrade could destroy application data.
    pass
