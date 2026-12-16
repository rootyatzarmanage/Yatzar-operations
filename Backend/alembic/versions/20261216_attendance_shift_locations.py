"""Create attendance_locations and office_shift_policies tables with initial office and site defaults."""

from datetime import datetime, timezone
from typing import Sequence, Union
import uuid

from alembic import op
import sqlalchemy as sa


revision: str = "20261216_attendance_shifts"
down_revision: Union[str, Sequence[str], None] = "20261215_employee_experiences"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "attendance_locations",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("location_type", sa.String(length=20), nullable=False),
        sa.Column("address", sa.Text(), nullable=True),
        sa.Column("radius_meters", sa.Integer(), server_default="100", nullable=False),
        sa.Column("latitude", sa.Float(), nullable=True),
        sa.Column("longitude", sa.Float(), nullable=True),
        sa.Column("allowed_ips", sa.JSON(), nullable=False),
        sa.Column("verification_mode", sa.String(length=20), server_default="both", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("updated_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("deleted_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.CheckConstraint(
            "location_type IN ('office', 'site', 'client')",
            name="ck_attendance_locations_type",
        ),
        sa.CheckConstraint(
            "verification_mode IN ('both', 'either', 'gps', 'ip')",
            name="ck_attendance_locations_verification_mode",
        ),
        sa.CheckConstraint(
            "radius_meters >= 0 AND radius_meters <= 2000",
            name="ck_attendance_locations_radius_meters",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_attendance_locations_location_type", "attendance_locations", ["location_type"])
    op.create_index(
        "uq_attendance_locations_active_name",
        "attendance_locations",
        [sa.text("lower(name)")],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
    )

    op.create_table(
        "office_shift_policies",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("location_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("start_minutes", sa.Integer(), server_default="540", nullable=False),
        sa.Column("end_minutes", sa.Integer(), server_default="1080", nullable=False),
        sa.Column("half_day_minutes", sa.Integer(), server_default="240", nullable=False),
        sa.Column("full_day_minutes", sa.Integer(), server_default="480", nullable=False),
        sa.Column("late_grace_minutes", sa.Integer(), server_default="15", nullable=False),
        sa.Column("auto_absent_minutes", sa.Integer(), server_default="1110", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("updated_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("deleted_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.CheckConstraint(
            "start_minutes >= 0 AND start_minutes < 1440",
            name="ck_office_shift_start_minutes",
        ),
        sa.CheckConstraint(
            "end_minutes >= 0 AND end_minutes < 1440 AND start_minutes <> end_minutes",
            name="ck_office_shift_end_minutes",
        ),
        sa.CheckConstraint(
            "half_day_minutes > 0 AND full_day_minutes >= half_day_minutes",
            name="ck_office_shift_day_thresholds",
        ),
        sa.CheckConstraint(
            "late_grace_minutes >= 0 AND late_grace_minutes <= 240",
            name="ck_office_shift_late_grace",
        ),
        sa.CheckConstraint(
            "auto_absent_minutes >= 0 AND auto_absent_minutes < 1440",
            name="ck_office_shift_auto_absent",
        ),
        sa.ForeignKeyConstraint(["location_id"], ["attendance_locations.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_office_shift_policies_location_id", "office_shift_policies", ["location_id"])
    op.create_index(
        "uq_office_shift_active_location",
        "office_shift_policies",
        ["location_id"],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
    )

    now = datetime.now(timezone.utc)
    coimbatore_id = uuid.uuid4()
    chennai_id = uuid.uuid4()
    site_id = uuid.uuid4()
    client_id = uuid.uuid4()

    locations_table = sa.table(
        "attendance_locations",
        sa.column("id", sa.Uuid(as_uuid=True)),
        sa.column("name", sa.String),
        sa.column("location_type", sa.String),
        sa.column("address", sa.Text),
        sa.column("radius_meters", sa.Integer),
        sa.column("latitude", sa.Float),
        sa.column("longitude", sa.Float),
        sa.column("allowed_ips", sa.JSON),
        sa.column("verification_mode", sa.String),
        sa.column("created_at", sa.DateTime(timezone=True)),
        sa.column("updated_at", sa.DateTime(timezone=True)),
    )
    shifts_table = sa.table(
        "office_shift_policies",
        sa.column("id", sa.Uuid(as_uuid=True)),
        sa.column("location_id", sa.Uuid(as_uuid=True)),
        sa.column("start_minutes", sa.Integer),
        sa.column("end_minutes", sa.Integer),
        sa.column("half_day_minutes", sa.Integer),
        sa.column("full_day_minutes", sa.Integer),
        sa.column("late_grace_minutes", sa.Integer),
        sa.column("auto_absent_minutes", sa.Integer),
        sa.column("created_at", sa.DateTime(timezone=True)),
        sa.column("updated_at", sa.DateTime(timezone=True)),
    )

    op.bulk_insert(
        locations_table,
        [
            {
                "id": coimbatore_id,
                "name": "Coimbatore office",
                "location_type": "office",
                "address": "Coimbatore, Tamil Nadu, India",
                "radius_meters": 100,
                "latitude": 11.0168,
                "longitude": 76.9558,
                "allowed_ips": ["103.21.4.0/28", "103.21.4.40"],
                "verification_mode": "both",
                "created_at": now,
                "updated_at": now,
            },
            {
                "id": chennai_id,
                "name": "Chennai office",
                "location_type": "office",
                "address": "Chennai, Tamil Nadu, India",
                "radius_meters": 120,
                "latitude": 13.0827,
                "longitude": 80.2707,
                "allowed_ips": ["103.21.5.0/28"],
                "verification_mode": "both",
                "created_at": now,
                "updated_at": now,
            },
            {
                "id": site_id,
                "name": "Saravanampatti Tower B",
                "location_type": "site",
                "address": "Saravanampatti, Coimbatore, Tamil Nadu, India",
                "radius_meters": 150,
                "latitude": 11.0768,
                "longitude": 76.9970,
                "allowed_ips": [],
                "verification_mode": "gps",
                "created_at": now,
                "updated_at": now,
            },
            {
                "id": client_id,
                "name": "Client visits",
                "location_type": "client",
                "address": None,
                "radius_meters": 0,
                "latitude": None,
                "longitude": None,
                "allowed_ips": [],
                "verification_mode": "gps",
                "created_at": now,
                "updated_at": now,
            },
        ],
    )
    op.bulk_insert(
        shifts_table,
        [
            {
                "id": uuid.uuid4(),
                "location_id": coimbatore_id,
                "start_minutes": 540,
                "end_minutes": 1080,
                "half_day_minutes": 240,
                "full_day_minutes": 480,
                "late_grace_minutes": 15,
                "auto_absent_minutes": 1110,
                "created_at": now,
                "updated_at": now,
            },
            {
                "id": uuid.uuid4(),
                "location_id": chennai_id,
                "start_minutes": 570,
                "end_minutes": 1110,
                "half_day_minutes": 240,
                "full_day_minutes": 480,
                "late_grace_minutes": 15,
                "auto_absent_minutes": 1140,
                "created_at": now,
                "updated_at": now,
            },
        ],
    )


def downgrade() -> None:
    op.drop_index("uq_office_shift_active_location", table_name="office_shift_policies")
    op.drop_index("ix_office_shift_policies_location_id", table_name="office_shift_policies")
    op.drop_table("office_shift_policies")
    op.drop_index("uq_attendance_locations_active_name", table_name="attendance_locations")
    op.drop_index("ix_attendance_locations_location_type", table_name="attendance_locations")
    op.drop_table("attendance_locations")
