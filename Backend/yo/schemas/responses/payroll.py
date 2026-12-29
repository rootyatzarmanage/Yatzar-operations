from datetime import date, datetime
from uuid import UUID

from pydantic import BaseModel, Field

from yo.schemas.responses.attendance import AttendanceDaySummaryResponse


class PayrollLineItemResponse(BaseModel):
    name: str
    amount: float


class PayrollSalaryHistoryResponse(BaseModel):
    effective_month: str
    earnings: list[PayrollLineItemResponse] = Field(default_factory=list)
    monthly_gross: float


class PayrollProfileResponse(BaseModel):
    company: str
    cin: str
    signatory: str
    signature: str | None = None
    basic: float
    hra: float
    allowance: float
    epf: float
    esi: float
    pt: float
    tds: float
    effective_month: str | None = None
    salary_template: str | None = None
    earnings: list[PayrollLineItemResponse] = Field(default_factory=list)
    salary_history: list[PayrollSalaryHistoryResponse] = Field(default_factory=list)


class PayrollEmployeeResponse(BaseModel):
    id: UUID
    employee_code: str
    employee_name: str
    date_of_birth: date | None = None
    date_of_joining: date | None = None
    designation: str | None = None
    department: str | None = None
    work_location: str | None = None
    bank_name: str | None = None
    bank_branch: str | None = None
    esi_number: str | None = None
    account_number: str | None = None
    ifsc_code: str | None = None
    pan_number: str | None = None
    aadhar_number: str | None = None
    uan_number: str | None = None


class PayrollAttendanceResponse(BaseModel):
    days_in_month: int
    eligible_days: float
    earned_days: float
    absent_days: float
    leave_days: float
    loss_of_pay_days: float
    sick_document_loss_days: float = 0
    leave_without_pay_days: float = 0
    present_days: float
    duty_days: float
    holiday_days: float
    weekend_days: float
    pending_days: float
    days: list[AttendanceDaySummaryResponse] = Field(default_factory=list)


class PayrollRunResponse(BaseModel):
    id: UUID
    employee_id: UUID
    payroll_month: date
    status: str = "draft"
    version: int = 1
    gross_pay: float
    total_deductions: float
    net_pay: float
    details: dict = Field(default_factory=dict)
    is_paid: bool = False
    paid_at: datetime | None = None
    paid_note: str | None = None
    updated_at: datetime | None = None


class PayrollEmployeeMonthResponse(BaseModel):
    employee: PayrollEmployeeResponse
    profile: PayrollProfileResponse
    attendance: PayrollAttendanceResponse
    run: PayrollRunResponse | None = None


class PayrollPaymentItemResponse(BaseModel):
    run: PayrollRunResponse
    employee: PayrollEmployeeResponse
    prior_paid_version: int | None = None
    prior_paid_net: float | None = None
