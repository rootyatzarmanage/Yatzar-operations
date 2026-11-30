from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator


class EmailNotificationSettingsRequest(BaseModel):
    to_emails: list[EmailStr]
    cc_emails: list[EmailStr]
    summary_subject: str = Field(
        default="Email delivery summary: {campaign_name}", min_length=1, max_length=500,
    )
    summary_template: str = Field(
        default=(
            "<h2>Email marketing delivery summary</h2>"
            "<p><strong>Campaign:</strong> {campaign_name}</p>"
            "<p><strong>Subject:</strong> {campaign_subject}</p>"
            "<p><strong>Sent on:</strong> {sent_on}</p>"
            "<p>{successful_count} successful email(s) sent; {failed_count} unsuccessful.</p>"
            "<p><strong>Successful:</strong> {successful_count}</p>"
            "<p><strong>Unsuccessful recipients:</strong></p><ul>{failed_recipients}</ul>"
        ), min_length=1,
    )

    model_config = ConfigDict(extra="forbid")

    @field_validator("to_emails", "cc_emails")
    @classmethod
    def normalize_unique_addresses(cls, values):
        normalized = [str(value).strip().lower() for value in values]
        if len(normalized) != len(set(normalized)):
            raise ValueError("Email addresses must be unique within each list.")
        return normalized

    @model_validator(mode="after")
    def prevent_to_cc_overlap(self):
        if set(self.to_emails) & set(self.cc_emails):
            raise ValueError("An email address cannot be both To and Cc.")
        return self
