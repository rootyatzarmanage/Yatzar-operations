from uuid import UUID

from fastapi import APIRouter, HTTPException, Query

from yo.core.auth.dependencies import CurrentUser
from yo.core.database import DatabaseSession
from yo.core.schemas.responses import SuccessResponse
from yo.schemas.requests.payroll import (
    PayrollBulkStatusRequest,
    PayrollProfileRequest,
    PayrollRecordPaymentRequest,
    PayrollRunRequest,
)
from yo.schemas.responses.payroll import (
    PayrollEmployeeMonthResponse,
    PayrollEmployeeResponse,
    PayrollPaymentItemResponse,
    PayrollProfileResponse,
    PayrollRunResponse,
)
from yo.services.payroll import PayrollService

router = APIRouter(prefix="/payroll", tags=["Payroll"])


def require_super_admin(current_user: CurrentUser) -> None:
    if not current_user.role or current_user.role.name != "Super Admin":
        raise HTTPException(status_code=403, detail="Super Admin role required")


@router.get(
    "/employees",
    response_model=SuccessResponse[list[PayrollEmployeeResponse]],
)
async def list_payroll_employees(
    session: DatabaseSession,
    current_user: CurrentUser,
):
    require_super_admin(current_user)
    data = await PayrollService(session).list_employees()
    return SuccessResponse(data=data)


@router.get(
    "/employees/{employee_id}/month",
    response_model=SuccessResponse[PayrollEmployeeMonthResponse],
)
async def get_payroll_employee_month(
    employee_id: UUID,
    session: DatabaseSession,
    current_user: CurrentUser,
    payroll_month: str = Query(
        ...,
        pattern=r"^(19|20|21)\d{2}-(0[1-9]|1[0-2])$",
    ),
):
    require_super_admin(current_user)
    data = await PayrollService(session).get_employee_month(
        employee_id,
        payroll_month,
    )
    return SuccessResponse(data=data)


@router.get(
    "/employees/{employee_id}/profile",
    response_model=SuccessResponse[PayrollProfileResponse],
)
async def get_payroll_profile(
    employee_id: UUID,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    require_super_admin(current_user)
    data = await PayrollService(session).get_profile(employee_id)
    return SuccessResponse(data=data)


@router.put(
    "/employees/{employee_id}/profile",
    response_model=SuccessResponse[PayrollProfileResponse],
)
async def save_payroll_profile(
    employee_id: UUID,
    payload: PayrollProfileRequest,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    require_super_admin(current_user)
    data = await PayrollService(session).save_profile(
        employee_id,
        payload,
        actor_id=current_user.id,
    )
    return SuccessResponse(message="Payroll profile saved", data=data)


@router.post(
    "/employees/{employee_id}/runs",
    response_model=SuccessResponse[PayrollRunResponse],
)
async def save_payroll_run(
    employee_id: UUID,
    payload: PayrollRunRequest,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    require_super_admin(current_user)
    data = await PayrollService(session).save_run(
        employee_id,
        payload,
        actor_id=current_user.id,
    )
    return SuccessResponse(message="Payroll run saved", data=data)


@router.get(
    "/month",
    response_model=SuccessResponse[list[PayrollEmployeeMonthResponse]],
)
async def get_payroll_month_overview(
    session: DatabaseSession,
    current_user: CurrentUser,
    payroll_month: str = Query(
        ...,
        pattern=r"^(19|20|21)\d{2}-(0[1-9]|1[0-2])$",
    ),
):
    require_super_admin(current_user)
    data = await PayrollService(session).get_month_overview(payroll_month)
    return SuccessResponse(data=data)


@router.post(
    "/runs/bulk-status",
    response_model=SuccessResponse[list[PayrollRunResponse]],
)
async def bulk_update_payroll_status(
    payload: PayrollBulkStatusRequest,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    require_super_admin(current_user)
    data = await PayrollService(session).bulk_update_status(
        payload,
        actor_id=current_user.id,
    )
    return SuccessResponse(message="Payroll runs updated", data=data)


@router.get(
    "/payments",
    response_model=SuccessResponse[list[PayrollPaymentItemResponse]],
)
async def list_payroll_payments(
    session: DatabaseSession,
    current_user: CurrentUser,
    payroll_month: str = Query(
        ...,
        pattern=r"^(19|20|21)\d{2}-(0[1-9]|1[0-2])$",
    ),
):
    require_super_admin(current_user)
    data = await PayrollService(session).list_payments(payroll_month)
    return SuccessResponse(data=data)


@router.post(
    "/runs/{run_id}/record-payment",
    response_model=SuccessResponse[PayrollRunResponse],
)
async def record_payroll_payment(
    run_id: UUID,
    payload: PayrollRecordPaymentRequest,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    require_super_admin(current_user)
    data = await PayrollService(session).record_payment(
        run_id,
        payload,
        actor_id=current_user.id,
    )
    return SuccessResponse(message="Payment recorded", data=data)
