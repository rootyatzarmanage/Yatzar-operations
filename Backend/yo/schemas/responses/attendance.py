from datetime import date, datetime
from uuid import UUID

from pydantic import BaseModel, Field


class AttendanceLocationResponse(BaseModel):
    id: UUID
    name: str
    location_type: str
    address: str | None = None
    radius_meters: int
    latitude: float | None = None
    longitude: float | None = None
    allowed_ips: list[str] = Field(default_factory=list)
    verification_mode: str
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class OfficeShiftPolicyResponse(BaseModel):
    id: UUID
    location_id: UUID
    office_name: str
    start_time: str
    end_time: str
    start_display: str
    end_display: str
    total_working_minutes: int
    total_working_hours: float
    total_working_display: str
    morning_start_time: str
    morning_end_time: str
    morning_display: str
    morning_total_minutes: int
    morning_total_hours: float
    morning_total_display: str
    afternoon_start_time: str
    afternoon_end_time: str
    afternoon_display: str
    afternoon_total_minutes: int
    afternoon_total_hours: float
    afternoon_total_display: str
    half_day_minutes: int
    half_day_hours: float
    half_day_display: str
    half_day_percentage: float
    full_day_minutes: int
    full_day_hours: float
    full_day_display: str
    break_allowance_minutes: int
    break_allowance_hours: float
    break_allowance_display: str
    late_grace_minutes: int
    late_after_time: str
    late_after_display: str
    auto_absent_time: str
    auto_absent_display: str
    cutoff_after_end_minutes: int
    cutoff_after_end_display: str
    updated_at: datetime


class ShiftAndLocationsResponse(BaseModel):
    offices: list[OfficeShiftPolicyResponse] = Field(default_factory=list)
    locations: list[AttendanceLocationResponse] = Field(default_factory=list)


class EmployeeAttendanceLocationResponse(BaseModel):
    id: UUID
    name: str
    location_type: str
    address: str | None = None
    radius_meters: int
    latitude: float | None = None
    longitude: float | None = None
    allowed_ip_count: int
    verification_mode: str

    model_config = {"from_attributes": True}


class EmployeeAttendanceSettingsResponse(BaseModel):
    employee_work_location: str | None = None
    offices: list[OfficeShiftPolicyResponse] = Field(default_factory=list)
    locations: list[EmployeeAttendanceLocationResponse] = Field(default_factory=list)


class AttendanceVerifyResponse(BaseModel):
    location_id: UUID
    location_name: str
    location_type: str
    verification_mode: str
    detected_ip: str | None = None
    distance_meters: float | None = None
    radius_meters: int
    gps_matched: bool | None = None
    ip_matched: bool | None = None
    is_valid: bool
    message: str


class ClientIpResponse(BaseModel):
    ip_address: str | None = None
    source: str


class AttendanceHolidayResponse(BaseModel):
    id: UUID
    holiday_date: date
    name: str
    created_at: datetime

    model_config = {"from_attributes": True}


class YearlyLeavePolicyResponse(BaseModel):
    year: int
    paid_holidays: float
    on_duty_days: float
    casual_leave_days: float
    sick_leave_days: float
    privilege_leave_days: float
    carry_forward_days: float
    planned_leave_notice_days: float
    listed_holiday_count: int
    is_saved: bool
    updated_at: datetime | None = None


class MonthlyLeavePolicyResponse(BaseModel):
    year: int
    month: int
    max_on_duty_days: float
    max_casual_leave_days: float
    max_sick_leave_days: float
    max_privilege_leave_days: float
    holidays: list[AttendanceHolidayResponse] = Field(default_factory=list)
    is_saved: bool
    updated_at: datetime | None = None


class EmployeeLeavePolicyResponse(BaseModel):
    yearly: YearlyLeavePolicyResponse
    monthly: MonthlyLeavePolicyResponse
    holidays: list[AttendanceHolidayResponse] = Field(default_factory=list)


class GeocodeResultResponse(BaseModel):
    display_name: str
    latitude: float
    longitude: float
