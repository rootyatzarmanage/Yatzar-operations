from pathlib import Path
from uuid import UUID

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import select

from yo.core.auth.dependencies import CurrentUser
from yo.core.database import DatabaseSession
from yo.core.schemas.responses import SuccessResponse
from yo.models.expense import ExpenseAttachment
from yo.repositories.employee import EmployeeRepository
from yo.schemas.requests.expenses import (
    ExpenseBatchCreate,
    ExpensePaymentRequest,
    ExpenseReviewRequest,
)
from yo.schemas.responses.expenses import (
    ExpenseAttachmentResponse,
    ExpenseResponse,
)
from yo.services.expenses import (
    ExpenseService,
    can_view_expense,
    expense_employee,
    require_expense_admin,
    require_pending_owner,
)

router = APIRouter(prefix="/expenses", tags=["Expenses"])


@router.get("", response_model=SuccessResponse[list[ExpenseResponse]])
async def list_expenses(session: DatabaseSession, current_user: CurrentUser):
    service = ExpenseService(session)
    if current_user.role and current_user.role.name == "Super Admin":
        data = await service.list_expenses()
    else:
        employee = await EmployeeRepository(session).get_active_employee_for_user(
            current_user.id,
        )
        if employee is None:
            raise HTTPException(
                status_code=403,
                detail="An active employee profile is required to view expenses.",
            )
        data = await service.list_expenses(employee.id)
    return SuccessResponse(data=data)


@router.post("", response_model=SuccessResponse[list[ExpenseResponse]])
async def create_expenses(
    payload: ExpenseBatchCreate,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    employee = await EmployeeRepository(session).get_active_employee_for_user(
        current_user.id,
    )
    employee = expense_employee(current_user, employee)
    data = await ExpenseService(session).create_expenses(
        payload,
        employee,
        current_user.id,
    )
    return SuccessResponse(message="Expense requests submitted.", data=data)


@router.get("/{expense_id}", response_model=SuccessResponse[ExpenseResponse])
async def get_expense(
    expense_id: UUID,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    service = ExpenseService(session)
    expense = await service.get_expense(expense_id)
    if expense is None:
        raise HTTPException(status_code=404, detail="Expense request not found.")
    employee = None
    if not (current_user.role and current_user.role.name == "Super Admin"):
        employee = await EmployeeRepository(session).get_active_employee_for_user(
            current_user.id,
        )
    can_view_expense(current_user, employee, expense)
    return SuccessResponse(data=service.serialize(expense))


@router.patch(
    "/{expense_id}/review",
    response_model=SuccessResponse[ExpenseResponse],
)
async def review_expense(
    expense_id: UUID,
    payload: ExpenseReviewRequest,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    require_expense_admin(current_user)
    data = await ExpenseService(session).review(
        expense_id,
        payload,
        current_user.id,
    )
    return SuccessResponse(message=f"Expense {payload.status}.", data=data)


@router.patch(
    "/{expense_id}/payment",
    response_model=SuccessResponse[ExpenseResponse],
)
async def record_expense_payment(
    expense_id: UUID,
    payload: ExpensePaymentRequest,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    require_expense_admin(current_user)
    data = await ExpenseService(session).record_payment(
        expense_id,
        payload,
        current_user.id,
    )
    return SuccessResponse(message="Expense marked as paid.", data=data)


@router.post(
    "/{expense_id}/attachments",
    response_model=SuccessResponse[ExpenseAttachmentResponse],
)
async def upload_expense_attachment(
    expense_id: UUID,
    session: DatabaseSession,
    current_user: CurrentUser,
    file: UploadFile = File(...),
):
    service = ExpenseService(session)
    expense = await service.get_expense(expense_id)
    if expense is None:
        raise HTTPException(status_code=404, detail="Expense request not found.")
    employee = None
    if not (current_user.role and current_user.role.name == "Super Admin"):
        employee = await EmployeeRepository(session).get_active_employee_for_user(
            current_user.id,
        )
    require_pending_owner(current_user, employee, expense)
    data = await service.add_attachment(expense, file, current_user.id)
    return SuccessResponse(message="Receipt uploaded.", data=data)


@router.get("/{expense_id}/attachments/{attachment_id}")
async def get_expense_attachment(
    expense_id: UUID,
    attachment_id: UUID,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    service = ExpenseService(session)
    expense = await service.get_expense(expense_id)
    if expense is None:
        raise HTTPException(status_code=404, detail="Expense request not found.")
    employee = None
    if not (current_user.role and current_user.role.name == "Super Admin"):
        employee = await EmployeeRepository(session).get_active_employee_for_user(
            current_user.id,
        )
    can_view_expense(current_user, employee, expense)
    result = await session.execute(
        select(ExpenseAttachment).where(
            ExpenseAttachment.id == attachment_id,
            ExpenseAttachment.expense_id == expense.id,
        )
    )
    attachment = result.scalar_one_or_none()
    if attachment is None:
        raise HTTPException(status_code=404, detail="Receipt not found.")
    path: Path = service.attachment_path(expense, attachment)
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Uploaded receipt is missing.")
    return FileResponse(path, media_type=attachment.content_type, filename=attachment.name)
