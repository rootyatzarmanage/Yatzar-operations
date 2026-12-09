from uuid import UUID

from fastapi import APIRouter, Depends, Query, status

from yo.core.auth.permissions import require_permission
from yo.core.auth.dependencies import CurrentUser
from yo.core.database.dependencies import DatabaseSession
from yo.core.schemas.responses import SuccessResponse
from yo.repositories.task import TaskRepository
from yo.schemas.requests.task import (
    TaskCreateRequest,
    TaskReallocationRequest,
    TaskUpdateRequest,
)
from yo.schemas.responses.task import TaskResponse
from yo.services.task import TaskService
from yo.models.user import User
from yo.schemas.requests.activity_workflow import TaskAssigneeUpdateRequest

router = APIRouter(prefix="/tasks", tags=["Tasks"])


async def task_response(session, task):
    owner = await session.get(User, task.task_owner_id)
    owner_name = (" ".join(part for part in (owner.first_name, owner.last_name) if part).strip() or owner.username) if owner else "Former user"
    reply_user = await session.get(User, task.reply_by) if task.reply_by else None
    reply_user_name = (" ".join(part for part in (reply_user.first_name, reply_user.last_name) if part).strip() or reply_user.username) if reply_user else None
    completed_user = await session.get(User, task.completed_by) if task.completed_by else None
    completed_user_name = (" ".join(part for part in (completed_user.first_name, completed_user.last_name) if part).strip() or completed_user.username) if completed_user else None
    assigned_user = await session.get(User, task.assigned_to) if task.assigned_to else None
    assigned_user_name = (" ".join(part for part in (assigned_user.first_name, assigned_user.last_name) if part).strip() or assigned_user.username) if assigned_user else ("Former user" if task.assigned_to else None)
    return TaskResponse.model_validate({
        **{key: getattr(task, key) for key in TaskResponse.model_fields if hasattr(task, key)},
        "task_owner_name": owner_name,
        "reply_by_name": reply_user_name,
        "completed_by_name": completed_user_name,
        "assigned_to_name": assigned_user_name,
    })


@router.get("/reallocation-options", dependencies=[Depends(require_permission("tasks", "reallocate"))])
async def task_reallocation_options(
    session: DatabaseSession,
    current_user: CurrentUser,
    workspace_id: UUID = Query(...),
):
    service = TaskService(TaskRepository(session, workspace_id), current_user.id)
    return SuccessResponse(data=(await service.reallocation_options(workspace_id)).model_dump())


@router.get("/reallocation-preview", dependencies=[Depends(require_permission("tasks", "reallocate"))])
async def task_reallocation_preview(
    session: DatabaseSession,
    current_user: CurrentUser,
    workspace_id: UUID = Query(...),
    from_user_id: UUID = Query(...),
    to_user_id: UUID = Query(...),
):
    service = TaskService(TaskRepository(session, workspace_id), current_user.id)
    preview = await service.preview_reallocation(workspace_id, from_user_id, to_user_id)
    return SuccessResponse(data=preview.model_dump())


@router.post("/reallocate", dependencies=[Depends(require_permission("tasks", "reallocate"))])
async def reallocate_tasks(
    payload: TaskReallocationRequest,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    service = TaskService(TaskRepository(session, payload.workspace_id), current_user.id)
    result = await service.reallocate_tasks(payload)
    return SuccessResponse(message="Tasks reassigned successfully", data=result.model_dump())


@router.post("", status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_permission("tasks", "create"))])
async def create_task(payload: TaskCreateRequest,session: DatabaseSession,current_user: CurrentUser):
    service = TaskService(TaskRepository(session, payload.workspace_id), current_user.id)
    task = await service.create_task(payload, current_user.id)

    return SuccessResponse(
        success=True,
        message="Task created successfully",
        data=await task_response(session, task),
    )


@router.get("", dependencies=[Depends(require_permission("tasks", "view"))])
async def list_tasks(session: DatabaseSession,current_user: CurrentUser, workspace_id: UUID | None = Query(default=None),search: str | None = Query(default=None),):
    tasks = await TaskService(TaskRepository(session, workspace_id), current_user.id).list_tasks(current_user.id, search)

    return SuccessResponse(
        success=True,
        message="Tasks fetched successfully",
        data=[await task_response(session, task) for task in tasks],
    )


@router.get("/{task_id}", dependencies=[Depends(require_permission("tasks", "view"))])
async def get_task(task_id: UUID,session: DatabaseSession,current_user: CurrentUser, workspace_id: UUID | None = Query(default=None),):
    task = await TaskService(TaskRepository(session, workspace_id), current_user.id).get_task(task_id, current_user.id)

    return SuccessResponse(
        success=True,
        message="Task fetched successfully",
        data=await task_response(session, task),
    )


@router.put("/{task_id}", dependencies=[Depends(require_permission("tasks", "update"))])
async def update_task(task_id: UUID,payload: TaskUpdateRequest,session: DatabaseSession,current_user: CurrentUser, workspace_id: UUID | None = Query(default=None)):
    task = await TaskService(TaskRepository(session, workspace_id), current_user.id).update_task(
        task_id,
        payload,
        current_user.id,
    )

    return SuccessResponse(
        success=True,
        message="Task updated successfully",
        data=await task_response(session, task),
    )


@router.patch("/{task_id}/assignee-update")
async def assignee_update_task(
    task_id: UUID, payload: TaskAssigneeUpdateRequest, session: DatabaseSession,
    current_user: CurrentUser, workspace_id: UUID | None = Query(default=None),
):
    task = await TaskService(TaskRepository(session, workspace_id), current_user.id).assignee_update(
        task_id, payload.status, payload.reply, current_user.id,
    )
    return SuccessResponse(data={"task": await task_response(session, task)})


@router.delete("/{task_id}", dependencies=[Depends(require_permission("tasks", "delete"))])
async def delete_task(task_id: UUID,session: DatabaseSession,current_user: CurrentUser, workspace_id: UUID | None = Query(default=None),):
    await TaskService(TaskRepository(session, workspace_id), current_user.id).delete_task(task_id, current_user.id)

    return SuccessResponse(
        success=True,
        message="Task deleted successfully",
        data=None,
    )
