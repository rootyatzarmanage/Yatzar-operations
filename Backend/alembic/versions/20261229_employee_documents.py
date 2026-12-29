"""Add employee identity, education, and experience documents."""

import sqlalchemy as sa
from alembic import op

revision = "20261229_employee_documents"
down_revision = "20261229_sick_leave_doc_rule"
branch_labels = None
depends_on = None

DOCUMENT_COLUMNS = (
    "aadhar_card_file",
    "pan_card_file",
    "highest_qualification_file",
    "other_document_file",
    "experience_file",
)


def upgrade():
    for name in DOCUMENT_COLUMNS:
        op.add_column("employees", sa.Column(name, sa.String(500), nullable=True))
    op.add_column("employees", sa.Column("has_experience", sa.Boolean(), nullable=True))
    op.execute("UPDATE employees SET has_experience = TRUE WHERE TRIM(experience) <> ''")


def downgrade():
    op.drop_column("employees", "has_experience")
    for name in reversed(DOCUMENT_COLUMNS):
        op.drop_column("employees", name)
