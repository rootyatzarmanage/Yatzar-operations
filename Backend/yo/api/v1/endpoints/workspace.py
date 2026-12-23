from typing import List
from uuid import UUID

from fastapi import APIRouter, Depends, File, Query, UploadFile, status
from pydantic import BaseModel, EmailStr
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert

from yo.core.database import DatabaseSession
from yo.core.exceptions import AppException
from yo.models.employee import Employee, employee_workspaces
from yo.models.user import User, user_workspaces
from yo.core.auth.dependencies import CurrentUser
from yo.core.auth.permissions import require_permission, require_workspace_admin
from yo.core.schemas.responses import SuccessResponse
from yo.schemas.requests.workspace import (
    WorkspaceCreateRequest,
    WorkspaceUpdateRequest,
)
from yo.schemas.responses.workspace import WorkspaceImageResponse, WorkspaceResponse, WorkspaceTeamResponse
from yo.services.role import RoleService
from yo.services.workspace import WorkspaceService


router = APIRouter(prefix="/workspaces", tags=["Workspaces"])

class WorkspaceTeamAddRequest(BaseModel):
    email: EmailStr

class WorkspaceTeamPermissionsRequest(BaseModel):
    role_id: UUID
    changes: dict[str, dict[str, bool]]


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=SuccessResponse[WorkspaceResponse],
    dependencies=[Depends(require_permission("workspace", "create"))],
)
async def create_workspace(
    request: WorkspaceCreateRequest, session: DatabaseSession, current_user: CurrentUser
) -> SuccessResponse[WorkspaceResponse]:
    workspace = await WorkspaceService(session).create(request)
    # A newly created workspace must remain accessible to its creator.
    await session.execute(user_workspaces.insert().values(
        user_id=current_user.id, workspace_id=workspace.id,
    ))
    return SuccessResponse(
        message="Workspace created successfully",
        data=WorkspaceResponse.model_validate(workspace),
    )


@router.get("", response_model=SuccessResponse[List[WorkspaceResponse]], dependencies=[Depends(require_permission("workspace", "view"))])
async def list_workspaces(
    session: DatabaseSession,
    current_user: CurrentUser,
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> SuccessResponse[List[WorkspaceResponse]]:
    service = WorkspaceService(session)
    workspaces = await service.list_for_user(current_user.id, skip, limit)
    return SuccessResponse(
        message="Workspaces retrieved successfully",
        data=[WorkspaceResponse.model_validate(item) for item in workspaces],
    )


@router.get(
    "/options", response_model=SuccessResponse[List[WorkspaceResponse]],
    dependencies=[Depends(require_workspace_admin)],
)
async def workspace_options(
    session: DatabaseSession, current_user: CurrentUser,
    skip: int = Query(0, ge=0), limit: int = Query(100, ge=1, le=100),
):
    workspaces = await WorkspaceService(session).list_all(skip, limit)
    return SuccessResponse(
        message="Workspace options retrieved successfully",
        data=[WorkspaceResponse.model_validate(item) for item in workspaces],
    )


@router.get("/{workspace_id}/team", response_model=SuccessResponse[WorkspaceTeamResponse])
async def get_workspace_team(
    workspace_id: UUID, session: DatabaseSession, current_user: CurrentUser,
) -> SuccessResponse[WorkspaceTeamResponse]:
    team = await RoleService(session).workspace_team(workspace_id, current_user)
    return SuccessResponse(message="Workspace team retrieved successfully", data=team)


@router.post("/{workspace_id}/team", response_model=SuccessResponse[None])
async def add_workspace_team_member(
    workspace_id: UUID, request: WorkspaceTeamAddRequest, session: DatabaseSession, current_user: CurrentUser,
) -> SuccessResponse[None]:
    await RoleService(session).check_workspace_team_access(workspace_id, current_user, "create")
    user_id = await session.scalar(select(User.id).where(
        func.lower(User.email) == request.email.lower(),
        User.is_active.is_(True),
        User.deleted_at.is_(None),
    ).with_for_update())
    if user_id is None:
        raise AppException("No active account has this sign-in email.", 404)
    await session.execute(insert(user_workspaces).values(
        user_id=user_id, workspace_id=workspace_id,
    ).on_conflict_do_nothing())
    employee_id = await session.scalar(select(Employee.id).where(
        Employee.user_id == user_id, Employee.deleted_at.is_(None),
    ))
    if employee_id is not None:
        await session.execute(insert(employee_workspaces).values(
            employee_id=employee_id, workspace_id=workspace_id,
        ).on_conflict_do_nothing())
    return SuccessResponse(message="Workspace member added", data=None)


@router.delete("/{workspace_id}/team/{user_id}", response_model=SuccessResponse[None])
async def remove_workspace_team_member(
    workspace_id: UUID, user_id: UUID, session: DatabaseSession, current_user: CurrentUser,
) -> SuccessResponse[None]:
    await RoleService(session).check_workspace_team_access(workspace_id, current_user, "delete")
    if user_id == current_user.id:
        raise AppException("You cannot remove your own workspace membership here.", 422)
    await session.execute(select(User.id).where(User.id == user_id).with_for_update())
    await session.execute(user_workspaces.delete().where(
        user_workspaces.c.user_id == user_id, user_workspaces.c.workspace_id == workspace_id,
    ))
    await session.execute(employee_workspaces.delete().where(
        employee_workspaces.c.workspace_id == workspace_id,
        employee_workspaces.c.employee_id.in_(select(Employee.id).where(Employee.user_id == user_id)),
    ))
    return SuccessResponse(message="Workspace member removed", data=None)


@router.patch("/{workspace_id}/team/{user_id}/permissions", response_model=SuccessResponse[None])
async def update_workspace_team_member_permissions(
    workspace_id: UUID, user_id: UUID, request: WorkspaceTeamPermissionsRequest,
    session: DatabaseSession, current_user: CurrentUser,
) -> SuccessResponse[None]:
    await RoleService(session).update_workspace_member_permissions(
        workspace_id, current_user, user_id, request.role_id, request.changes,
    )
    return SuccessResponse(message="Role permissions updated", data=None)


@router.get(
    "/{workspace_id}/image",
    response_model=SuccessResponse[WorkspaceImageResponse],
    dependencies=[Depends(require_permission("workspace", "view"))],
)
async def get_workspace_image(
    workspace_id: UUID,
    session: DatabaseSession,
    current_user: CurrentUser,
) -> SuccessResponse[WorkspaceImageResponse]:
    service = WorkspaceService(session)
    workspace = await service.get_workspace_image(workspace_id, current_user.id)
    return SuccessResponse(
        message="Workspace image retrieved successfully",
        data=WorkspaceImageResponse(workspace_id=workspace.id, image=workspace.image),
    )


@router.post(
    "/{workspace_id}/image",
    response_model=SuccessResponse[WorkspaceImageResponse],
    dependencies=[Depends(require_permission("workspace", "update"))],
)
async def upload_workspace_image(
    workspace_id: UUID,
    session: DatabaseSession,
    current_user: CurrentUser,
    file: UploadFile = File(...),
) -> SuccessResponse[WorkspaceImageResponse]:
    service = WorkspaceService(session)
    workspace = await service.save_workspace_image(workspace_id, file, current_user.id)
    return SuccessResponse(
        message="Workspace image uploaded successfully",
        data=WorkspaceImageResponse(workspace_id=workspace.id, image=workspace.image),
    )


@router.put(
    "/{workspace_id}/image",
    response_model=SuccessResponse[WorkspaceImageResponse],
    dependencies=[Depends(require_permission("workspace", "update"))],
)
async def update_workspace_image(
    workspace_id: UUID,
    session: DatabaseSession,
    current_user: CurrentUser,
    file: UploadFile = File(...),
) -> SuccessResponse[WorkspaceImageResponse]:
    service = WorkspaceService(session)
    workspace = await service.update_workspace_image(workspace_id, file, current_user.id)
    return SuccessResponse(
        message="Workspace image updated successfully",
        data=WorkspaceImageResponse(workspace_id=workspace.id, image=workspace.image),
    )


@router.delete(
    "/{workspace_id}/image",
    response_model=SuccessResponse[None],
    dependencies=[Depends(require_permission("workspace", "update"))],
)
async def delete_workspace_image(
    workspace_id: UUID,
    session: DatabaseSession,
    current_user: CurrentUser,
) -> SuccessResponse[None]:
    service = WorkspaceService(session)
    await service.delete_workspace_image(workspace_id, current_user.id)
    return SuccessResponse(
        message="Workspace image deleted successfully",
        data=None,
    )


@router.get(
    "/{workspace_id}", response_model=SuccessResponse[WorkspaceResponse],
    dependencies=[Depends(require_permission("workspace", "view"))],
)
async def get_workspace(
    workspace_id: UUID, session: DatabaseSession, current_user: CurrentUser
) -> SuccessResponse[WorkspaceResponse]:
    service = WorkspaceService(session)
    await service.ensure_access(current_user.id, workspace_id, include_disabled=True)
    workspace = await service.get_by_id(workspace_id)
    return SuccessResponse(
        message="Workspace retrieved successfully",
        data=WorkspaceResponse.model_validate(workspace),
    )


@router.put(
    "/{workspace_id}", response_model=SuccessResponse[WorkspaceResponse],
    dependencies=[Depends(require_permission("workspace", "update"))],
)
async def update_workspace(
    workspace_id: UUID,
    request: WorkspaceUpdateRequest,
    session: DatabaseSession,
    current_user: CurrentUser,
) -> SuccessResponse[WorkspaceResponse]:
    service = WorkspaceService(session)
    await service.ensure_access(current_user.id, workspace_id, include_disabled=True)
    workspace = await service.update(workspace_id, request)
    return SuccessResponse(
        message="Workspace updated successfully",
        data=WorkspaceResponse.model_validate(workspace),
    )


@router.delete(
    "/{workspace_id}", response_model=SuccessResponse[dict[str, str]],
    dependencies=[Depends(require_permission("workspace", "delete"))],
)
async def delete_workspace(
    workspace_id: UUID, session: DatabaseSession, current_user: CurrentUser
) -> SuccessResponse[dict[str, str]]:
    service = WorkspaceService(session)
    await service.ensure_access(current_user.id, workspace_id, include_disabled=True)
    await service.delete(workspace_id)
    return SuccessResponse(
        message="Workspace deleted successfully",
        data={"deleted_id": str(workspace_id)},
    )
