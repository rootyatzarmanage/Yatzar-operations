from uuid import UUID

from fastapi import APIRouter, HTTPException, Query

from yo.core.auth.dependencies import CurrentUser
from yo.core.database.dependencies import DatabaseSession
from yo.core.schemas.responses import SuccessResponse
from yo.schemas.responses.activity_workflow import NotificationListResponse, NotificationResponse
from yo.services.notifications import NotificationService

router = APIRouter(prefix="/notifications", tags=["Notifications"])


@router.get("", response_model=SuccessResponse[NotificationListResponse])
async def list_notifications(
    session: DatabaseSession, current_user: CurrentUser,
    unread_only: bool = False, page: int = Query(default=1, ge=1),
    per_page: int = Query(default=20, ge=1, le=100),
):
    data = await NotificationService(session).list_for_user(current_user.id, unread_only, page, per_page)
    data["items"] = [NotificationResponse.model_validate(item) for item in data["items"]]
    return SuccessResponse(data=NotificationListResponse(**data))


@router.patch("/{notification_id}/read", response_model=SuccessResponse[NotificationResponse])
async def mark_notification_read(notification_id: UUID, session: DatabaseSession, current_user: CurrentUser):
    item = await NotificationService(session).mark_read(current_user.id, notification_id)
    if item is None:
        raise HTTPException(404, "Notification not found")
    return SuccessResponse(data=NotificationResponse.model_validate(item))
