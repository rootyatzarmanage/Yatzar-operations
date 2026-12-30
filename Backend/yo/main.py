from contextlib import asynccontextmanager
import asyncio
import logging
import re
from uuid import UUID
 
from yo.core.logging_config import configure_logging
 
configure_logging()
logger = logging.getLogger(__name__)
 
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
 
from yo.api.v1.router import api_v1_router
from yo.core.config import settings
from yo.core.database import engine
from yo.core.exceptions import AppException
from yo.core.storage import STORAGE_DIR
from yo.core.schemas.responses import ErrorResponse
from fastapi.responses import FileResponse
from yo.core.auth.dependencies import CurrentUser
from yo.core.database import DatabaseSession
from yo.models.contact import Contact
from yo.models.employee import Employee
from yo.models.user import User
from yo.repositories.contact import ContactRepository
from yo.repositories.workspace import WorkspaceRepository
from yo.services.role import RoleService
from sqlalchemy import select
from yo.core.secret_box import warn_secret_fallbacks
from yo.services.calendar_mail import warn_rsvp_secret_fallback
import logging
 
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
 
 
@asynccontextmanager
async def lifespan(application: FastAPI):
    logger.info("Starting %s", settings.PROJECT_NAME)
    warn_secret_fallbacks()
    warn_rsvp_secret_fallback()
    from yo.services.attendance_worker import run_attendance_worker

    attendance_stop = asyncio.Event()
    attendance_task = asyncio.create_task(run_attendance_worker(attendance_stop), name="attendance-worker")
    worker_stop = None
    worker_task = None
    if settings.MAIL_WORKER_ENABLED:
        from yo.services.mail_worker import run_mail_worker

        worker_stop = asyncio.Event()
        worker_task = asyncio.create_task(run_mail_worker(worker_stop), name="mail-worker")
        logger.info("Mail worker started inside the web process")
    try:
        yield
    finally:
        attendance_stop.set()
        await attendance_task
        if worker_task is not None:
            worker_stop.set()
            await worker_task
            logger.info("Mail worker stopped")
        await engine.dispose()
        logger.info("Stopped %s", settings.PROJECT_NAME)
 
 
app = FastAPI(
    title=settings.PROJECT_NAME,
    version="1.0.0",
    description="YO FastAPI backend",
    lifespan=lifespan,
)
STORAGE_DIR.mkdir(parents=True, exist_ok=True)
 
@app.get("/storage/teams/{owner_id}/uploads/{filename}", include_in_schema=False)
async def public_email_image(owner_id: UUID, filename: str):
    if not re.fullmatch(r"image-[0-9a-fA-F-]{36}\.(jpg|png|gif|webp)", filename):
        raise AppException("Image not found.", 404)
    directory = (STORAGE_DIR / "teams" / str(owner_id) / "uploads").resolve()
    destination = (directory / filename).resolve()
    if not destination.is_relative_to(directory) or not destination.is_file():
        raise AppException("Image not found.", 404)
    return FileResponse(destination, headers={"Cache-Control": "public, max-age=31536000, immutable"})

@app.get("/storage/teams/{owner_id}/profile-photo/{filename}", include_in_schema=False)
async def public_employee_profile_photo(owner_id: UUID, filename: str, session: DatabaseSession):
    if not re.fullmatch(r"[0-9a-fA-F-]{36}\.(jpg|jpeg|png|gif|webp)", filename):
        raise AppException("Image not found.", 404)
    relative_path = f"storage/teams/{owner_id}/profile-photo/{filename}"
    user = await session.scalar(select(User.id).where(
        User.id == owner_id,
        User.profile_image == relative_path,
        User.deleted_at.is_(None),
    ).limit(1))
    employee = await session.scalar(select(Employee.id).where(
        Employee.photo == relative_path,
        Employee.deleted_at.is_(None),
    ).limit(1))
    directory = (STORAGE_DIR / "teams" / str(owner_id) / "profile-photo").resolve()
    destination = (directory / filename).resolve()
    if (user is None and employee is None) or not destination.is_relative_to(directory) or not destination.is_file():
        raise AppException("Image not found.", 404)
    return FileResponse(destination, headers={"Cache-Control": "private, no-store"})
 
@app.get("/storage/workspaces/{workspace_id}/{filename}", include_in_schema=False)
async def public_workspace_image(workspace_id: UUID, filename: str):
    if not (
        re.fullmatch(r"workspace_image_[0-9a-fA-F]{32}\.(jpg|jpeg|png|gif|webp)", filename)
        or re.fullmatch(r"image-[0-9a-fA-F-]{36}\.(jpg|png|gif|webp)", filename)
    ):
        raise AppException("Image not found.", 404)
    directory = (STORAGE_DIR / "workspaces" / str(workspace_id)).resolve()
    destination = (directory / filename).resolve()
    if not destination.is_relative_to(directory) or not destination.is_file():
        raise AppException("Image not found.", 404)
    return FileResponse(destination, headers={"Cache-Control": "public, max-age=3600"})
 
@app.get("/storage/workspaces/{file_path:path}", include_in_schema=False)
async def contact_image(file_path: str, session: DatabaseSession, current_user: CurrentUser):
    destination = (STORAGE_DIR / file_path).resolve()
    if not destination.is_relative_to(STORAGE_DIR.resolve()) or not destination.is_file():
        raise AppException("Image not found.", 404)
    allowed = await session.scalar(select(Contact.id).where(
        Contact.photo == f"storage/{file_path}", Contact.deleted_at.is_(None),
        ContactRepository.access_condition(current_user.id),
    ).limit(1))
    if allowed is None:
        workspace_id = await WorkspaceRepository(session).get_id_by_image(
            f"storage/{file_path}", current_user.id,
        )
        if workspace_id is not None:
            await RoleService(session).check_permission(current_user, "workspace", "view")
        else:
            employee_file = f"storage/{file_path}"
            employee_result = await session.execute(select(Employee.id, Employee.user_id).where(
                Employee.deleted_at.is_(None),
                (Employee.photo == employee_file)
                | (Employee.resume_file == employee_file)
                | (Employee.offer_letter_file == employee_file)
                | (Employee.id_proof_file == employee_file),
            ).limit(1))
            employee = employee_result.first()
            if employee is None:
                raise AppException("Image not found.", 404)
            if employee.user_id != current_user.id:
                await RoleService(session).check_permission(current_user, "teams", "view")
    return FileResponse(destination, headers={"Cache-Control": "private, no-store"})
 
 
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in settings.FRONTEND_ORIGINS.split(",") if origin.strip()],
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Session-Token"],
)
 
 
@app.exception_handler(AppException)
async def app_exception_handler(request: Request, exception: AppException):
    return JSONResponse(
        status_code=exception.status_code,
        content=ErrorResponse(
            message=exception.message,
            errors=exception.errors,
        ).model_dump(),
        headers=exception.headers,
    )
 
 
app.include_router(api_v1_router, prefix=settings.API_V1_PREFIX)
 
 
@app.get("/", tags=["Health"])
async def root():
    return {
        "project": settings.PROJECT_NAME,
        "docs": "/docs",
        "health": "ok",
        "api_v1": settings.API_V1_PREFIX,
    }
