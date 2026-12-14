import logging
from uuid import uuid4

from fastapi import APIRouter, File, HTTPException, UploadFile
from sqlalchemy import select
from starlette.concurrency import run_in_threadpool

from yo.core.auth.dependencies import CurrentUser
from yo.core.database import DatabaseSession
from yo.core.exceptions import AppException
from yo.core.storage import STORAGE_DIR, read_image
from yo.models.employee import Employee
from yo.repositories.employee import EmployeeRepository
from yo.core.schemas.responses import SuccessResponse
from yo.repositories.user import UserRepository
from yo.schemas.requests.profile import ChangePasswordRequest, ProfileUpdateRequest
from yo.schemas.responses.profile import ProfileResponse
from yo.services.profile import ProfileService

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/profile", tags=["Profile"])


@router.post("/photo", response_model=SuccessResponse[dict[str, str]])
async def upload_profile_photo(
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
    old_photo = current_user.profile_image or (employee.photo if employee is not None else None)
    try:
        current_user.profile_image = photo_path
        if employee is not None:
            await EmployeeRepository(session).update_employee(
                employee,
                {"photo": photo_path, "updated_by": current_user.id},
            )
        await session.flush()
    except Exception:
        await run_in_threadpool(destination.unlink, missing_ok=True)
        raise
    if old_photo and old_photo.startswith(f"storage/teams/{current_user.id}/profile-photo/"):
        old_file = (STORAGE_DIR.parent / old_photo).resolve()
        if old_file.is_relative_to(directory.resolve()):
            await run_in_threadpool(old_file.unlink, missing_ok=True)
    return SuccessResponse(
        message="Profile photo updated successfully",
        data={"photo": photo_path},
    )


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

