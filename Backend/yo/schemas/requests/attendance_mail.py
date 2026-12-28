from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, SecretStr, model_validator


class AttendanceSmtpSettings(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    platform_name: str = Field(default="Attendance", min_length=1, max_length=150)
    mailer: Literal["smtp"] = "smtp"
    status: Literal["Enabled", "Disabled"] = "Enabled"
    host: str = Field(min_length=1, max_length=255, pattern=r"^[a-zA-Z0-9.:-]+$")
    port: int = Field(ge=1, le=65535)
    username: str = Field(default="", max_length=320)
    encryption: Literal["TLS", "SSL", "none"] = "TLS"
    from_address: EmailStr
    from_name: str = Field(default="", max_length=150, pattern=r"^[^\r\n]*$")


class AttendanceSmtpUpdate(AttendanceSmtpSettings):
    password: SecretStr | None = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def validate_submission_encryption(self):
        if self.status == "Disabled":
            return self
        if self.port == 587 and self.encryption == "SSL":
            raise ValueError("Use TLS with port 587. For SSL, use port 465.")
        if self.port == 465 and self.encryption != "SSL":
            raise ValueError("Use SSL with port 465. For TLS, use port 587.")
        return self


class AttendanceMailTemplate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    subject: str = Field(min_length=1, max_length=500, pattern=r"^[^\r\n]*$")
    template: str = Field(min_length=1, max_length=100_000)
