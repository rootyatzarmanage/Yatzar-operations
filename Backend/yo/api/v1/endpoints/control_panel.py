from fastapi import APIRouter, HTTPException
from sqlalchemy import select

from yo.core.database import DatabaseSession
from yo.core.mail_worker_notify import notify_mail_worker
from yo.core.auth.dependencies import CurrentUser
from yo.core.schemas.responses import SuccessResponse
from yo.models.control_panel import (
    DEFAULT_ACTIVITY_EMAIL_TEMPLATE,
    DEFAULT_TASK_EMAIL_TEMPLATE,
    DEFAULT_EMAIL_SUMMARY_SUBJECT,
    DEFAULT_EMAIL_SUMMARY_TEMPLATE,
    LEGACY_EMAIL_SUMMARY_TEMPLATE,
    EmailNotificationSettings,
    utcnow,
)
from yo.models.activity_notification_recipient import ActivityNotificationRecipient
from yo.schemas.requests.control_panel import EmailNotificationSettingsRequest
from yo.schemas.requests.activity_workflow import ActivityMailSettingsRequest, ActivityNotificationRecipientsRequest
from yo.schemas.responses.activity_workflow import ActivityMailSettingsResponse, ActivityMailSettingResponse, TaskMailSettingResponse, ActivityNotificationRecipientsResponse, ActivityRecipientListsResponse

router = APIRouter(prefix="/control-panel", tags=["Control Panel"])


@router.get("/activity-notification-recipients", response_model=SuccessResponse[ActivityNotificationRecipientsResponse])
async def get_activity_notification_recipients(session: DatabaseSession, current_user: CurrentUser):
    require_super_admin(current_user)
    rows = list(await session.scalars(select(ActivityNotificationRecipient).where(
        ActivityNotificationRecipient.deleted_at.is_(None),
    ).order_by(ActivityNotificationRecipient.activity_type, ActivityNotificationRecipient.recipient_type, ActivityNotificationRecipient.email)))
    result = {}
    for activity_type in ("calls", "meetings", "tasks"):
        activity_rows = [row for row in rows if row.activity_type == activity_type]
        result[activity_type] = ActivityRecipientListsResponse(
            to_emails=[row.email for row in activity_rows if row.recipient_type == "to"],
            cc_emails=[row.email for row in activity_rows if row.recipient_type == "cc"],
        )
    return SuccessResponse(data=ActivityNotificationRecipientsResponse(**result))


@router.put("/activity-notification-recipients", response_model=SuccessResponse[ActivityNotificationRecipientsResponse])
async def save_activity_notification_recipients(
    payload: ActivityNotificationRecipientsRequest,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    require_super_admin(current_user)
    rows = list(await session.scalars(select(ActivityNotificationRecipient).with_for_update()))
    existing = {(row.activity_type, row.recipient_type, row.email): row for row in rows}
    requested = set()
    for activity_type, recipient_lists in payload.model_dump().items():
        for recipient_type, field in (("to", "to_emails"), ("cc", "cc_emails")):
            requested.update((activity_type, recipient_type, email) for email in recipient_lists[field])
    now = utcnow()
    for key in requested:
        row = existing.get(key)
        if row is None:
            row = ActivityNotificationRecipient(
                activity_type=key[0], recipient_type=key[1], email=key[2],
                created_at=now, updated_at=now,
                created_by=current_user.id, updated_by=current_user.id,
            )
            session.add(row)
        else:
            row.deleted_at = None
            row.deleted_by = None
            row.updated_at = now
            row.updated_by = current_user.id
    for key, row in existing.items():
        if key not in requested and row.deleted_at is None:
            row.deleted_at = now
            row.deleted_by = current_user.id
            row.updated_at = now
            row.updated_by = current_user.id
    await session.flush()
    await notify_mail_worker(session)
    return await get_activity_notification_recipients(session, current_user)

LEGACY_ACTIVITY_TEMPLATES = {
    '<h2>{title}</h2><p>{when}</p><p>{details}</p>',
    '<h2>{title}</h2><p>{when}</p><p>{details}</p><p>{location}</p><p><a href="{meeting_link}">Join meeting</a></p>',
}


def activity_template(row, kind: str) -> str:
    value = getattr(row, f"{kind}_template")
    return DEFAULT_ACTIVITY_EMAIL_TEMPLATE if not value or value in LEGACY_ACTIVITY_TEMPLATES else value


@router.get("/activity-mail-settings", response_model=SuccessResponse[ActivityMailSettingsResponse])
async def get_activity_mail_settings(session: DatabaseSession, current_user: CurrentUser):
    require_super_admin(current_user)
    row = await session.scalar(select(EmailNotificationSettings).where(
        EmailNotificationSettings.recipient_type == "template",
        EmailNotificationSettings.deleted_at.is_(None),
    ))
    if row is None:
        raise HTTPException(status_code=503, detail="Email summary settings have not been initialized.")
    return SuccessResponse(data=ActivityMailSettingsResponse(**{
        kind: ActivityMailSettingResponse(
            activity_type=kind,
            enabled=getattr(row, f"{kind}_enabled"),
            lead_minutes=getattr(row, f"{kind}_lead_minutes"),
            at_time_enabled=getattr(row, f"{kind}_at_time_enabled"),
            subject=getattr(row, f"{kind}_subject"),
            template=activity_template(row, kind),
        ) for kind in ("calls", "meetings")
    }, tasks=TaskMailSettingResponse(
        enabled=row.tasks_enabled,
        popup_lead_minutes=row.tasks_popup_lead_minutes,
        subject=row.tasks_subject,
        template=row.tasks_template or DEFAULT_TASK_EMAIL_TEMPLATE,
    )
    ))


@router.put("/activity-mail-settings", response_model=SuccessResponse[ActivityMailSettingsResponse])
async def save_activity_mail_settings(
    payload: ActivityMailSettingsRequest, session: DatabaseSession, current_user: CurrentUser,
):
    require_super_admin(current_user)
    row = await session.scalar(select(EmailNotificationSettings).where(
        EmailNotificationSettings.recipient_type == "template",
        EmailNotificationSettings.deleted_at.is_(None),
    ).with_for_update())
    if row is None:
        raise HTTPException(status_code=503, detail="Email summary settings have not been initialized.")
    for kind in ("calls", "meetings"):
        values = payload.model_dump()[kind]
        for name, value in values.items():
            setattr(row, f"{kind}_{name}", value)
    task_values = payload.tasks.model_dump()
    for name, value in task_values.items():
        setattr(row, f"tasks_{name}", value)
    row.updated_by = current_user.id
    await session.flush()
    await notify_mail_worker(session)
    return SuccessResponse(data=ActivityMailSettingsResponse(**{
        kind: ActivityMailSettingResponse(
            activity_type=kind,
            enabled=getattr(row, f"{kind}_enabled"),
            lead_minutes=getattr(row, f"{kind}_lead_minutes"),
            at_time_enabled=getattr(row, f"{kind}_at_time_enabled"),
            subject=getattr(row, f"{kind}_subject"),
            template=activity_template(row, kind),
        ) for kind in ("calls", "meetings")
    }, tasks=TaskMailSettingResponse(
        enabled=row.tasks_enabled,
        popup_lead_minutes=row.tasks_popup_lead_minutes,
        subject=row.tasks_subject,
        template=row.tasks_template or DEFAULT_TASK_EMAIL_TEMPLATE,
    )
    ))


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
        "summary_template": DEFAULT_EMAIL_SUMMARY_TEMPLATE if not template or not template.summary_template or template.summary_template == LEGACY_EMAIL_SUMMARY_TEMPLATE else template.summary_template,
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
    await notify_mail_worker(session)
    return SuccessResponse(message="Email notification settings saved", data=payload)
