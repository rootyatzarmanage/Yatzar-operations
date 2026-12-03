"""Add trigram search indexes for repository ILIKE lookups."""

from alembic import op


revision = "20261203_trigram_search"
down_revision = "20261203_auth_permission_indexes"
branch_labels = None
depends_on = None


TEXT_COLUMNS = {
    "contacts": ("first_name", "last_name", "company", "email", "phone"),
    "calls": ("subject", "call_type", "call_status", "related_to", "call_purpose", "call_agenda"),
    "campaigns": ("campaign_name", "campaign_subject", "sender_name", "sender_address", "reply_to_address", "type", "status", "description"),
    "email_marketing": ("campaign_name", "subject", "from_email", "platform", "mail_type", "status"),
    "employees": ("employee_code", "employee_name", "display_name", "email", "mobile_number", "department", "designation", "work_location", "employment_status"),
    "users": ("username", "email"),
    "event_webinars": ("campaign_name", "type", "status", "duration", "description"),
    "meetings": ("title", "location", "related_to"),
    "tasks": ("subject",),
}


def upgrade():
    op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm")
    for table, columns in TEXT_COLUMNS.items():
        for column in columns:
            name = f"ix_{table}_{column}_trgm"
            predicate = "" if table == "users" else " WHERE deleted_at IS NULL"
            op.execute(
                f"CREATE INDEX IF NOT EXISTS {name} ON {table} "
                f"USING gin ({column} gin_trgm_ops){predicate}"
            )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_calls_contact_id_text_trgm ON calls "
        "USING gin (((contact_id)::character varying) gin_trgm_ops) WHERE deleted_at IS NULL"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_meetings_participants_text_trgm ON meetings "
        "USING gin (((participants)::character varying) gin_trgm_ops) WHERE deleted_at IS NULL"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_contacts_workspace_stage_created_at "
        "ON contacts (workspace_id, stage, created_at DESC) WHERE deleted_at IS NULL"
    )


def downgrade():
    op.execute("DROP INDEX IF EXISTS ix_contacts_workspace_stage_created_at")
    op.execute("DROP INDEX IF EXISTS ix_meetings_participants_text_trgm")
    op.execute("DROP INDEX IF EXISTS ix_calls_contact_id_text_trgm")
    for table, columns in TEXT_COLUMNS.items():
        for column in columns:
            op.execute(f"DROP INDEX IF EXISTS ix_{table}_{column}_trgm")
