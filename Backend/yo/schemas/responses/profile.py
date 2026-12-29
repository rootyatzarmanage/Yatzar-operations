from datetime import date
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class EmployeeExperienceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    job_title: str
    organization: str
    location: str | None = None
    location_type: str | None = None
    employment_type: str | None = None
    source: str | None = None
    is_current: bool
    start_month: int
    start_year: int
    end_month: int | None = None
    end_year: int | None = None
    highlights: str | None = None
    skills: str | None = None


class ProfileResponse(BaseModel):
    name: str
    email: EmailStr
    mobile: str
    country: str
    state: str
    district: str
    pincode: str
    profile_image: str | None = None


class EmployeeProfileResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    employee_code: str
    employee_name: str | None = None
    date_of_birth: date | None = None
    gender: str | None = None
    photo: str | None = None
    blood_group: str | None = None
    marital_status: str | None = None
    mobile_number: str | None = None
    alternate_phone: str | None = None
    email: EmailStr | None = None
    emergency_contact_name: str | None = None
    emergency_contact_number: str | None = None
    address_line1: str | None = None
    address_line2: str | None = None
    country: str | None = None
    state: str | None = None
    district: str | None = None
    pincode: str | None = None
    permanent_address_line1: str | None = None
    permanent_address_line2: str | None = None
    permanent_country: str | None = None
    permanent_state: str | None = None
    permanent_district: str | None = None
    permanent_pincode: str | None = None
    aadhar_number: str | None = None
    pan_number: str | None = None
    uan_number: str | None = None
    bank_name: str | None = None
    bank_branch: str | None = None
    esi_number: str | None = None
    account_number: str | None = None
    ifsc_code: str | None = None
    id_proof_file: str | None = None
    aadhar_card_file: str | None = None
    pan_card_file: str | None = None
    highest_qualification_file: str | None = None
    other_document_file: str | None = None
    experience_file: str | None = None
    has_experience: bool | None = None
    experience: str | None = None
    skills: str | None = None
    qualifications: str | None = None
    experiences: list[EmployeeExperienceResponse] = Field(default_factory=list)
