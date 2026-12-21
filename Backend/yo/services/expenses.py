import uuid
from datetime import datetime, timezone
from pathlib import Path

from fastapi import HTTPException, UploadFile
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload, selectinload
from starlette.concurrency import run_in_threadpool

from yo.core.storage import STORAGE_DIR, read_image
from yo.models.employee import Employee
from yo.models.expense import Expense, ExpenseAttachment
from yo.models.user import User
from yo.schemas.requests.expenses import (
    ExpenseBatchCreate,
    ExpensePaymentRequest,
    ExpenseReviewRequest,
)
from yo.schemas.responses.expenses import ExpenseAttachmentResponse, ExpenseResponse

MAX_ATTACHMENTS_PER_EXPENSE = 10


class ExpenseService:
    def __init__(self, session: AsyncSession):
        self.session = session

    @staticmethod
    def _query():
        return select(Expense).options(
            joinedload(Expense.employee),
            selectinload(Expense.attachments),
        )

    @staticmethod
    def serialize(expense: Expense) -> ExpenseResponse:
        employee = expense.employee
        return ExpenseResponse(
            id=expense.id,
            request_code=expense.request_code,
            employee_id=expense.employee_id,
            employee_code=employee.employee_code,
            employee_name=employee.display_name or employee.employee_name or employee.employee_code,
            expense_date=expense.expense_date,
            category=expense.category,
            other_category=expense.other_category,
            amount=float(expense.amount),
            remarks=expense.remarks,
            status=expense.status,
            review_note=expense.review_note,
            reviewed_at=expense.reviewed_at,
            payment_date=expense.payment_date,
            payment_reference=expense.payment_reference,
            created_at=expense.created_at,
            attachments=[
                ExpenseAttachmentResponse(
                    id=attachment.id,
                    name=attachment.name,
                    content_type=attachment.content_type,
                    size=attachment.size,
                )
                for attachment in expense.attachments
            ],
        )

    async def list_expenses(self, employee_id: uuid.UUID | None = None) -> list[ExpenseResponse]:
        query = self._query().order_by(Expense.created_at.desc(), Expense.id.desc())
        if employee_id is not None:
            query = query.where(Expense.employee_id == employee_id)
        result = await self.session.execute(query)
        return [
            self.serialize(expense)
            for expense in result.unique().scalars().all()
        ]

    async def get_expense(self, expense_id: uuid.UUID) -> Expense | None:
        result = await self.session.execute(
            self._query().where(Expense.id == expense_id)
        )
        return result.unique().scalar_one_or_none()

    async def create_expenses(
        self,
        payload: ExpenseBatchCreate,
        employee: Employee,
        actor_id: uuid.UUID,
    ) -> list[ExpenseResponse]:
        expenses = [
            Expense(
                request_code=f"EXP-{uuid.uuid4().hex[:8].upper()}",
                employee_id=employee.id,
                expense_date=item.expense_date,
                category=item.category,
                other_category=item.other_category,
                amount=item.amount,
                remarks=item.remarks,
                status="pending",
                attachments=[],
                created_by=actor_id,
                updated_by=actor_id,
            )
            for item in payload.expenses
        ]
        self.session.add_all(expenses)
        await self.session.flush()
        for expense in expenses:
            expense.employee = employee
        return [self.serialize(expense) for expense in expenses]

    async def review(
        self,
        expense_id: uuid.UUID,
        payload: ExpenseReviewRequest,
        actor_id: uuid.UUID,
    ) -> ExpenseResponse:
        expense = await self._locked_expense(expense_id)
        if expense is None:
            raise HTTPException(status_code=404, detail="Expense request not found.")
        if expense.status != "pending":
            raise HTTPException(
                status_code=409,
                detail="Only pending expenses can be approved or rejected.",
            )
        expense.status = payload.status
        expense.review_note = payload.review_note
        expense.reviewed_by = actor_id
        expense.reviewed_at = datetime.now(timezone.utc)
        expense.updated_by = actor_id
        await self.session.flush()
        return self.serialize(expense)

    async def record_payment(
        self,
        expense_id: uuid.UUID,
        payload: ExpensePaymentRequest,
        actor_id: uuid.UUID,
    ) -> ExpenseResponse:
        expense = await self._locked_expense(expense_id)
        if expense is None:
            raise HTTPException(status_code=404, detail="Expense request not found.")
        if expense.status != "approved":
            raise HTTPException(
                status_code=409,
                detail="Only approved expenses can be marked as paid.",
            )
        if payload.payment_date < expense.expense_date:
            raise HTTPException(
                status_code=422,
                detail="Payment date cannot be before the expense date.",
            )
        expense.status = "paid"
        expense.payment_date = payload.payment_date
        expense.payment_reference = payload.payment_reference
        expense.paid_by = actor_id
        expense.updated_by = actor_id
        await self.session.flush()
        return self.serialize(expense)

    async def add_attachment(
        self,
        expense: Expense,
        file: UploadFile,
        actor_id: uuid.UUID,
    ) -> ExpenseAttachmentResponse:
        if len(expense.attachments) >= MAX_ATTACHMENTS_PER_EXPENSE:
            raise HTTPException(
                status_code=422,
                detail=f"Up to {MAX_ATTACHMENTS_PER_EXPENSE} receipt images are allowed.",
            )
        content, extension = await read_image(file)
        name = Path((file.filename or "receipt").replace("\\", "/")).name[:255]
        if not name or name in {".", ".."}:
            raise HTTPException(status_code=400, detail="Choose a valid receipt filename.")
        storage_name = uuid.uuid4().hex + extension
        directory = STORAGE_DIR / "expense-receipts" / str(expense.id)
        await run_in_threadpool(directory.mkdir, parents=True, exist_ok=True)
        await run_in_threadpool((directory / storage_name).write_bytes, content)

        attachment = ExpenseAttachment(
            expense_id=expense.id,
            name=name,
            storage_name=storage_name,
            content_type=file.content_type or "application/octet-stream",
            size=len(content),
            uploaded_by=actor_id,
            created_at=datetime.now(timezone.utc),
        )
        self.session.add(attachment)
        await self.session.flush()
        expense.attachments.append(attachment)
        return ExpenseAttachmentResponse(
            id=attachment.id,
            name=attachment.name,
            content_type=attachment.content_type,
            size=attachment.size,
        )

    @staticmethod
    def attachment_path(expense: Expense, attachment: ExpenseAttachment) -> Path:
        return STORAGE_DIR / "expense-receipts" / str(expense.id) / attachment.storage_name

    async def _locked_expense(self, expense_id: uuid.UUID) -> Expense | None:
        result = await self.session.execute(
            select(Expense)
            .options(
                joinedload(Expense.employee, innerjoin=True),
                selectinload(Expense.attachments),
            )
            .where(Expense.id == expense_id)
            .with_for_update(of=Expense)
        )
        return result.unique().scalar_one_or_none()


def expense_employee(user: User, employee: Employee | None) -> Employee:
    if user.role and user.role.name == "Super Admin":
        raise HTTPException(
            status_code=403,
            detail="Super Admin cannot submit expenses as an employee.",
        )
    if employee is None:
        raise HTTPException(
            status_code=403,
            detail="An active employee profile is required to submit expenses.",
        )
    return employee


def require_expense_admin(user: User) -> None:
    if not user.role or user.role.name != "Super Admin":
        raise HTTPException(status_code=403, detail="Super Admin role required.")


def can_view_expense(user: User, employee: Employee | None, expense: Expense) -> None:
    if user.role and user.role.name == "Super Admin":
        return
    if employee is None or expense.employee_id != employee.id:
        raise HTTPException(status_code=404, detail="Expense request not found.")


def require_pending_owner(user: User, employee: Employee | None, expense: Expense) -> None:
    can_view_expense(user, employee, expense)
    if not user.role or user.role.name == "Super Admin":
        raise HTTPException(status_code=403, detail="Only the employee can upload receipts.")
    if expense.status != "pending":
        raise HTTPException(
            status_code=409,
            detail="Receipts can only be uploaded to pending expense requests.",
        )
