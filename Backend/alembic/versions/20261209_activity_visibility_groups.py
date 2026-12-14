"""Persist multiple named member groups for activity visibility."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "20261209_visibility_groups"
down_revision = "20261209_activity_visibility"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "role_activity_visibility",
        sa.Column("member_groups", postgresql.JSONB(), server_default=sa.text("'[]'::jsonb"), nullable=False),
    )
    op.execute(sa.text("""
        UPDATE role_activity_visibility AS visibility
        SET member_groups = jsonb_build_array(jsonb_build_object(
            'name', 'Group 1',
            'user_ids', (
                SELECT COALESCE(jsonb_agg(to_jsonb(member_id)), '[]'::jsonb)
                FROM (
                    SELECT DISTINCT jsonb_array_elements_text(
                        visibility.created_by_user_ids || visibility.assigned_to_user_ids
                    ) AS member_id
                ) AS selected_members
            )
        ))
        WHERE visibility.visibility = 'other'
          AND (jsonb_array_length(visibility.created_by_user_ids) > 0
               OR jsonb_array_length(visibility.assigned_to_user_ids) > 0)
    """))


def downgrade():
    op.drop_column("role_activity_visibility", "member_groups")
