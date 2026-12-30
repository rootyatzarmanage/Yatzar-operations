import logging
from pathlib import Path
from uuid import UUID, uuid4

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse
from pydantic import ValidationError
from starlette.concurrency import run_in_threadpool

from yo.core.auth.dependencies import CurrentUser
from yo.core.auth.permissions import (
    can_assign_role,
    require_permission,
    require_workspace_admin,
    is_workspace_admin,
)
from yo.core.database.dependencies import DatabaseSession
from yo.core.exceptions import AppException
from yo.core.storage import STORAGE_DIR
from yo.core.schemas.responses import SuccessResponse
from yo.repositories.employee import EmployeeRepository
from yo.repositories.user import UserRepository
from yo.schemas.requests.employee import (
    EmployeeCreateRequest,
    EmployeeDraftRequest,
    EmployeeUpdateRequest,
)
from yo.schemas.responses.employee import (
    EmployeeCodeResponse,
    EmployeeListResponse,
    EmployeeResponse,
    EmployeeTimelineEventResponse,
)
from yo.services.employee import EmployeeService
from yo.services.employee_documents import (
    EMPLOYEE_DOCUMENT_FIELDS, employee_document_path, upload_employee_document,
)
from yo.services.role import RoleService

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/employees", tags=["Employees"])

FILE_FIELDS = {
    "profile-photo": "photo",
    "resume": "resume_file",
    "offerletter": "offer_letter_file",
    "id-proof": "id_proof_file",
}


def get_service(session: DatabaseSession) -> EmployeeService:
    return EmployeeService(EmployeeRepository(session))


async def employee_data(result, current_user, session):
    current_user = await UserRepository(session).get_active(user_id=current_user.id)
    data = (EmployeeListResponse.model_validate(result) if isinstance(result, dict)
            else EmployeeResponse.model_validate(result))
    if not is_workspace_admin(current_user):
        allowed = {
            workspace.id for workspace in current_user.workspaces
            if workspace.deleted_at is None and workspace.status == "Enabled"
        }
        items = data.items if isinstance(data, EmployeeListResponse) else [data]
        for item in items:
            item.workspaces = [workspace for workspace in item.workspaces if workspace.id in allowed]
            item.smtp_mailer = None
            item.smtp_host = None
            item.smtp_port = None
            item.smtp_username = None
            item.smtp_encryption = None
            item.smtp_from_address = None
            item.smtp_from_name = None
            item.smtp_status = None
            item.has_smtp_password = False
    return data


@router.get("/codes", response_model=SuccessResponse[EmployeeCodeResponse], dependencies=[Depends(require_permission("teams", "view"))])
async def get_employee_codes(session: DatabaseSession, current_user: CurrentUser):
    try:
        codes = await get_service(session).get_employee_codes()
        return SuccessResponse(
            success=True, message="Employee codes retrieved successfully",
            data=EmployeeCodeResponse(employee_codes=codes),
        )
    except HTTPException:
        raise
    except Exception:
        logger.exception("Failed to retrieve employee codes")
        raise HTTPException(status_code=500, detail="Failed to retrieve employee codes")


@router.get("/drafts", response_model=SuccessResponse[EmployeeResponse | EmployeeListResponse], dependencies=[Depends(require_permission("teams", "view"))])
async def get_employee_drafts(
    session: DatabaseSession,
    current_user: CurrentUser,
    employee_id: UUID | None = Query(default=None),
    employee_code: str | None = Query(default=None),
    search: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    per_page: int = Query(default=5, ge=1, le=100),
):
    try:
        result = await get_service(session).get_drafts(
            employee_id=employee_id, employee_code=employee_code,
            search=search, page=page, per_page=per_page,
        )
        if employee_id is not None or employee_code is not None:
            data = await employee_data(result, current_user, session)
            message = "Employee draft retrieved successfully"
        else:
            data = await employee_data(result, current_user, session)
            message = "Employee drafts retrieved successfully"
        return SuccessResponse(success=True, message=message, data=data)
    except HTTPException:
        raise
    except Exception:
        logger.exception("Failed to retrieve employee drafts")
        raise HTTPException(status_code=500, detail="Failed to retrieve employee drafts")


@router.post("/draft", status_code=status.HTTP_201_CREATED, response_model=SuccessResponse[EmployeeResponse], dependencies=[Depends(require_permission("teams", "create"))])
async def create_employee_draft(
    request: EmployeeDraftRequest, session: DatabaseSession, current_user: CurrentUser,
):
    if not is_workspace_admin(current_user) and request.model_fields_set & EmployeeService.SMTP_FIELDS:
        raise HTTPException(403, "Only administrators can configure employee mail settings.")
    if request.workspace_ids and not is_workspace_admin(current_user):
        raise HTTPException(403, "Only administrators can assign workspaces.")
    try:
        employee = await get_service(session).create_draft(request, current_user.id)
        return SuccessResponse(
            success=True, message="Employee draft saved successfully",
            data=await employee_data(employee, current_user, session),
        )
    except HTTPException:
        raise
    except Exception:
        logger.exception("Failed to create employee draft")
        raise HTTPException(status_code=500, detail="Failed to create employee draft")


@router.post("", status_code=status.HTTP_201_CREATED, response_model=SuccessResponse[EmployeeResponse], dependencies=[Depends(require_permission("teams", "create")), Depends(require_workspace_admin)])
async def create_employee(
    request: EmployeeCreateRequest, session: DatabaseSession, current_user: CurrentUser,
):
    if not can_assign_role(current_user, request.role):
        raise HTTPException(403, "Only a Super Admin can assign the Super Admin role.")
    try:
        employee = await get_service(session).create_employee(request, current_user.id)
        return SuccessResponse(
            success=True, message="Employee created successfully",
            data=await employee_data(employee, current_user, session),
        )
    except HTTPException:
        raise
    except Exception:
        logger.exception("Failed to create employee")
        raise HTTPException(status_code=500, detail="Failed to create employee")


@router.get("", response_model=SuccessResponse[EmployeeResponse | EmployeeListResponse], dependencies=[Depends(require_permission("teams", "view"))])
async def get_employees(
    session: DatabaseSession,
    current_user: CurrentUser,
    employee_id: UUID | None = Query(default=None),
    employee_code: str | None = Query(default=None),
    search: str | None = Query(default=None),
    status: int | None = Query(default=None, ge=0, le=1),
    page: int = Query(default=1, ge=1),
    per_page: int = Query(default=5, ge=1, le=100),
):
    try:
        service = get_service(session)
        if employee_id is not None or employee_code is not None:
            employee = await service.get_employee(
                employee_id=employee_id, employee_code=employee_code, status=status,
            )
            data = await employee_data(employee, current_user, session)
            message = "Employee retrieved successfully"
        else:
            result = await service.list_employees(
                search=search, status=status, page=page, per_page=per_page,
            )
            data = await employee_data(result, current_user, session)
            message = "Employees retrieved successfully"
        return SuccessResponse(success=True, message=message, data=data)
    except HTTPException:
        raise
    except Exception:
        logger.exception("Failed to retrieve employees")
        raise HTTPException(status_code=500, detail="Failed to retrieve employees")


@router.get(
    "/{employee_id}/timeline",
    response_model=SuccessResponse[list[EmployeeTimelineEventResponse]],
    dependencies=[Depends(require_permission("teams", "view"))],
)
async def get_employee_timeline(employee_id: UUID, session: DatabaseSession):
    events = await get_service(session).get_timeline(employee_id)
    return SuccessResponse(data=events, message="Employee timeline retrieved successfully")


def check_employee_update_access(request: EmployeeUpdateRequest, current_user: CurrentUser):
    if (
        "role" in request.model_fields_set
        and request.role is not None
        and not can_assign_role(current_user, request.role)
    ):
        raise HTTPException(403, "Only a Super Admin can assign the Super Admin role.")
    if not is_workspace_admin(current_user) and (
        request.model_fields_set & (EmployeeService.ACCOUNT_FIELDS | EmployeeService.SMTP_FIELDS | {"workspace_ids"})
    ):
        raise HTTPException(403, "Only administrators can change accounts, mail settings, or workspace assignments.")


@router.put("/{employee_id}", response_model=SuccessResponse[EmployeeResponse], dependencies=[Depends(require_permission("teams", "update"))])
async def update_employee(
    employee_id: UUID, request: EmployeeUpdateRequest,
    session: DatabaseSession, current_user: CurrentUser,
):
    check_employee_update_access(request, current_user)
    try:
        employee = await get_service(session).update_employee(employee_id, request, current_user.id)
        return SuccessResponse(
            success=True, message="Employee updated successfully",
            data=await employee_data(employee, current_user, session),
        )
    except HTTPException:
        raise
    except Exception:
        logger.exception("Failed to update employee")
        raise HTTPException(status_code=500, detail="Failed to update employee")


@router.put("/{employee_id}/save", response_model=SuccessResponse[EmployeeResponse], dependencies=[Depends(require_permission("teams", "update")), Depends(require_workspace_admin)])
async def save_employee_draft(
    employee_id: UUID, request: EmployeeCreateRequest,
    session: DatabaseSession, current_user: CurrentUser,
):
    if not can_assign_role(current_user, request.role):
        raise HTTPException(403, "Only a Super Admin can assign the Super Admin role.")
    try:
        employee = await get_service(session).save_draft(employee_id, request, current_user.id)
        return SuccessResponse(
            success=True, message="Employee draft saved as employee successfully",
            data=await employee_data(employee, current_user, session),
        )
    except HTTPException:
        raise
    except Exception:
        logger.exception("Failed to save employee draft")
        raise HTTPException(status_code=500, detail="Failed to save employee draft")


@router.post("/submit", response_model=SuccessResponse[EmployeeResponse])
async def submit_employee_record(
    session: DatabaseSession, current_user: CurrentUser, background_tasks: BackgroundTasks,
    details: str = Form(...), employee_id: UUID | None = Form(default=None),
    aadhar_card: UploadFile | None = File(default=None),
    pan_card: UploadFile | None = File(default=None),
    highest_qualification: UploadFile | None = File(default=None),
    other_document: UploadFile | None = File(default=None),
    experience: UploadFile | None = File(default=None),
):
    repository = EmployeeRepository(session)
    service = EmployeeService(repository)
    roles = RoleService(session)
    employee = await service.get_employee(employee_id=employee_id, for_update=True) if employee_id else None
    is_existing_employee = employee is not None and employee.status == 1
    schema = EmployeeUpdateRequest if is_existing_employee else EmployeeCreateRequest
    try:
        payload = schema.model_validate_json(details)
    except ValidationError as exc:
        raise HTTPException(422, detail=[
            {"loc": ["body", *error["loc"]], "msg": error["msg"]}
            for error in exc.errors(include_input=False)
        ]) from exc

    if isinstance(payload, EmployeeUpdateRequest):
        await roles.check_permission(current_user, "teams", "update")
        check_employee_update_access(payload, current_user)
    else:
        await require_workspace_admin(current_user)
        if employee is None:
            await roles.check_permission(current_user, "teams", "create")
        else:
            try:
                await roles.check_permission(current_user, "teams", "update")
            except AppException:
                if employee.created_by != current_user.id:
                    raise
                await roles.check_permission(current_user, "teams", "create")
        if not can_assign_role(current_user, payload.role):
            raise HTTPException(403, "Only a Super Admin can assign the Super Admin role.")

    uploads = {
        "aadhar-card": aadhar_card,
        "pan-card": pan_card,
        "highest-qualification": highest_qualification,
        "other-document": other_document,
        "experience": experience if payload.has_experience else None,
    }
    written_files = []
    try:
        if employee is None:
            employee = await service.create_employee(payload, current_user.id)
        for document_type, file in uploads.items():
            if file is not None:
                path = await upload_employee_document(
                    repository, employee, document_type, file, current_user.id, background_tasks,
                )
                written_files.append(STORAGE_DIR.parent / path)

        if isinstance(payload, EmployeeUpdateRequest):
            employee = await service.update_employee(employee.id, payload, current_user.id)
        elif employee_id:
            employee = await service.save_draft(employee.id, payload, current_user.id)
        else:
            service.validate_completed_record(employee, {
                "confirm_account_number": payload.confirm_account_number,
            })
        data = await employee_data(employee, current_user, session)
    except Exception:
        for path in written_files:
            await run_in_threadpool(path.unlink, missing_ok=True)
        raise

    return SuccessResponse(message="Employee record saved successfully", data=data)


@router.post("/{employee_id}/files/{file_type}", status_code=status.HTTP_201_CREATED)
async def upload_employee_file(
    employee_id: UUID, file_type: str, session: DatabaseSession,
    current_user: CurrentUser, background_tasks: BackgroundTasks, file: UploadFile = File(...),
):
    field_name = FILE_FIELDS.get(file_type) or EMPLOYEE_DOCUMENT_FIELDS.get(file_type)
    if field_name is None:
        raise HTTPException(422, "Choose a valid employee document type.")
    employee = await get_service(session).get_employee(employee_id=employee_id, for_update=True)
    roles = RoleService(session)
    if employee.status == 0:
        await roles.check_permission(current_user, "teams", "create")
    else:
        try:
            await roles.check_permission(current_user, "teams", "update")
        except AppException:
            if employee.created_by != current_user.id:
                raise
            await roles.check_permission(current_user, "teams", "create")
    if file_type in EMPLOYEE_DOCUMENT_FIELDS:
        path = await upload_employee_document(
            EmployeeRepository(session), employee, file_type, file, current_user.id, background_tasks,
        )
        return SuccessResponse(message="Employee file uploaded successfully", data={"path": path})
    content = await file.read(20 * 1024 * 1024 + 1)
    if not content or len(content) > 20 * 1024 * 1024:
        raise HTTPException(413, "Choose a non-empty file smaller than 20 MB.")
    suffix = Path(file.filename or "").suffix.lower()
    if not suffix or len(suffix) > 15 or not suffix[1:].isalnum():
        suffix = ".bin"
    directory_id = employee.user_id or employee.id
    destination = STORAGE_DIR / "teams" / str(directory_id) / file_type
    filename = f"{uuid4()}{suffix}"
    path = f"storage/teams/{directory_id}/{file_type}/{filename}"
    await run_in_threadpool(destination.mkdir, parents=True, exist_ok=True)
    await run_in_threadpool((destination / filename).write_bytes, content)
    old_path = getattr(employee, field_name)
    avatar_path = employee.user.profile_image if employee.user else None
    update_avatar = field_name == "photo" and employee.user is not None
    try:
        employee = await EmployeeRepository(session).update_employee(
            employee, {field_name: path, "updated_by": current_user.id},
            {"profile_image": path} if update_avatar else None,
        )
    except Exception:
        await run_in_threadpool((destination / filename).unlink, missing_ok=True)
        raise
    replaced_paths = {old_path, avatar_path} if update_avatar else {old_path} - {avatar_path}
    for replaced_path in replaced_paths:
        if not replaced_path or not replaced_path.startswith(f"storage/teams/{directory_id}/{file_type}/"):
            continue
        old_file = (STORAGE_DIR.parent / replaced_path).resolve()
        if old_file.parent == destination.resolve():
            await run_in_threadpool(old_file.unlink, missing_ok=True)
    return SuccessResponse(success=True, message="Employee file uploaded successfully", data={"path": path})


@router.get("/{employee_id}/files/{file_type}", response_class=FileResponse)
async def download_employee_document(
    employee_id: UUID, file_type: str, session: DatabaseSession, current_user: CurrentUser,
):
    employee = await get_service(session).get_employee(employee_id=employee_id)
    if employee.user_id != current_user.id:
        await RoleService(session).check_permission(current_user, "teams", "view")
    destination = employee_document_path(employee, file_type)
    if destination is None:
        raise HTTPException(404, "Employee document not found.")
    return FileResponse(
        destination,
        filename=f"{file_type}{destination.suffix}",
        media_type="application/octet-stream",
        headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"},
    )


@router.delete("/{employee_id}", response_model=SuccessResponse[dict[str, str]], dependencies=[Depends(require_permission("teams", "delete"))])
async def delete_employee(
    employee_id: UUID, session: DatabaseSession, current_user: CurrentUser,
):
    try:
        await get_service(session).delete_employee(employee_id, current_user.id)
        return SuccessResponse(
            success=True, message="Employee deleted successfully",
            data={"deleted_id": str(employee_id)},
        )
    except HTTPException:
        raise
    except Exception:
        logger.exception("Failed to delete employee")
        raise HTTPException(status_code=500, detail="Failed to delete employee")
