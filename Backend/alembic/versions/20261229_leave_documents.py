"""Store notes and supporting documents for attendance leave requests."""

import sqlalchemy as sa
from alembic import op

revision = "20261229_leave_documents"
down_revision = "20261229_payslip_employee_fields"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("attendance_requests", sa.Column("document_note", sa.Text(), nullable=True))
    op.create_table(
        "attendance_leave_attachments",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "request_id",
            sa.Uuid(),
            sa.ForeignKey("attendance_requests.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("content_type", sa.String(50), nullable=False),
        sa.Column("content", sa.LargeBinary(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
    )
    op.create_index("ix_attendance_leave_attachments_request_id", "attendance_leave_attachments", ["request_id"])


def downgrade():
    op.drop_table("attendance_leave_attachments")
    op.drop_column("attendance_requests", "document_note")
