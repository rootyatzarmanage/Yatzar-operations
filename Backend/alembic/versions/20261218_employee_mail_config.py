"""Add encrypted per-employee SMTP configuration."""

from alembic import op
import sqlalchemy as sa


revision = "20261218_employee_mail"
down_revision = "20261218_inventory_menus"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("employees", sa.Column("smtp_mailer", sa.String(20), nullable=True))
    op.add_column("employees", sa.Column("smtp_host", sa.String(255), nullable=True))
    op.add_column("employees", sa.Column("smtp_port", sa.Integer(), nullable=True))
    op.add_column("employees", sa.Column("smtp_username", sa.String(320), nullable=True))
    op.add_column("employees", sa.Column("smtp_password", sa.Text(), nullable=True))
    op.add_column("employees", sa.Column("smtp_encryption", sa.String(20), nullable=True))
    op.add_column("employees", sa.Column("smtp_from_address", sa.String(320), nullable=True))
    op.add_column("employees", sa.Column("smtp_from_name", sa.String(150), nullable=True))
    op.add_column("employees", sa.Column("smtp_status", sa.String(20), nullable=True))


def downgrade():
    op.drop_column("employees", "smtp_status")
    op.drop_column("employees", "smtp_from_name")
    op.drop_column("employees", "smtp_from_address")
    op.drop_column("employees", "smtp_encryption")
    op.drop_column("employees", "smtp_password")
    op.drop_column("employees", "smtp_username")
    op.drop_column("employees", "smtp_port")
    op.drop_column("employees", "smtp_host")
    op.drop_column("employees", "smtp_mailer")
