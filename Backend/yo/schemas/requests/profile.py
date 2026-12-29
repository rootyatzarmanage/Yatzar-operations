import re
from datetime import date
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    ValidationInfo,
    field_validator,
    model_validator,
)

from yo.schemas.requests.identifiers import normalize_statutory_identifier


class ProfileUpdateRequest(BaseModel):
    name: str = Field(max_length=150)
    email: EmailStr
    mobile: str = Field(max_length=30)
    country: str = Field(max_length=100)
    state: str = Field(max_length=100)
    district: str = Field(max_length=100)
    pincode: str = Field(max_length=20)

    @field_validator("name", "mobile", "country", "state", "district", "pincode", mode="before")
    @classmethod
    def strip_profile_values(cls, value: str) -> str:
        return value.strip() if isinstance(value, str) else value
    name: str
    email: EmailStr
    mobile: str
    country: str
    state: str
    district: str
    pincode: str


class EmployeeProfileUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    date_of_birth: date | None = None
    gender: str | None = Field(default=None, max_length=20)
    blood_group: str | None = Field(default=None, max_length=10)
    marital_status: str | None = Field(default=None, max_length=30)
    mobile_number: str | None = Field(default=None, max_length=30)
    alternate_phone: str | None = Field(default=None, max_length=30)
    email: EmailStr | None = Field(default=None, max_length=255)
    emergency_contact_name: str | None = Field(default=None, max_length=150)
    emergency_contact_number: str | None = Field(default=None, max_length=30)
    address_line1: str | None = Field(default=None, max_length=255)
    address_line2: str | None = Field(default=None, max_length=255)
    country: str | None = Field(default=None, max_length=100)
    state: str | None = Field(default=None, max_length=100)
    district: str | None = Field(default=None, max_length=100)
    pincode: str | None = Field(default=None, max_length=20)
    permanent_address_line1: str | None = Field(default=None, max_length=255)
    permanent_address_line2: str | None = Field(default=None, max_length=255)
    permanent_country: str | None = Field(default=None, max_length=100)
    permanent_state: str | None = Field(default=None, max_length=100)
    permanent_district: str | None = Field(default=None, max_length=100)
    permanent_pincode: str | None = Field(default=None, max_length=20)
    aadhar_number: str | None = Field(default=None, max_length=12)
    pan_number: str | None = Field(default=None, max_length=10)
    uan_number: str | None = Field(default=None, max_length=12)
    bank_name: str | None = Field(default=None, max_length=150)
    bank_branch: str | None = Field(default=None, max_length=150)
    esi_number: str | None = Field(default=None, max_length=30)
    account_number: str | None = Field(default=None, max_length=50)
    confirm_account_number: str | None = Field(default=None, max_length=50)
    ifsc_code: str | None = Field(default=None, max_length=11)

    @field_validator(
        "aadhar_number", "pan_number", "uan_number", "ifsc_code",
        mode="before",
    )
    @classmethod
    def validate_statutory_identifiers(cls, value, info: ValidationInfo):
        if info.field_name is None:
            return value
        return normalize_statutory_identifier(info.field_name, value)
    has_experience: bool | None = None
    experience: str | None = Field(default=None, max_length=100)
    skills: str | None = None
    qualifications: str | None = None

    @field_validator(
        "gender", "blood_group", "marital_status", "mobile_number", "alternate_phone",
        "emergency_contact_name", "emergency_contact_number", "address_line1",
        "address_line2", "country", "state", "district", "pincode",
        "permanent_address_line1", "permanent_address_line2", "permanent_country",
        "permanent_state", "permanent_district", "permanent_pincode",
        "aadhar_number", "pan_number", "uan_number", "esi_number", "bank_name", "bank_branch", "account_number",
        "ifsc_code", "experience", "skills", "qualifications",
        mode="before",
    )
    @classmethod
    def strip_profile_values(cls, value: str | None) -> str | None:
        return value.strip() if isinstance(value, str) else value

    @field_validator("bank_branch")
    @classmethod
    def validate_bank_branch(cls, value: str | None) -> str:
        if not value:
            raise ValueError("Bank branch is required.")
        return value

    @model_validator(mode="after")
    def validate_required_values(self):
        required_fields = {
            "date_of_birth", "gender", "mobile_number", "email", "address_line1",
            "country", "state", "district", "pincode",
        }
        for field_name in required_fields & self.model_fields_set:
            value = getattr(self, field_name)
            if value is None or (isinstance(value, str) and not value):
                raise ValueError(f"{field_name} cannot be blank.")
        return self


class EmployeeExperienceRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    job_title: str = Field(min_length=1, max_length=150)
    organization: str = Field(min_length=1, max_length=150)
    location: str | None = Field(default=None, max_length=150)
    location_type: str | None = Field(default=None, max_length=30)
    employment_type: str | None = Field(default=None, max_length=50)
    source: str | None = Field(default=None, max_length=100)
    is_current: bool = False
    start_month: int = Field(ge=1, le=12)
    start_year: int = Field(ge=1900, le=2100)
    end_month: int | None = Field(default=None, ge=1, le=12)
    end_year: int | None = Field(default=None, ge=1900, le=2100)
    highlights: str | None = Field(default=None, max_length=2000)
    skills: str | None = Field(default=None, max_length=2000)
    end_current_experience_id: UUID | None = None

    @field_validator(
        "job_title", "organization", "location", "location_type",
        "employment_type", "source", "highlights", "skills", mode="before",
    )
    @classmethod
    def strip_experience_values(cls, value: str | None) -> str | None:
        return value.strip() if isinstance(value, str) else value

    @model_validator(mode="after")
    def validate_experience_dates(self):
        if not self.job_title or not self.organization:
            raise ValueError("Job title and organization are required.")
        if self.is_current:
            self.end_month = None
            self.end_year = None
        elif self.end_month is None or self.end_year is None:
            raise ValueError("End month and end year are required for past roles.")
        elif (self.end_year, self.end_month) < (self.start_year, self.start_month):
            raise ValueError("End date cannot be earlier than start date.")
        return self


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)
    confirm_password: str = Field(min_length=1, max_length=128)

    @field_validator("new_password")
    @classmethod
    def validate_strength(cls, value: str) -> str:
        if not re.search(r"[a-z]", value) or not re.search(r"[A-Z]", value) or not re.search(r"\d", value):
            raise ValueError("Password must contain an uppercase letter, a lowercase letter and a number.")
        return value

    @model_validator(mode="after")
    def validate_passwords(self):
        if self.new_password != self.confirm_password:
            raise ValueError("New password and confirm password do not match.")
        if self.new_password == self.current_password:
            raise ValueError("New password must be different from the current password.")
        return self
