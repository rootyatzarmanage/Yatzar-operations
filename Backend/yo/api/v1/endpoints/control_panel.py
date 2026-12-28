from uuid import UUID

from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import func, or_, select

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
from yo.models.audit_log import AuditLog
from yo.models.task import Task
from yo.schemas.requests.attendance_mail import AttendanceMailTemplate
from yo.services.attendance_mail import configured_templates, default_attendance_templates, get_attendance_mail_row
from yo.services.role import RoleService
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
    for activity_type in ("calls", "meetings", "tasks", "inventory", "attendance", "attendance_req"):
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
    if payload.attendance and payload.attendance.cc_emails and not payload.attendance.to_emails:
        raise HTTPException(422, "Add at least one To address for attendance summaries.")
    if payload.attendance_req and payload.attendance_req.cc_emails and not payload.attendance_req.to_emails:
        raise HTTPException(422, "Add at least one To address for attendance admin notifications.")
    requested = set()
    recipient_groups = payload.model_dump(exclude_none=True)
    for activity_type, recipient_lists in recipient_groups.items():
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
        if key[0] in recipient_groups and key not in requested and row.deleted_at is None:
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


@router.get("/attendance-mail-templates", response_model=SuccessResponse[dict[str, AttendanceMailTemplate]])
async def get_attendance_mail_templates(session: DatabaseSession, current_user: CurrentUser):
    require_super_admin(current_user)
    return SuccessResponse(data=configured_templates(await get_attendance_mail_row(session)))


@router.put("/attendance-mail-templates", response_model=SuccessResponse[dict[str, AttendanceMailTemplate]])
async def save_attendance_mail_templates(
    payload: dict[str, AttendanceMailTemplate], session: DatabaseSession, current_user: CurrentUser,
):
    require_super_admin(current_user)
    keys = set(default_attendance_templates())
    if not keys - {"flag_submitted"} <= set(payload) <= keys:
        raise HTTPException(422, "Provide the complete list of attendance email templates.")
    row = await get_attendance_mail_row(session, lock=True)
    if row is None:
        raise HTTPException(503, "Email notification settings have not been initialized.")
    row.attendance_templates = {
        **(row.attendance_templates or {}),
        **{key: value.model_dump() for key, value in payload.items()},
    }
    row.updated_by = current_user.id
    await session.flush()
    return SuccessResponse(data=configured_templates(row))


def require_super_admin(current_user: CurrentUser):
    if not current_user.role or current_user.role.name != "Super Admin":
        raise HTTPException(status_code=403, detail="Super Admin role required")


@router.get("/activity-logs")
async def list_activity_logs(
    session: DatabaseSession,
    current_user: CurrentUser,
    search: str | None = Query(default=None, max_length=200),
    page: int = Query(default=1, ge=1),
    per_page: int = Query(default=25, ge=1, le=100),
):
    await RoleService(session).check_permission(current_user, "activityLogs", "view")
    query = select(AuditLog)
    count_query = select(func.count(AuditLog.id))
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        matching = or_(
            AuditLog.actor_name.ilike(pattern),
            AuditLog.menu_name.ilike(pattern),
            AuditLog.action.ilike(pattern),
            AuditLog.entity_type.ilike(pattern),
            AuditLog.entity_id.ilike(pattern),
            AuditLog.summary.ilike(pattern),
        )
        query = query.where(matching)
        count_query = count_query.where(matching)
    total = await session.scalar(count_query) or 0
    events = await session.scalars(
        query.order_by(AuditLog.event_at.desc(), AuditLog.id.desc())
        .offset((page - 1) * per_page)
        .limit(per_page)
    )
    events = list(events)
    def parse_uuid(value):
        if not isinstance(value, str):
            return None
        try:
            return UUID(value)
        except ValueError:
            return None

    task_ids = {
        parsed_id
        for event in events
        if event.entity_type.lower() in {"task", "tasks"}
        if (parsed_id := parse_uuid(event.entity_id)) is not None
    }
    task_names = {}
    if task_ids:
        tasks = await session.scalars(select(Task).where(Task.id.in_(task_ids)))
        task_names = {str(task.id): task.subject for task in tasks}

    def task_label(event):
        parsed_id = parse_uuid(event.entity_id)
        if parsed_id is not None and str(parsed_id) in task_names:
            return task_names[str(parsed_id)]
        subject_change = (event.changed_values or {}).get("subject") or {}
        return subject_change.get("new") or subject_change.get("old")
    metadata_fields = {
        "id", "user_id", "created_at", "updated_at", "deleted_at",
        "created_by", "updated_by", "deleted_by",
    }
    return SuccessResponse(data={
        "items": [{
            "id": str(event.id),
            "workspace_name": event.workspace_name,
            "actor_name": event.actor_name,
            "menu_name": event.menu_name,
            "action": event.action,
            "entity_type": event.entity_type,
            "entity_label": task_label(event) if event.entity_type.lower() in {"task", "tasks"} else None,
            "outcome": event.outcome,
            # Legacy fallback rows only know which keys were submitted, not
            # which values changed. Never present those keys as actual edits.
            "changed_fields": [] if event.action == "updated" and " using " in event.summary else [
                field for field in event.changed_fields if field.lower() not in metadata_fields
            ],
            "changed_values": {} if event.action == "updated" and " using " in event.summary else {
                field: values for field, values in (event.changed_values or {}).items()
                if field.lower() not in metadata_fields
            },
            "summary": (
                f"{event.action.capitalize()} task: {task_label(event)}"
                if event.entity_type.lower() in {"task", "tasks"} and task_label(event)
                else event.summary
            ),
            "event_at": event.event_at,
        } for event in events],
        "total": total,
        "page": page,
        "per_page": per_page,
    })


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
        if key[0] in {"to", "cc"} and key not in requested and row.deleted_at is None:
            row.deleted_at = now
            row.deleted_by = current_user.id
            row.updated_at = now
            row.updated_by = current_user.id

    await session.flush()
    await notify_mail_worker(session)
    return SuccessResponse(message="Email notification settings saved", data=payload)
