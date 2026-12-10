"""Add separate recipient lists for Calls, Meetings, and Tasks."""

from alembic import op
import sqlalchemy as sa


revision = "20261209_activity_recipients"
down_revision = "20261209_visibility_groups"
branch_labels = None
depends_on = None


def upgrade():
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
        sa.CheckConstraint("activity_type IN ('calls', 'meetings', 'tasks')", name="ck_activity_notification_recipient_category"),
        sa.CheckConstraint("recipient_type IN ('to', 'cc')", name="ck_activity_notification_recipient_type"),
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
    op.drop_index("uq_activity_notification_recipient_active", table_name="activity_notification_recipients")
    op.drop_table("activity_notification_recipients")
