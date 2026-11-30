from fastapi import APIRouter, HTTPException
from sqlalchemy import select

from yo.core.database import DatabaseSession
from yo.core.auth.dependencies import CurrentUser
from yo.core.schemas.responses import SuccessResponse
from yo.models.control_panel import (
    DEFAULT_EMAIL_SUMMARY_SUBJECT,
    DEFAULT_EMAIL_SUMMARY_TEMPLATE,
    EmailNotificationSettings,
    utcnow,
)
from yo.schemas.requests.control_panel import EmailNotificationSettingsRequest

router = APIRouter(prefix="/control-panel", tags=["Control Panel"])


def require_super_admin(current_user: CurrentUser):
    if not current_user.role or current_user.role.name != "Super Admin":
        raise HTTPException(status_code=403, detail="Super Admin role required")


@router.get("/email-notifications", response_model=SuccessResponse[EmailNotificationSettingsRequest])
async def get_email_notification_settings(session: DatabaseSession, current_user: CurrentUser):
    require_super_admin(current_user)
    rows = list(await session.scalars(select(EmailNotificationSettings).where(
        EmailNotificationSettings.deleted_at.is_(None),
    ).order_by(EmailNotificationSettings.email.asc())))
    template = next((row for row in rows if row.recipient_type == "template"), None)
    return SuccessResponse(data={
        "to_emails": [row.email for row in rows if row.recipient_type == "to" and row.email],
        "cc_emails": [row.email for row in rows if row.recipient_type == "cc" and row.email],
        "summary_subject": (template.summary_subject if template else None) or DEFAULT_EMAIL_SUMMARY_SUBJECT,
        "summary_template": (template.summary_template if template else None) or DEFAULT_EMAIL_SUMMARY_TEMPLATE,
    })


@router.put("/email-notifications", response_model=SuccessResponse[EmailNotificationSettingsRequest])
async def save_email_notification_settings(
    payload: EmailNotificationSettingsRequest,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    require_super_admin(current_user)
    now = utcnow()
    rows = list(await session.scalars(select(EmailNotificationSettings).with_for_update()))
    requested = {
        ("to", email) for email in payload.to_emails
    } | {
        ("cc", email) for email in payload.cc_emails
    }
    requested.add(("template", None))
    existing = {(row.recipient_type, row.email): row for row in rows}
    for key in requested:
        row = existing.get(key)
        if row is None:
            row = EmailNotificationSettings(
                email=key[1], recipient_type=key[0], configured_at=now,
                created_by=current_user.id, updated_by=current_user.id,
            )
            session.add(row)
        else:
            row.deleted_at = None
            row.deleted_by = None
            row.configured_at = now
            row.updated_at = now
            row.updated_by = current_user.id
        if key[0] == "template":
            row.summary_subject = payload.summary_subject
            row.summary_template = payload.summary_template
    for key, row in existing.items():
        if key not in requested and row.deleted_at is None:
            row.deleted_at = now
            row.deleted_by = current_user.id
            row.updated_at = now
            row.updated_by = current_user.id

    await session.flush()
    return SuccessResponse(message="Email notification settings saved", data=payload)
