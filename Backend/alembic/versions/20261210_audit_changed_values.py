"""Store old and new field values with audit events."""

from alembic import op
import sqlalchemy as sa


revision = "20261210_audit_values"
down_revision = "20261210_audit_logs"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "audit_logs",
        sa.Column(
            "changed_values",
            sa.JSON(),
            nullable=False,
            server_default=sa.text("'{}'"),
        ),
    )
    op.alter_column("audit_logs", "changed_values", server_default=None)


def downgrade():
    op.drop_column("audit_logs", "changed_values")
