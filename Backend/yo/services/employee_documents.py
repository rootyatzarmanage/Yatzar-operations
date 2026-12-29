from pathlib import Path
from uuid import UUID, uuid4

from fastapi import BackgroundTasks, HTTPException, UploadFile
from starlette.concurrency import run_in_threadpool

from yo.core.storage import STORAGE_DIR
from yo.models.employee import Employee
from yo.repositories.employee import EmployeeRepository


EMPLOYEE_DOCUMENT_FIELDS = {
    "aadhar-card": "aadhar_card_file",
    "pan-card": "pan_card_file",
    "highest-qualification": "highest_qualification_file",
    "other-document": "other_document_file",
    "experience": "experience_file",
}
REQUIRED_EMPLOYEE_DOCUMENTS = ("aadhar-card", "pan-card", "highest-qualification")


def employee_document_path(employee: Employee, document_type: str) -> Path | None:
    field = EMPLOYEE_DOCUMENT_FIELDS.get(document_type)
    if field is None:
        return None
    stored_path = getattr(employee, field)
    if not stored_path:
        return None
    directory = (STORAGE_DIR / "teams" / str(employee.id) / document_type).resolve()
    destination = (STORAGE_DIR.parent / stored_path).resolve()
    if destination.parent == directory and destination.is_file():
        return destination
    return None


async def upload_employee_document(
    repository: EmployeeRepository, employee: Employee, document_type: str,
    file: UploadFile, user_id: UUID, background_tasks: BackgroundTasks,
) -> str:
    previous_file = employee_document_path(employee, document_type)
    content = await file.read(20 * 1024 * 1024 + 1)
    if not content or len(content) > 20 * 1024 * 1024:
        raise HTTPException(413, "Choose a non-empty file up to 20 MB.")
    suffix = Path(file.filename or "").suffix.lower()
    if not suffix or len(suffix) > 15 or not suffix[1:].isalnum():
        suffix = ".bin"

    # Use the employee ID so files stay in place when a draft gains a user account.
    filename = f"{uuid4()}{suffix}"
    destination = STORAGE_DIR / "teams" / str(employee.id) / document_type / filename
    relative_path = f"storage/teams/{employee.id}/{document_type}/{filename}"
    await run_in_threadpool(destination.parent.mkdir, parents=True, exist_ok=True)
    try:
        await run_in_threadpool(destination.write_bytes, content)
        await repository.update_employee(employee, {
            EMPLOYEE_DOCUMENT_FIELDS[document_type]: relative_path,
            "updated_by": user_id,
        })
    except Exception:
        await run_in_threadpool(destination.unlink, missing_ok=True)
        raise
    if previous_file is not None:
        background_tasks.add_task(previous_file.unlink, missing_ok=True)
    return relative_path
