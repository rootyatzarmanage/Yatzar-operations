from datetime import date
import ipaddress
import re
from typing import Literal
from uuid import UUID

from geopy.point import Point
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from yo.core.attendance_windows import PunchWindows

TIME_PATTERN = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)$")


def parse_hhmm(value: str) -> int:
    match = TIME_PATTERN.fullmatch(value.strip())
    if not match:
        raise ValueError("Time must be in HH:MM 24-hour format.")
    return int(match.group(1)) * 60 + int(match.group(2))

from yo.core.leave_types import LeaveRequestType


class AttendanceLocationRequest(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    location_type: Literal["office", "site", "client"]
    address: str | None = Field(default=None, max_length=500)
    radius_meters: int = Field(default=100, ge=0, le=2000)
    latitude: float | None = None
    longitude: float | None = None
    allowed_ips: list[str] = Field(default_factory=list)
    verification_mode: Literal["both", "either", "gps", "ip"] = "both"

    model_config = ConfigDict(extra="forbid")

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Location name is required.")
        return cleaned

    @field_validator("address")
    @classmethod
    def clean_address(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("allowed_ips")
    @classmethod
    def validate_ips(cls, values: list[str]) -> list[str]:
        normalized: list[str] = []
        seen: set[str] = set()
        for raw in values:
            item = raw.strip()
            if not item:
                continue
            try:
                net = ipaddress.IPv4Network(item, strict=False)
            except ValueError as exc:
                raise ValueError(f"Invalid IPv4 address or CIDR: {item}") from exc
            formatted = str(net.network_address) if net.prefixlen == 32 else str(net)
            if formatted not in seen:
                seen.add(formatted)
                normalized.append(formatted)
        return normalized

    @model_validator(mode="after")
    def validate_location_constraints(self):
        if self.location_type == "client":
            self.radius_meters = 0
            self.latitude = None
            self.longitude = None
            self.allowed_ips = []
            self.verification_mode = "gps"
            return self

        if self.radius_meters < 10 or self.radius_meters > 2000:
            raise ValueError("Area radius must be between 10 and 2000 meters.")

        if self.latitude is None or self.longitude is None:
            raise ValueError("Latitude and longitude are required to mark the area.")

        try:
            point = Point(latitude=self.latitude, longitude=self.longitude)
        except ValueError as exc:
            raise ValueError("Invalid latitude or longitude coordinates.") from exc

        self.latitude = round(float(point.latitude), 6)
        self.longitude = round(float(point.longitude), 6)

        if self.verification_mode in {"both", "ip"} and not self.allowed_ips:
            raise ValueError("Add at least one office IPv4 address or choose GPS only.")

        return self


class OfficeShiftPolicyUpdateRequest(BaseModel):
    start_time: str
    end_time: str
    morning_start_time: str
    morning_end_time: str
    afternoon_start_time: str
    afternoon_end_time: str
    late_grace_minutes: int | None = Field(default=None, ge=0, le=240)
    auto_absent_time: str | None = None
    punch_windows: PunchWindows | None = None

    model_config = ConfigDict(extra="forbid")

    @model_validator(mode="after")
    def validate_shift_timings(self):
        start_m = parse_hhmm(self.start_time)
        end_m = parse_hhmm(self.end_time)
        morning_start_m = parse_hhmm(self.morning_start_time)
        morning_end_m = parse_hhmm(self.morning_end_time)
        afternoon_start_m = parse_hhmm(self.afternoon_start_time)
        afternoon_end_m = parse_hhmm(self.afternoon_end_time)

        if start_m == end_m:
            raise ValueError("Shift start time and end time cannot be the same.")

        total_minutes = (end_m - start_m) if end_m > start_m else (1440 - start_m + end_m)
        if total_minutes < 60 or total_minutes > 1380:
            raise ValueError("Shift working duration must be between 1 hour and 23 hours.")

        def offset(t_m: int) -> int:
            return (t_m - start_m) % 1440

        ms = offset(morning_start_m)
        me = offset(morning_end_m)
        as_ = offset(afternoon_start_m)
        ae = offset(afternoon_end_m)

        if me <= ms or me > total_minutes:
            raise ValueError("Morning slot must fall within Working hours.")
        if me - ms < 30:
            raise ValueError("Morning slot must be at least 30 minutes.")
        if as_ < me:
            raise ValueError("Afternoon slot cannot start before Morning slot ends.")
        if ae <= as_ or ae > total_minutes:
            raise ValueError("Afternoon slot must fall within Working hours.")
        if ae - as_ < 30:
            raise ValueError("Afternoon slot must be at least 30 minutes.")

        if self.late_grace_minutes is not None and self.late_grace_minutes >= total_minutes:
            raise ValueError("Late check-in grace must be shorter than the shift duration.")

        if self.auto_absent_time is not None:
            cutoff_delta = (parse_hhmm(self.auto_absent_time) - end_m) % 1440
            if cutoff_delta > 360:
                raise ValueError("Auto-absent cut-off must be at or within 6 hours after shift end time.")

        if self.punch_windows:
            full_minutes = me - ms + ae - as_
            self.punch_windows.validate_schedule(
                start_m, end_m, morning_end_m, afternoon_start_m, full_minutes // 2, full_minutes,
            )
        return self


class AdminAttendanceRequest(BaseModel):
    employee_id: UUID
    attendance_date: date
    check_in_time: str
    check_out_time: str
    note: str | None = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def validate_times(self):
        if parse_hhmm(self.check_out_time) <= parse_hhmm(self.check_in_time):
            raise ValueError("Check-out must be after check-in.")
        return self


class AttendanceVerifyRequest(BaseModel):
    latitude: float | None = None
    longitude: float | None = None

    model_config = ConfigDict(extra="forbid")

    @model_validator(mode="after")
    def validate_inputs(self):
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Provide both latitude and longitude together.")
        if self.latitude is not None and self.longitude is not None:
            try:
                point = Point(latitude=self.latitude, longitude=self.longitude)
            except ValueError as exc:
                raise ValueError("Invalid GPS coordinates.") from exc
            self.latitude = float(point.latitude)
            self.longitude = float(point.longitude)
        return self


class YearlyLeavePolicyRequest(BaseModel):
    paid_holidays: float | None = Field(default=None, ge=0, le=366)
    on_duty_days: float = Field(ge=0, le=366)
    casual_leave_days: Literal[12] = 12
    sick_leave_days: Literal[12] = 12
    privilege_leave_days: float = Field(ge=0, le=366)
    paternity_leave_days: float | None = Field(default=None, ge=0, le=366)
    maternity_leave_days: float | None = Field(default=None, ge=0, le=366)
    sabbatical_leave_days: float | None = Field(default=None, ge=0, le=366)
    carry_forward_days: float | None = Field(default=None, ge=0, le=366)
    planned_leave_notice_days: float | None = Field(default=None, ge=0, le=366)

    model_config = ConfigDict(extra="forbid")


class MonthlyLeavePolicyRequest(BaseModel):
    max_on_duty_days: float = Field(ge=0, le=31)
    max_casual_leave_days: Literal[1] = 1
    max_sick_leave_days: Literal[1] = 1
    max_privilege_leave_days: float = Field(ge=0, le=31)
    max_paternity_leave_days: float | None = Field(default=None, ge=0, le=31)
    max_maternity_leave_days: float | None = Field(default=None, ge=0, le=31)
    max_sabbatical_leave_days: float | None = Field(default=None, ge=0, le=31)

    model_config = ConfigDict(extra="forbid")


class AttendanceHolidayRequest(BaseModel):
    holiday_date: date
    name: str = Field(min_length=1, max_length=150)
    location_id: UUID | None = None

    model_config = ConfigDict(extra="forbid")

    @field_validator("name")
    @classmethod
    def clean_holiday_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Holiday name is required.")
        return cleaned


class AttendanceHolidayPolicyRequest(BaseModel):
    saturday_holiday_weeks: list[int] = Field(default_factory=list, max_length=5)

    model_config = ConfigDict(extra="forbid")

    @field_validator("saturday_holiday_weeks")
    @classmethod
    def validate_saturday_weeks(cls, weeks: list[int]) -> list[int]:
        if any(week < 1 or week > 5 for week in weeks):
            raise ValueError("Saturday week must be between 1 and 5.")
        return sorted(set(weeks))


class EmployeeCheckInRequest(BaseModel):
    location_id: UUID
    latitude: float | None = None
    longitude: float | None = None
    note: str | None = Field(default=None, max_length=500)

    late_reason: str | None = Field(default=None, max_length=500)

    model_config = ConfigDict(extra="forbid")

    @field_validator("note", "late_reason")
    @classmethod
    def clean_note(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @model_validator(mode="after")
    def validate_coords(self):
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Provide both latitude and longitude together.")
        if self.latitude is not None and self.longitude is not None:
            try:
                point = Point(latitude=self.latitude, longitude=self.longitude)
            except ValueError as exc:
                raise ValueError("Invalid GPS coordinates.") from exc
            self.latitude = round(float(point.latitude), 6)
            self.longitude = round(float(point.longitude), 6)
        return self


class EmployeeCheckInVerifyRequest(BaseModel):
    location_id: UUID
    latitude: float | None = None
    longitude: float | None = None

    model_config = ConfigDict(extra="forbid")

    @model_validator(mode="after")
    def validate_coords(self):
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Provide both latitude and longitude together.")
        if self.latitude is not None and self.longitude is not None:
            try:
                point = Point(latitude=self.latitude, longitude=self.longitude)
            except ValueError as exc:
                raise ValueError("Invalid GPS coordinates.") from exc
            self.latitude = round(float(point.latitude), 6)
            self.longitude = round(float(point.longitude), 6)
        return self


class EmployeeDefaultLocationRequest(BaseModel):
    location_id: UUID | None = None

    model_config = ConfigDict(extra="forbid")


class EmployeeCheckOutRequest(BaseModel):
    note: str | None = Field(default=None, max_length=500)

    model_config = ConfigDict(extra="forbid")

    @field_validator("note")
    @classmethod
    def clean_note(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class EmployeeAttendanceRequestCreate(BaseModel):
    request_type: Literal["duty", "leave", "reg"]
    request_date: date
    request_end_date: date | None = None
    slot: Literal["full", "morning", "afternoon"] = "full"
    leave_key: LeaveRequestType | None = None
    location_id: UUID | None = None
    site_name: str | None = Field(default=None, max_length=150)
    check_in_time: str | None = None
    check_out_time: str | None = None
    reason: str | None = Field(default=None, max_length=500)

    model_config = ConfigDict(extra="forbid")

    @field_validator("site_name", "reason")
    @classmethod
    def clean_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @model_validator(mode="after")
    def validate_by_type(self):
        if self.request_end_date is not None and self.request_end_date < self.request_date:
            raise ValueError("To date must be on or after From date.")
        if self.request_type == "leave":
            if self.leave_key is None:
                raise ValueError("Select a leave type.")
        elif self.request_type == "duty":
            if self.location_id is None and not self.site_name:
                raise ValueError("Select or enter a site for On Duty.")
        elif self.request_type == "reg":
            self.slot = "full"
            if not self.check_in_time or not self.check_out_time:
                raise ValueError("Both check-in and check-out times are required for regularization.")
            in_m = parse_hhmm(self.check_in_time)
            out_m = parse_hhmm(self.check_out_time)
            if out_m <= in_m:
                raise ValueError("Check-out time must be after check-in time.")
            if out_m - in_m < 30:
                raise ValueError("Regularized duration must be at least 30 minutes.")
        return self


class ApprovalDecisionRequest(BaseModel):
    decision: Literal["approved", "rejected"]
    review_note: str | None = Field(default=None, max_length=500)

    check_in_time: str | None = None
    check_out_time: str | None = None

    @model_validator(mode="after")
    def validate_correction(self):
        if self.check_in_time is None and self.check_out_time is None:
            return self
        if self.decision != "approved" or not self.check_in_time or not self.check_out_time:
            raise ValueError("Both corrected punch times are required to approve a correction.")
        if parse_hhmm(self.check_out_time) <= parse_hhmm(self.check_in_time):
            raise ValueError("Check-out must be after check-in.")
        return self

    model_config = ConfigDict(extra="forbid")

    @field_validator("review_note")
    @classmethod
    def clean_review_note(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @model_validator(mode="after")
    def require_rejection_reason(self):
        if self.decision == "rejected" and not self.review_note:
            raise ValueError("Enter a reason for rejecting the attendance request.")
        return self


class BulkApprovalDecisionRequest(ApprovalDecisionRequest):
    request_ids: list[UUID] = Field(min_length=1, max_length=100)
