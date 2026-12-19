from datetime import date, datetime
from uuid import UUID

from pydantic import BaseModel


class ExpenseAttachmentResponse(BaseModel):
    id: UUID
    name: str
    content_type: str
    size: int


class ExpenseResponse(BaseModel):
    id: UUID
    request_code: str
    employee_id: UUID
    employee_code: str
    employee_name: str
    expense_date: date
    category: str
    other_category: str | None
    amount: float
    remarks: str
    status: str
    review_note: str | None
    reviewed_at: datetime | None
    payment_date: date | None
    payment_reference: str | None
    created_at: datetime
    attachments: list[ExpenseAttachmentResponse]
