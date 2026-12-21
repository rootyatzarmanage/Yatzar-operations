from datetime import date
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator


ExpenseCategory = Literal[
    "Travel",
    "Meals",
    "Office supplies",
    "Equipment",
    "Software",
    "Accommodation",
    "Communication",
    "Other",
]


class ExpenseCreate(BaseModel):
    expense_date: date
    category: ExpenseCategory
    other_category: str | None = Field(default=None, max_length=80)
    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    remarks: str = Field(min_length=1, max_length=500)

    @field_validator("expense_date")
    @classmethod
    def expense_date_not_in_future(cls, value: date) -> date:
        if value > date.today():
            raise ValueError("Expense date cannot be in the future.")
        return value

    @field_validator("remarks")
    @classmethod
    def remarks_not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Enter expense details.")
        return value

    @field_validator("other_category")
    @classmethod
    def normalize_other_category(cls, value: str | None) -> str | None:
        return value.strip() if value else None

    @model_validator(mode="after")
    def require_other_category(self) -> "ExpenseCreate":
        if self.category == "Other" and not self.other_category:
            raise ValueError("Specify the expense category.")
        if self.category != "Other":
            self.other_category = None
        return self


class ExpenseBatchCreate(BaseModel):
    expenses: list[ExpenseCreate] = Field(min_length=1, max_length=20)


class ExpenseReviewRequest(BaseModel):
    status: Literal["approved", "rejected"]
    review_note: str | None = Field(default=None, max_length=500)

    @field_validator("review_note")
    @classmethod
    def normalize_review_note(cls, value: str | None) -> str | None:
        return value.strip() if value else None

    @model_validator(mode="after")
    def require_rejection_reason(self) -> "ExpenseReviewRequest":
        if self.status == "rejected" and not self.review_note:
            raise ValueError("Enter a reason when rejecting an expense.")
        return self


class ExpensePaymentRequest(BaseModel):
    payment_date: date
    payment_reference: str | None = Field(default=None, max_length=150)

    @field_validator("payment_date")
    @classmethod
    def payment_date_not_in_future(cls, value: date) -> date:
        if value > date.today():
            raise ValueError("Payment date cannot be in the future.")
        return value

    @field_validator("payment_reference")
    @classmethod
    def normalize_reference(cls, value: str | None) -> str | None:
        return value.strip() or None if value else None
