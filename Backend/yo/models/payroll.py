import uuid
from datetime import date, datetime

from sqlalchemy import Boolean, Date, DateTime, Float, ForeignKey, Integer, JSON, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from yo.core.database.base import Base, SoftDeleteMixin, TimestampMixin


class PayrollProfile(Base, TimestampMixin, SoftDeleteMixin):
    __tablename__ = "payroll_profiles"

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4,
    )
    employee_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("employees.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True,
    )
    company: Mapped[str] = mapped_column(String(150), nullable=False)
    cin: Mapped[str] = mapped_column(String(100), nullable=False)
    signatory: Mapped[str] = mapped_column(String(150), nullable=False)
    signature: Mapped[str | None] = mapped_column(Text, nullable=True)
    basic: Mapped[float] = mapped_column(Float, nullable=False, default=0)
    hra: Mapped[float] = mapped_column(Float, nullable=False, default=0)
    allowance: Mapped[float] = mapped_column(Float, nullable=False, default=0)
    epf: Mapped[float] = mapped_column(Float, nullable=False, default=0)
    esi: Mapped[float] = mapped_column(Float, nullable=False, default=0)
    pt: Mapped[float] = mapped_column(Float, nullable=False, default=0)
    tds: Mapped[float] = mapped_column(Float, nullable=False, default=0)
    effective_month: Mapped[str | None] = mapped_column(String(7), nullable=True)
    salary_template: Mapped[str | None] = mapped_column(String(150), nullable=True)
    earnings: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    salary_history: Mapped[list] = mapped_column(JSON, nullable=False, default=list)


class PayrollRun(Base, TimestampMixin, SoftDeleteMixin):
    __tablename__ = "payroll_runs"

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4,
    )
    employee_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("employees.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    payroll_month: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="draft")
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    gross_pay: Mapped[float] = mapped_column(Float, nullable=False)
    total_deductions: Mapped[float] = mapped_column(Float, nullable=False)
    net_pay: Mapped[float] = mapped_column(Float, nullable=False)
    details: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    is_paid: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    paid_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    paid_by: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)
