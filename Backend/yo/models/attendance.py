import uuid
from datetime import date, datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    LargeBinary,
    String,
    Text,
    Uuid,
    text,
)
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
        Index(
            "uq_attendance_locations_single_default",
            "is_default",
            unique=True,
            postgresql_where=text("is_default IS TRUE AND deleted_at IS NULL"),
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
    is_default: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false",
    )
    saturday_holiday_weeks: Mapped[list[int]] = mapped_column(JSON, nullable=False, default=list, server_default="[]")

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
        Integer, nullable=False, default=1020, server_default="1020",
    )
    morning_start_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, default=540, server_default="540",
    )
    morning_end_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, default=780, server_default="780",
    )
    afternoon_start_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, default=780, server_default="780",
    )
    afternoon_end_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, default=1020, server_default="1020",
    )
    half_day_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, default=240, server_default="240",
    )
    full_day_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, default=480, server_default="480",
    )
    late_grace_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, default=15, server_default="15",
    )
    auto_absent_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, default=1110, server_default="1110",
    )

    punch_windows: Mapped[dict[str, int] | None] = mapped_column(JSON, nullable=True)

    location: Mapped["AttendanceLocation"] = relationship(back_populates="shift_policy")


class YearlyLeavePolicy(Base, TimestampMixin, SoftDeleteMixin):
    __tablename__ = "yearly_leave_policies"
    __table_args__ = (
        CheckConstraint("paternity_leave_days BETWEEN 0 AND 366", name="ck_yearly_leave_policies_paternity_leave_days"),
        CheckConstraint("maternity_leave_days BETWEEN 0 AND 366", name="ck_yearly_leave_policies_maternity_leave_days"),
        CheckConstraint("sabbatical_leave_days BETWEEN 0 AND 366", name="ck_yearly_leave_policies_sabbatical_leave_days"),
        CheckConstraint("year BETWEEN 2000 AND 2100", name="ck_yearly_leave_year"),
        CheckConstraint(
            "paid_holidays >= 0 AND paid_holidays <= 366 "
            "AND on_duty_days >= 0 AND on_duty_days <= 366 "
            "AND casual_leave_days >= 0 AND casual_leave_days <= 366 "
            "AND sick_leave_days >= 0 AND sick_leave_days <= 366 "
            "AND privilege_leave_days >= 0 AND privilege_leave_days <= 366 "
            "AND carry_forward_days >= 0 AND carry_forward_days <= 366 "
            "AND planned_leave_notice_days >= 0 AND planned_leave_notice_days <= 366",
            name="ck_yearly_leave_bounds",
        ),
        Index(
            "uq_yearly_leave_active_year",
            "year",
            unique=True,
            postgresql_where=text("deleted_at IS NULL"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    year: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    paid_holidays: Mapped[float] = mapped_column(Float, nullable=False, default=12.0, server_default="12")
    on_duty_days: Mapped[float] = mapped_column(Float, nullable=False, default=20.0, server_default="20")
    casual_leave_days: Mapped[float] = mapped_column(Float, nullable=False, default=12.0, server_default="12")
    sick_leave_days: Mapped[float] = mapped_column(Float, nullable=False, default=12.0, server_default="12")
    privilege_leave_days: Mapped[float] = mapped_column(Float, nullable=False, default=15.0, server_default="15")
    paternity_leave_days: Mapped[float] = mapped_column(Float, nullable=False, default=0.0, server_default="0")
    maternity_leave_days: Mapped[float] = mapped_column(Float, nullable=False, default=0.0, server_default="0")
    sabbatical_leave_days: Mapped[float] = mapped_column(Float, nullable=False, default=0.0, server_default="0")
    carry_forward_days: Mapped[float] = mapped_column(Float, nullable=False, default=5.0, server_default="5")
    planned_leave_notice_days: Mapped[float] = mapped_column(Float, nullable=False, default=3.0, server_default="3")


class MonthlyLeavePolicy(Base, TimestampMixin, SoftDeleteMixin):
    __tablename__ = "monthly_leave_policies"
    __table_args__ = (
        CheckConstraint("max_paternity_leave_days BETWEEN 0 AND 31", name="ck_monthly_leave_policies_max_paternity_leave_days"),
        CheckConstraint("max_maternity_leave_days BETWEEN 0 AND 31", name="ck_monthly_leave_policies_max_maternity_leave_days"),
        CheckConstraint("max_sabbatical_leave_days BETWEEN 0 AND 31", name="ck_monthly_leave_policies_max_sabbatical_leave_days"),
        CheckConstraint("year BETWEEN 2000 AND 2100", name="ck_monthly_leave_year"),
        CheckConstraint("month BETWEEN 1 AND 12", name="ck_monthly_leave_month"),
        CheckConstraint(
            "max_on_duty_days >= 0 AND max_on_duty_days <= 31 "
            "AND max_casual_leave_days >= 0 AND max_casual_leave_days <= 31 "
            "AND max_sick_leave_days >= 0 AND max_sick_leave_days <= 31 "
            "AND max_privilege_leave_days >= 0 AND max_privilege_leave_days <= 31",
            name="ck_monthly_leave_bounds",
        ),
        Index(
            "uq_monthly_leave_active_period",
            "year",
            "month",
            unique=True,
            postgresql_where=text("deleted_at IS NULL"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    year: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    month: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    max_on_duty_days: Mapped[float] = mapped_column(Float, nullable=False, default=4.0, server_default="4")
    max_casual_leave_days: Mapped[float] = mapped_column(Float, nullable=False, default=1.0, server_default="1")
    max_sick_leave_days: Mapped[float] = mapped_column(Float, nullable=False, default=1.0, server_default="1")
    max_privilege_leave_days: Mapped[float] = mapped_column(Float, nullable=False, default=3.0, server_default="3")
    max_paternity_leave_days: Mapped[float] = mapped_column(Float, nullable=False, default=31.0, server_default="31")
    max_maternity_leave_days: Mapped[float] = mapped_column(Float, nullable=False, default=31.0, server_default="31")
    max_sabbatical_leave_days: Mapped[float] = mapped_column(Float, nullable=False, default=31.0, server_default="31")


class AttendanceHoliday(Base, TimestampMixin, SoftDeleteMixin):
    __tablename__ = "attendance_holidays"
    __table_args__ = (
        Index(
            "uq_attendance_holidays_active_location_date",
            text("COALESCE(location_id, '00000000-0000-0000-0000-000000000000'::uuid)"),
            "holiday_date",
            unique=True,
            postgresql_where=text("deleted_at IS NULL"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    location_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("attendance_locations.id", ondelete="CASCADE"), nullable=True,
    )
    holiday_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)


class AttendanceRecord(Base, TimestampMixin, SoftDeleteMixin):
    __tablename__ = "attendance_records"
    __table_args__ = (
        CheckConstraint(
            "morning_status IN ('none', 'present', 'duty', 'leave', 'absent')",
            name="ck_attendance_records_morning_status",
        ),
        CheckConstraint(
            "afternoon_status IN ('none', 'present', 'duty', 'leave', 'absent')",
            name="ck_attendance_records_afternoon_status",
        ),
        CheckConstraint(
            "worked_minutes >= 0",
            name="ck_attendance_records_worked_minutes",
        ),
        Index(
            "ix_attendance_open_checkout_deadline", "auto_checkout_at",
            postgresql_where=text("check_out_at IS NULL AND deleted_at IS NULL"),
        ),
        Index(
            "uq_attendance_records_active_emp_date",
            "employee_id",
            "attendance_date",
            unique=True,
            postgresql_where=text("deleted_at IS NULL"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    employee_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("employees.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    attendance_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    location_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("attendance_locations.id", ondelete="SET NULL"),
        nullable=True,
    )
    location_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    check_in_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    check_out_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    punch_slot: Mapped[str | None] = mapped_column(String(10), nullable=True)
    checkout_opens_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    checkout_closes_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    auto_checkout_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    check_in_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    check_out_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    check_in_latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    check_in_longitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    check_in_ip: Mapped[str | None] = mapped_column(String(64), nullable=True)
    check_in_distance_meters: Mapped[float | None] = mapped_column(Float, nullable=True)
    is_flagged: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    flag_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    morning_status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="none", server_default="none",
    )
    morning_label: Mapped[str | None] = mapped_column(String(150), nullable=True)
    morning_pending: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    afternoon_status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="none", server_default="none",
    )
    afternoon_label: Mapped[str | None] = mapped_column(String(150), nullable=True)
    afternoon_pending: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    worked_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    reg_pending: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")

    employee: Mapped["Employee"] = relationship()


class AttendanceRequest(Base, TimestampMixin, SoftDeleteMixin):
    __tablename__ = "attendance_requests"
    __table_args__ = (
        CheckConstraint(
            "request_type IN ('duty', 'leave', 'reg', 'flag')",
            name="ck_attendance_requests_type",
        ),
        CheckConstraint(
            "slot IN ('full', 'morning', 'afternoon')",
            name="ck_attendance_requests_slot",
        ),
        CheckConstraint(
            "status IN ('pending', 'approved', 'rejected')",
            name="ck_attendance_requests_status",
        ),
        CheckConstraint(
            "leave_key IS NULL OR leave_key IN ('duty', 'casual', 'sick', 'priv', 'lwp', 'paternity', 'maternity', 'sabbatical')",
            name="ck_attendance_requests_leave_key",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    employee_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("employees.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    request_type: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    request_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    slot: Mapped[str] = mapped_column(String(20), nullable=False, default="full", server_default="full")
    leave_key: Mapped[str | None] = mapped_column(String(20), nullable=True, index=True)
    location_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("attendance_locations.id", ondelete="SET NULL"),
        nullable=True,
    )
    detail_label: Mapped[str] = mapped_column(String(150), nullable=False)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    detail_summary: Mapped[str] = mapped_column(Text, nullable=False)
    requested_in_minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    requested_out_minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    attendance_record_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("attendance_records.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="pending", server_default="pending", index=True,
    )
    reviewed_by: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    review_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    document_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    sick_document_required: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default=text("false"))

    employee: Mapped["Employee"] = relationship()


class AttendanceLeaveAttachment(Base):
    __tablename__ = "attendance_leave_attachments"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    request_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("attendance_requests.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    content_type: Mapped[str] = mapped_column(String(50), nullable=False)
    content: Mapped[bytes] = mapped_column(LargeBinary, nullable=False, deferred=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
