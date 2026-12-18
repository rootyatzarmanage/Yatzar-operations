from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

PayrollRunStatus = Literal["draft", "reviewed", "approved", "published"]


class PayrollProfileRequest(BaseModel):
    company: str = Field(min_length=1, max_length=150)
    cin: str = Field(default="", max_length=100)
    signatory: str = Field(min_length=1, max_length=150)
    signature: str | None = Field(default=None, max_length=500000)
    basic: float = Field(ge=0, le=999999999.99)
    hra: float = Field(ge=0, le=999999999.99)
    allowance: float = Field(ge=0, le=999999999.99)
    epf: float = Field(ge=0, le=999999999.99)
    esi: float = Field(ge=0, le=999999999.99)
    pt: float = Field(ge=0, le=999999999.99)
    tds: float = Field(ge=0, le=999999999.99)

    model_config = ConfigDict(extra="forbid")


class PayrollRunRequest(BaseModel):
    payroll_month: str = Field(
        pattern=r"^(19|20|21)\d{2}-(0[1-9]|1[0-2])$",
    )
    status: PayrollRunStatus = "draft"
    create_correction: bool = False
    gross_pay: float = Field(ge=0, le=999999999.99)
    total_deductions: float = Field(ge=0, le=999999999.99)
    net_pay: float = Field(ge=-999999999.99, le=999999999.99)
    details: dict = Field(default_factory=dict)

    model_config = ConfigDict(extra="forbid")


class PayrollBulkStatusRequest(BaseModel):
    payroll_month: str = Field(
        pattern=r"^(19|20|21)\d{2}-(0[1-9]|1[0-2])$",
    )
    target_status: Literal["approved", "published"]

    model_config = ConfigDict(extra="forbid")


class PayrollRecordPaymentRequest(BaseModel):
    paid_note: str | None = Field(default=None, max_length=500)

    model_config = ConfigDict(extra="forbid")
