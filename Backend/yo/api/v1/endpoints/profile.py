import logging
from pathlib import Path
from uuid import UUID, uuid4

from fastapi import APIRouter, BackgroundTasks, File, HTTPException, UploadFile
from sqlalchemy import select
from starlette.concurrency import run_in_threadpool

from yo.core.auth.dependencies import CurrentUser
from yo.core.database import DatabaseSession
from yo.core.exceptions import AppException
from yo.core.storage import STORAGE_DIR, read_image
from yo.models.employee import Employee
from yo.repositories.employee import EmployeeRepository
from yo.repositories.employee_experience import EmployeeExperienceRepository
from yo.core.schemas.responses import SuccessResponse
from yo.repositories.user import UserRepository
from yo.schemas.requests.profile import (
    ChangePasswordRequest,
    EmployeeExperienceRequest,
    EmployeeProfileUpdateRequest,
    ProfileUpdateRequest,
)
from yo.schemas.responses.profile import (
    EmployeeExperienceResponse,
    EmployeeProfileResponse,
    ProfileResponse,
)
from yo.services.employee_documents import EMPLOYEE_DOCUMENT_FIELDS, upload_employee_document
from yo.services.profile import EmployeeProfileService, ProfileService

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/profile", tags=["Profile"])


def get_employee_profile_service(session: DatabaseSession) -> EmployeeProfileService:
    return EmployeeProfileService(
        EmployeeRepository(session),
        EmployeeExperienceRepository(session),
    )


@router.get("/employee", response_model=SuccessResponse[EmployeeProfileResponse])
async def get_employee_profile(session: DatabaseSession, current_user: CurrentUser):
    profile = await get_employee_profile_service(session).get_profile(current_user)
    return SuccessResponse(
        message="Employee profile retrieved successfully",
        data=profile,
    )


@router.put("/employee", response_model=SuccessResponse[EmployeeProfileResponse])
async def update_employee_profile(
    payload: EmployeeProfileUpdateRequest,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    profile = await get_employee_profile_service(session).update_profile(current_user, payload)
    return SuccessResponse(
        message="Employee profile updated successfully",
        data=profile,
    )


@router.post(
    "/employee/experiences",
    status_code=201,
    response_model=SuccessResponse[EmployeeExperienceResponse],
)
async def create_employee_experience(
    payload: EmployeeExperienceRequest,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    experience = await get_employee_profile_service(session).create_experience(
        current_user,
        payload,
    )
    return SuccessResponse(
        message="Experience added successfully",
        data=experience,
    )


@router.put(
    "/employee/experiences/{experience_id}",
    response_model=SuccessResponse[EmployeeExperienceResponse],
)
async def update_employee_experience(
    experience_id: UUID,
    payload: EmployeeExperienceRequest,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    experience = await get_employee_profile_service(session).update_experience(
        current_user,
        experience_id,
        payload,
    )
    return SuccessResponse(
        message="Experience updated successfully",
        data=experience,
    )


@router.delete(
    "/employee/experiences/{experience_id}",
    response_model=SuccessResponse[dict[str, str]],
)
async def delete_employee_experience(
    experience_id: UUID,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    await get_employee_profile_service(session).delete_experience(
        current_user,
        experience_id,
    )
    return SuccessResponse(
        message="Experience deleted successfully",
        data={"deleted_id": str(experience_id)},
    )


@router.post(
    "/employee/files/id-proof",
    status_code=201,
    response_model=SuccessResponse[dict[str, str]],
)
async def upload_employee_id_proof(
    session: DatabaseSession,
    current_user: CurrentUser,
    file: UploadFile = File(...),
):
    employee_service = get_employee_profile_service(session)
    employee = await employee_service.get_employee(current_user)
    content = await file.read(20 * 1024 * 1024 + 1)
    if not content or len(content) > 20 * 1024 * 1024:
        raise HTTPException(413, "Choose a non-empty file smaller than 20 MB.")

    suffix = (Path(file.filename or "").suffix or ".bin").lower()
    if len(suffix) > 15 or not suffix[1:].isalnum():
        suffix = ".bin"
    directory = STORAGE_DIR / "teams" / str(current_user.id) / "id-proof"
    filename = f"{uuid4()}{suffix}"
    destination = directory / filename
    path = f"storage/teams/{current_user.id}/id-proof/{filename}"
    await run_in_threadpool(directory.mkdir, parents=True, exist_ok=True)
    await run_in_threadpool(destination.write_bytes, content)

    old_path = employee.id_proof_file
    try:
        await EmployeeRepository(session).update_employee(
            employee,
            {"id_proof_file": path, "updated_by": current_user.id},
        )
    except Exception:
        await run_in_threadpool(destination.unlink, missing_ok=True)
        raise

    if old_path and old_path.startswith("storage/teams/"):
        old_file = (STORAGE_DIR.parent / old_path).resolve()
        employee_storage_root = (STORAGE_DIR / "teams" / str(current_user.id)).resolve()
        if old_file.is_relative_to(employee_storage_root):
            await run_in_threadpool(old_file.unlink, missing_ok=True)

    return SuccessResponse(
        message="Employee ID proof uploaded successfully",
        data={"path": path},
    )


@router.post(
    "/employee/files/{file_type}", status_code=201,
    response_model=SuccessResponse[dict[str, str]],
)
async def upload_profile_document(
    file_type: str, session: DatabaseSession, current_user: CurrentUser,
    background_tasks: BackgroundTasks, file: UploadFile = File(...),
):
    if file_type not in EMPLOYEE_DOCUMENT_FIELDS:
        raise HTTPException(422, "Choose a valid employee document type.")
    employee = await get_employee_profile_service(session).get_employee(current_user)
    repository = EmployeeRepository(session)
    employee = await repository.get_employee(employee.id, for_update=True)
    if employee is None:
        raise HTTPException(404, "Employee profile not found.")
    path = await upload_employee_document(
        repository, employee, file_type, file, current_user.id, background_tasks,
    )
    return SuccessResponse(message="Employee document uploaded successfully", data={"path": path})


async def save_profile_photo(
    session: DatabaseSession,
    current_user: CurrentUser,
    file: UploadFile = File(...),
):
    employee = await session.scalar(
        select(Employee).where(
            Employee.user_id == current_user.id,
            Employee.deleted_at.is_(None),
        )
    )
    content, extension = await read_image(file)
    directory = STORAGE_DIR / "teams" / str(current_user.id) / "profile-photo"
    filename = f"{uuid4()}{extension}"
    destination = directory / filename
    photo_path = f"storage/teams/{current_user.id}/profile-photo/{filename}"
    await run_in_threadpool(directory.mkdir, parents=True, exist_ok=True)
    await run_in_threadpool(destination.write_bytes, content)
    old_photos = {current_user.profile_image, employee.photo if employee is not None else None}
    try:
        current_user.profile_image = photo_path
        if employee is not None:
            employee.photo = photo_path
            employee.updated_by = current_user.id
        await session.flush()
    except Exception:
        await run_in_threadpool(destination.unlink, missing_ok=True)
        raise
    for old_photo in old_photos:
        if not old_photo or not old_photo.startswith(f"storage/teams/{current_user.id}/profile-photo/"):
            continue
        old_file = (STORAGE_DIR.parent / old_photo).resolve()
        if old_file.parent == directory.resolve():
            await run_in_threadpool(old_file.unlink, missing_ok=True)
    return SuccessResponse(
        message="Profile photo updated successfully",
        data={"photo": photo_path},
    )


@router.post("/employee/photo", response_model=SuccessResponse[dict[str, str]])
async def upload_employee_profile_photo(
    session: DatabaseSession,
    current_user: CurrentUser,
    file: UploadFile = File(...),
):
    await get_employee_profile_service(session).get_employee(current_user)
    return await save_profile_photo(session, current_user, file)


@router.post("/photo", response_model=SuccessResponse[dict[str, str]])
async def upload_profile_photo(
    session: DatabaseSession,
    current_user: CurrentUser,
    file: UploadFile = File(...),
):
    return await save_profile_photo(session, current_user, file)


@router.get("", response_model=SuccessResponse[ProfileResponse])
async def get_profile(session: DatabaseSession, current_user: CurrentUser):
    current_user = await UserRepository(session).get_active(user_id=current_user.id)
    return SuccessResponse(
        success=True,
        message="Profile retrieved successfully",
        data=ProfileService.get_profile(current_user),
    )


@router.put("", response_model=SuccessResponse[ProfileResponse])
async def update_profile(
    payload: ProfileUpdateRequest,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    try:
        current_user = await UserRepository(session).get_active(user_id=current_user.id)
        profile = await ProfileService(UserRepository(session)).update_profile(current_user, payload)
        return SuccessResponse(
            success=True,
            message="Profile updated successfully",
            data=profile,
        )
    except AppException:
        raise
    except Exception:
        logger.exception("Failed to update profile")
        raise HTTPException(500, "Failed to update profile.")


@router.post("/change-password", response_model=SuccessResponse[None])
async def change_password(payload: ChangePasswordRequest, session: DatabaseSession, current_user: CurrentUser):
    try:
        await ProfileService(UserRepository(session)).change_password(current_user, payload)
        return SuccessResponse(success=True, message="Password changed successfully", data=None)
    except AppException:
        raise
    except Exception:
        logger.exception("Failed to change password")
        raise HTTPException(500, "Failed to change password.")


@router.post("/employee/change-password", response_model=SuccessResponse[None])
async def change_employee_password(
    payload: ChangePasswordRequest,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    await get_employee_profile_service(session).get_employee(current_user)
    try:
        await ProfileService(UserRepository(session)).change_password(current_user, payload)
        return SuccessResponse(
            success=True,
            message="Password changed successfully",
            data=None,
        )
    except AppException:
        raise
    except Exception:
        logger.exception("Failed to change employee password")
        raise HTTPException(500, "Failed to change password.")

