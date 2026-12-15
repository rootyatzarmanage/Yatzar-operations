import uuid

from sqlalchemy import Boolean, CheckConstraint, ForeignKey, SmallInteger, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from yo.core.database.base import Base, SoftDeleteMixin, TimestampMixin


class EmployeeExperience(Base, TimestampMixin, SoftDeleteMixin):
    __tablename__ = "employee_experiences"
    __table_args__ = (
        CheckConstraint(
            "start_month BETWEEN 1 AND 12",
            name="ck_employee_experiences_start_month",
        ),
        CheckConstraint(
            "end_month IS NULL OR end_month BETWEEN 1 AND 12",
            name="ck_employee_experiences_end_month",
        ),
        CheckConstraint(
            "is_current OR (end_month IS NOT NULL AND end_year IS NOT NULL)",
            name="ck_employee_experiences_end_date",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4,
    )
    employee_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("employees.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    job_title: Mapped[str] = mapped_column(String(150), nullable=False)
    organization: Mapped[str] = mapped_column(String(150), nullable=False)
    location: Mapped[str | None] = mapped_column(String(150))
    location_type: Mapped[str | None] = mapped_column(String(30))
    employment_type: Mapped[str | None] = mapped_column(String(50))
    source: Mapped[str | None] = mapped_column(String(100))
    is_current: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false",
    )
    start_month: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    start_year: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    end_month: Mapped[int | None] = mapped_column(SmallInteger)
    end_year: Mapped[int | None] = mapped_column(SmallInteger)
    highlights: Mapped[str | None] = mapped_column(Text)
    skills: Mapped[str | None] = mapped_column(Text)

    employee: Mapped["Employee"] = relationship(back_populates="experiences")
