import logging
from typing import List
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, status

from yo.core.auth.dependencies import CurrentUser
from yo.core.auth.permissions import is_workspace_admin
from yo.core.exceptions import AppException
from yo.core.database.dependencies import DatabaseSession
from yo.core.schemas.responses import SuccessResponse
from yo.schemas.requests.support import (
    DropdownOptionRequest,
)
from yo.schemas.responses.support import (
    DropdownOptionResponse,
)
from yo.services.support import SupportService


logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/support",
    tags=["Support data"],
)


def get_service(session: DatabaseSession) -> SupportService:
    return SupportService(session)


@router.get("/options/{kind}")
async def list_options(
    kind: str,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    try:
        options = await get_service(session).list_options(kind)

        return SuccessResponse(
            success=True,
            message="Options retrieved successfully",
            data=[
                DropdownOptionResponse.model_validate(item)
                for item in options
            ],
        )

    except (HTTPException, AppException):
        raise
    except Exception:
        logger.exception("Failed to retrieve options")
        raise HTTPException(
            status_code=500,
            detail="Failed to retrieve options",
        )


@router.post(
    "/options/{kind}",
    status_code=status.HTTP_201_CREATED,
)
async def create_option(
    kind: str,
    payload: DropdownOptionRequest,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    try:
        option = await get_service(session).create_option(
            kind,
            payload,
        )

        return SuccessResponse(
            success=True,
            message="Option created successfully",
            data=DropdownOptionResponse.model_validate(option),
        )

    except (HTTPException, AppException):
        raise
    except Exception:
        logger.exception("Failed to create option")
        raise HTTPException(
            status_code=500,
            detail="Failed to create option",
        )


@router.put("/options/{option_id}")
async def update_option(
    option_id: UUID,
    payload: DropdownOptionRequest,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    try:
        option = await get_service(session).update_option(
            option_id,
            payload,
        )

        return SuccessResponse(
            success=True,
            message="Option updated successfully",
            data=DropdownOptionResponse.model_validate(option),
        )

    except (HTTPException, AppException):
        raise
    except Exception:
        logger.exception("Failed to update option")
        raise HTTPException(
            status_code=500,
            detail="Failed to update option",
        )


@router.delete("/options/{option_id}")
async def delete_option(
    option_id: UUID,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    try:
        service = get_service(session)
        option = await service.get_option(option_id)
        if option.kind == "skill" and not is_workspace_admin(current_user):
            raise HTTPException(
                status_code=403,
                detail="Only administrators can delete skill options.",
            )
        await service.delete_option(option_id)

        return SuccessResponse(
            success=True,
            message="Option deleted successfully",
            data={
                "deleted_id": str(option_id),
            },
        )

    except (HTTPException, AppException):
        raise
    except Exception:
        logger.exception("Failed to delete option")
        raise HTTPException(
            status_code=500,
            detail="Failed to delete option",
        )


@router.get("/options/{option_id}/usage")
async def get_option_usage(
    option_id: UUID,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    try:
        return SuccessResponse(
            success=True,
            message="Option usage retrieved successfully",
            data=await get_service(session).get_option_usage(option_id),
        )
    except (HTTPException, AppException):
        raise
    except Exception:
        logger.exception("Failed to retrieve option usage")
        raise HTTPException(
            status_code=500,
            detail="Failed to retrieve option usage",
        )
