import uuid

from sqlalchemy import CheckConstraint, Float, ForeignKey, Index, Integer, JSON, String, Text, Uuid, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from yo.core.database.base import Base, SoftDeleteMixin, TimestampMixin


class AttendanceLocation(Base, TimestampMixin, SoftDeleteMixin):
    __tablename__ = "attendance_locations"
    __table_args__ = (
        CheckConstraint(
            "location_type IN ('office', 'site', 'client')",
            name="ck_attendance_locations_type",
        ),
        CheckConstraint(
            "verification_mode IN ('both', 'either', 'gps', 'ip')",
            name="ck_attendance_locations_verification_mode",
        ),
        CheckConstraint(
            "radius_meters >= 0 AND radius_meters <= 2000",
            name="ck_attendance_locations_radius_meters",
        ),
        Index(
            "uq_attendance_locations_active_name",
            text("lower(name)"),
            unique=True,
            postgresql_where=text("deleted_at IS NULL"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4,
    )
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    location_type: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    address: Mapped[str | None] = mapped_column(Text, nullable=True)
    radius_meters: Mapped[int] = mapped_column(
        Integer, nullable=False, default=100, server_default="100",
    )
    latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    longitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    allowed_ips: Mapped[list[str]] = mapped_column(
        JSON, nullable=False, default=list,
    )
    verification_mode: Mapped[str] = mapped_column(
        String(20), nullable=False, default="both", server_default="both",
    )

    shift_policy: Mapped["OfficeShiftPolicy | None"] = relationship(
        back_populates="location",
        uselist=False,
        cascade="all, delete-orphan",
    )


class OfficeShiftPolicy(Base, TimestampMixin, SoftDeleteMixin):
    __tablename__ = "office_shift_policies"
    __table_args__ = (
        CheckConstraint(
            "start_minutes >= 0 AND start_minutes < 1440",
            name="ck_office_shift_start_minutes",
        ),
        CheckConstraint(
            "end_minutes >= 0 AND end_minutes < 1440 AND start_minutes <> end_minutes",
            name="ck_office_shift_end_minutes",
        ),
        CheckConstraint(
            "half_day_minutes > 0 AND full_day_minutes >= half_day_minutes",
            name="ck_office_shift_day_thresholds",
        ),
        CheckConstraint(
            "late_grace_minutes >= 0 AND late_grace_minutes <= 240",
            name="ck_office_shift_late_grace",
        ),
        CheckConstraint(
            "auto_absent_minutes >= 0 AND auto_absent_minutes < 1440",
            name="ck_office_shift_auto_absent",
        ),
        Index(
            "uq_office_shift_active_location",
            "location_id",
            unique=True,
            postgresql_where=text("deleted_at IS NULL"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4,
    )
    location_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("attendance_locations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    start_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, default=540, server_default="540",
    )
    end_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, default=1080, server_default="1080",
    )
    morning_start_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, default=540, server_default="540",
    )
    morning_end_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, default=810, server_default="810",
    )
    afternoon_start_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, default=810, server_default="810",
    )
    afternoon_end_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, default=1080, server_default="1080",
    )
    half_day_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, default=270, server_default="270",
    )
    full_day_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, default=540, server_default="540",
    )
    late_grace_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, default=15, server_default="15",
    )
    auto_absent_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, default=1110, server_default="1110",
    )

    location: Mapped["AttendanceLocation"] = relationship(back_populates="shift_policy")
