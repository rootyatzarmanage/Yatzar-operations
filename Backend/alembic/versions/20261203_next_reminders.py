"""Index next reminder moments for bounded worker scans."""

import sqlalchemy as sa
from alembic import op


revision = "20261203_next_reminders"
down_revision = "20261203_campaign_batch_index"
branch_labels = None
depends_on = None


TABLES = ("tasks", "meetings", "calls", "calendar_events")


def upgrade():
    for table in TABLES:
        op.add_column(table, sa.Column("next_reminder_at", sa.DateTime(timezone=True), nullable=True))
        op.execute(
            f"CREATE INDEX IF NOT EXISTS ix_{table}_next_reminder_due "
            f"ON {table} (next_reminder_at) WHERE next_reminder_at IS NOT NULL AND deleted_at IS NULL"
        )
    op.execute("CREATE INDEX IF NOT EXISTS ix_tasks_due_date ON tasks (due_date)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_meetings_starts_at ON meetings (starts_at)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_calls_call_start_time ON calls (call_start_time)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_email_marketing_status_scheduled_at ON email_marketing (status, scheduled_at)")
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_calendar_guests_pending_event "
        "ON calendar_event_guests (event_id, notified_sequence) "
        "WHERE is_removed = false AND is_organizer = false"
    )
    op.execute("""
        UPDATE tasks SET next_reminder_at = LEAST(
            CASE WHEN reminder_enabled AND reminder_at IS NOT NULL THEN reminder_at END,
            CASE WHEN due_date IS NOT NULL THEN due_date::timestamp AT TIME ZONE 'Asia/Kolkata' END
        ) WHERE deleted_at IS NULL AND lower(status) NOT IN ('completed', 'cancelled', 'canceled')
    """)
    op.execute("""
        UPDATE meetings SET next_reminder_at = starts_at - interval '15 minutes'
        WHERE deleted_at IS NULL AND starts_at IS NOT NULL
    """)
    op.execute("""
        UPDATE calls SET next_reminder_at = LEAST(
            CASE WHEN call_status = 'Scheduled' THEN call_start_time - interval '15 minutes' END,
            CASE WHEN follow_up_at IS NOT NULL THEN follow_up_at - interval '15 minutes' END
        ) WHERE deleted_at IS NULL
    """)
    op.execute("""
        UPDATE calendar_events SET next_reminder_at = LEAST(
            CASE WHEN lower(reminder) IN ('at time of meeting', 'at time of call', 'at start time') THEN starts_at
                 WHEN lower(reminder) ~ '^[0-9]+ (minute|hour|day)s? before$'
                 THEN starts_at - (substring(lower(reminder) from '^([0-9]+ (minute|hour|day))')::interval) END,
            CASE WHEN lower(guests_reminder) IN ('at time of meeting', 'at time of call', 'at start time') THEN starts_at
                 WHEN lower(guests_reminder) ~ '^[0-9]+ (minute|hour|day)s? before$'
                 THEN starts_at - (substring(lower(guests_reminder) from '^([0-9]+ (minute|hour|day))')::interval) END
        ) WHERE deleted_at IS NULL
    """)


def downgrade():
    for name in (
        "ix_calendar_guests_pending_event", "ix_email_marketing_status_scheduled_at",
        "ix_calls_call_start_time", "ix_meetings_starts_at", "ix_tasks_due_date",
    ):
        op.execute(f"DROP INDEX IF EXISTS {name}")
    for table in reversed(TABLES):
        op.execute(f"DROP INDEX IF EXISTS ix_{table}_next_reminder_due")
        op.drop_column(table, "next_reminder_at")
