"""Require proof for Sick Leave from the rollout month forward."""

import sqlalchemy as sa
from alembic import op

revision = "20261229_sick_leave_doc_rule"
down_revision = "20261229_leave_documents"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "attendance_requests",
        sa.Column("sick_document_required", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.execute(
        """
        UPDATE attendance_requests
        SET sick_document_required = true
        WHERE request_type = 'leave'
          AND leave_key = 'sick'
          AND status IN ('pending', 'approved')
          AND deleted_at IS NULL
          AND request_date >= date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date
        """
    )


def downgrade():
    op.drop_column("attendance_requests", "sick_document_required")
