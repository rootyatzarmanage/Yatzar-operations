from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from yo.core.attendance_windows import PunchWindows
from yo.core.leave_types import LeaveType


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
    is_default: bool = False
    saturday_holiday_weeks: list[int] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class OfficeShiftPolicyResponse(BaseModel):
    id: UUID
    location_id: UUID
    office_name: str
    is_default: bool = False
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
    punch_windows: PunchWindows | None = None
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
    is_default: bool = False
    shift_start_display: str | None = None
    shift_end_display: str | None = None
    late_grace_minutes: int | None = None

    model_config = {"from_attributes": True}


class EmployeeAttendanceSettingsResponse(BaseModel):
    employee_work_location: str | None = None
    default_location_id: UUID | None = None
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
    morning_checkin_window: str | None = None
    afternoon_checkin_window: str | None = None
    late_reason_required: bool = False
    checkin_blocked_reason: str | None = None


class ClientIpResponse(BaseModel):
    ip_address: str | None = None
    source: str


class AttendanceHolidayResponse(BaseModel):
    id: UUID
    location_id: UUID | None = None
    holiday_date: date
    name: str
    created_at: datetime

    model_config = {"from_attributes": True}


class AttendanceHolidayCalendarResponse(BaseModel):
    year: int
    location_id: UUID
    saturday_holiday_weeks: list[int] = Field(default_factory=list)
    holidays: list[AttendanceHolidayResponse] = Field(default_factory=list)


class YearlyLeavePolicyResponse(BaseModel):
    year: int
    paid_holidays: float
    on_duty_days: float
    casual_leave_days: float
    sick_leave_days: float
    privilege_leave_days: float
    paternity_leave_days: float
    maternity_leave_days: float
    sabbatical_leave_days: float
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
    max_paternity_leave_days: float
    max_maternity_leave_days: float
    max_sabbatical_leave_days: float
    holidays: list[AttendanceHolidayResponse] = Field(default_factory=list)
    is_saved: bool
    updated_at: datetime | None = None


class LeaveUsageBucketResponse(BaseModel):
    duty: float = 0.0
    casual: float = 0.0
    sick: float = 0.0
    priv: float = 0.0
    lwp: float = 0.0
    paternity: float = 0.0
    maternity: float = 0.0
    sabbatical: float = 0.0


class EmployeeLeavePolicyResponse(BaseModel):
    eligible_leave_types: list[LeaveType]
    medical_available_days: float = 0
    earned_leave_credit_days: float = 0
    yearly: YearlyLeavePolicyResponse
    monthly: MonthlyLeavePolicyResponse
    holidays: list[AttendanceHolidayResponse] = Field(default_factory=list)
    yearly_used: LeaveUsageBucketResponse = Field(default_factory=LeaveUsageBucketResponse)
    yearly_pending: LeaveUsageBucketResponse = Field(default_factory=LeaveUsageBucketResponse)
    monthly_used: LeaveUsageBucketResponse = Field(default_factory=LeaveUsageBucketResponse)
    monthly_pending: LeaveUsageBucketResponse = Field(default_factory=LeaveUsageBucketResponse)


class AttendanceEmployeeOptionResponse(BaseModel):
    id: UUID
    employee_code: str
    employee_name: str
    work_location: str | None = None
    department: str | None = None


class AttendanceSlotResponse(BaseModel):
    status: str
    label: str = ""
    pending: bool = False


class AttendanceDaySummaryResponse(BaseModel):
    attendance_date: date
    day_name: str
    day_number: int
    is_today: bool
    is_weekend: bool
    is_holiday: bool
    holiday_name: str | None = None
    is_live: bool = False
    can_request: bool = False
    can_regularize: bool = False
    in_minutes: int | None = None
    in_display: str | None = None
    in_status_text: str | None = None
    is_late: bool = False
    checkin_rejected: bool = False
    out_minutes: int | None = None
    out_display: str | None = None
    out_status_text: str | None = None
    is_early: bool = False
    morning: AttendanceSlotResponse
    afternoon: AttendanceSlotResponse
    worked_minutes: int = 0
    worked_display: str = "00:00"
    expected_minutes: int = 0
    payable_minutes: int = 0
    shift_name: str | None = None
    reg_pending: bool = False
    is_flagged: bool = False
    flag_reason: str | None = None
    location_name: str | None = None
    check_in_note: str | None = None
    check_out_note: str | None = None
    caption: str


class AttendanceLiveCheckinResponse(BaseModel):
    record_id: UUID
    check_in_at: datetime
    check_in_minutes: int
    check_in_display: str
    place_name: str
    is_flagged: bool
    note: str | None = None
    checkout_opens_display: str | None = None
    checkout_opens_at: datetime | None = None
    checkout_closes_at: datetime | None = None
    auto_checkout_at: datetime | None = None


class AttendanceAlertResponse(BaseModel):
    attendance_date: date
    half_label: str
    message: str


class AttendanceWeekTotalsResponse(BaseModel):
    payable_days: float
    present_days: float
    duty_days: float
    leave_days: float
    holiday_days: float
    weekend_days: float
    absent_days: float
    sick_document_loss_days: float = 0
    leave_without_pay_days: float = 0
    pending_days: float
    worked_minutes: int
    on_duty_credit_minutes: int
    expected_minutes: int
    deviation_minutes: int


class AttendanceShiftScaleResponse(BaseModel):
    office_name: str
    start_minutes: int
    end_minutes: int
    start_display: str
    end_display: str
    morning_start_minutes: int
    morning_end_minutes: int
    afternoon_start_minutes: int
    afternoon_end_minutes: int
    half_day_minutes: int
    full_day_minutes: int
    late_grace_minutes: int
    auto_absent_minutes: int
    punch_windows: PunchWindows | None = None


class AttendanceWeeklySummaryResponse(BaseModel):
    employee_id: UUID
    employee_name: str
    employee_code: str
    work_location: str | None = None
    date_of_joining: date | None = None
    today: date
    now_minutes: int
    checkin_closes_at: datetime | None = None
    next_checkin_status_at: datetime | None = None
    week_start: date
    week_end: date
    shift: AttendanceShiftScaleResponse
    live_checkin: AttendanceLiveCheckinResponse | None = None
    alert: AttendanceAlertResponse | None = None
    days: list[AttendanceDaySummaryResponse] = Field(default_factory=list)
    totals: AttendanceWeekTotalsResponse
    pending_approvals_count: int = 0


class AttendanceMonthlySummaryResponse(BaseModel):
    employee_id: UUID
    employee_name: str
    employee_code: str
    work_location: str | None = None
    date_of_joining: date | None = None
    today: date
    now_minutes: int
    checkin_closes_at: datetime | None = None
    next_checkin_status_at: datetime | None = None
    month: str
    month_start: date
    month_end: date
    shift: AttendanceShiftScaleResponse
    live_checkin: AttendanceLiveCheckinResponse | None = None
    alert: AttendanceAlertResponse | None = None
    days: list[AttendanceDaySummaryResponse] = Field(default_factory=list)
    totals: AttendanceWeekTotalsResponse
    pending_approvals_count: int = 0


class AttendanceRequestItemResponse(BaseModel):
    id: UUID
    employee_id: UUID
    employee_name: str
    employee_code: str
    department: str | None = None
    request_type: str
    request_date: date
    slot: str
    slot_display: str
    leave_key: str | None = None
    detail_label: str
    reason: str | None = None
    detail_summary: str
    location_name: str | None = None
    check_in_note: str | None = None
    check_out_note: str | None = None
    requested_in_minutes: int | None = None
    requested_out_minutes: int | None = None
    status: str
    review_note: str | None = None
    reviewed_at: datetime | None = None
    created_at: datetime


class AttendanceApprovalListResponse(BaseModel):
    items: list[AttendanceRequestItemResponse] = Field(default_factory=list)
    total: int
    page: int
    per_page: int
    pending_count: int


class GeocodeResultResponse(BaseModel):
    display_name: str
    latitude: float
    longitude: float


class AttendanceLeaveAttachmentResponse(BaseModel):
    id: UUID
    name: str
    content_type: str


class AttendanceLeaveDocumentResponse(BaseModel):
    id: UUID
    request_date: date
    leave_type: LeaveType
    slot_display: str
    can_upload: bool
    request_status: Literal["pending", "approved"]
    document_due_date: date | None = None
    proof_received_by_deadline: bool = False
    casual_days_charged: float = 0
    loss_of_pay_days: float = 0
    note: str | None
    attachments: list[AttendanceLeaveAttachmentResponse]


class AttendanceLeaveDocumentsResponse(BaseModel):
    eligible_leave_types: list[LeaveType] | None = None
    items: list[AttendanceLeaveDocumentResponse]
    total: int
