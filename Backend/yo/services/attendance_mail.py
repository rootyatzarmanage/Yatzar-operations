import logging
import re
from html import escape
from typing import Literal
from uuid import UUID

from sqlalchemy import select

from yo.core.config import settings
from yo.core.database import AsyncSessionLocal
from yo.core.email import default_smtp_config, send_email, smtp_configured
from yo.core.secret_box import decrypt_secret
from yo.models.activity_notification_recipient import ActivityNotificationRecipient
from yo.models.attendance import AttendanceRequest
from yo.models.control_panel import EmailNotificationSettings
from yo.models.employee import Employee
from yo.models.permission import Menu, Role, RolePermission
from yo.models.user import User

logger = logging.getLogger(__name__)

REQUEST_LABELS = {"duty": "On Duty", "leave": "Leave", "reg": "Regularization", "flag": "Flagged punch"}
MAIL_EVENTS = ("submitted", "approved", "rejected")
PLACEHOLDER = re.compile(r"\{([a-z_]+)\}")


def default_attendance_templates() -> dict:
    details = (
        "<p><strong>Date:</strong> {date}<br><strong>Slot:</strong> {slot}<br>"
        "<strong>Details:</strong> {details}</p>"
    )
    templates = {}
    for kind, title in REQUEST_LABELS.items():
        for event in MAIL_EVENTS:
            if event == "submitted":
                if kind == "flag":
                    message = "<p>A punch for {employee_name} ({employee_code}) was flagged for review.</p>"
                    note = "<p><strong>Employee note:</strong> {reason}</p>"
                else:
                    message = "<p>{employee_name} ({employee_code}) submitted a request for your review.</p>"
                    note = "<p><strong>Reason:</strong> {reason}</p>"
            else:
                message = f"<p>Hi {{employee_name}}, your request has been {event}.</p>"
                note_label = "Reason for rejection" if event == "rejected" else "Reviewer note"
                note = f"<p><strong>{note_label}:</strong> {{review_note}}</p>"
            templates[f"{kind}_{event}"] = {
                "subject": f"{title} {event}: {{employee_name}} ({{date}})",
                "template": (
                    f"<h2>{title} {event}</h2>{message}{details}{note}"
                    '<p><a href="{attendance_url}">Open Attendance</a></p>'
                ),
            }
    templates["summary"] = {
        "subject": "Attendance delivery summary: {request_type} {event}",
        "template": (
            "<h2>Attendance delivery summary</h2>"
            "<p>{request_type} {event} for {employee_name} ({employee_code}) on {date}.</p>"
            "<p>Delivered: {sent_count}<br>Failed: {failed_count}</p>"
            "<p><strong>Recipients not reached:</strong> {failed_recipients}</p>"
        ),
    }
    return templates


def configured_templates(row: EmailNotificationSettings | None) -> dict:
    return {**default_attendance_templates(), **((row.attendance_templates or {}) if row else {})}


async def get_attendance_mail_row(session, *, lock: bool = False):
    query = select(EmailNotificationSettings).where(
        EmailNotificationSettings.recipient_type == "template",
        EmailNotificationSettings.deleted_at.is_(None),
    )
    return await session.scalar(query.with_for_update() if lock else query)


def _smtp_for(row: EmailNotificationSettings | None) -> dict | None:
    if row and row.attendance_smtp and row.attendance_smtp.get("status", "Enabled") == "Enabled":
        config = dict(row.attendance_smtp)
        config.pop("status", None)
        config.pop("platform_name", None)
        encrypted_password = config.pop("password", None)
        password = decrypt_secret(encrypted_password)
        if encrypted_password and not password:
            raise ValueError("Attendance SMTP password could not be decrypted.")
        return {"mailer": "smtp", **config, "password": password}
    return default_smtp_config() if smtp_configured() else None


async def _reviewer_emails(session, employee_user_id: UUID | None) -> list[str]:
    delegated = (
        select(RolePermission.id)
        .join(Menu, Menu.id == RolePermission.menu_id)
        .where(
            RolePermission.role_id == Role.id, RolePermission.deleted_at.is_(None),
            RolePermission.can_view.is_(True), RolePermission.can_update.is_(True),
            Menu.key == "attendance", Menu.is_active.is_(True), Menu.deleted_at.is_(None),
        )
        .exists()
    )
    query = select(User.email).join(Role, User.role_id == Role.id).where(
        User.is_active.is_(True), User.deleted_at.is_(None), Role.deleted_at.is_(None),
        ((Role.name == "Super Admin") & Role.is_system.is_(True)) | delegated,
    )
    if employee_user_id is not None:
        query = query.where(User.id != employee_user_id)
    return list(dict.fromkeys(email.strip().lower() for email in await session.scalars(query) if email and email.strip()))


async def _login_email(session, user_id: UUID | None) -> str | None:
    if user_id is None:
        return None
    return await session.scalar(select(User.email).where(
        User.id == user_id, User.is_active.is_(True), User.deleted_at.is_(None),
    ))


def _render(template: dict, values: dict[str, str]) -> tuple[str, str]:
    subject = PLACEHOLDER.sub(lambda match: values.get(match[1], match[0]), template["subject"])
    body = PLACEHOLDER.sub(
        lambda match: escape(values[match[1]]) if match[1] in values else match[0],
        template["template"],
    )
    return " ".join(subject.splitlines())[:500], body


async def send_attendance_mail(
    request_id: UUID, event: Literal["submitted", "approved", "rejected"],
) -> None:
    try:
        async with AsyncSessionLocal() as session:
            row = await get_attendance_mail_row(session)
            smtp = _smtp_for(row)
            if smtp is None:
                logger.warning("Attendance email skipped because SMTP is unavailable for request %s", request_id)
                return
            result = (await session.execute(
                select(AttendanceRequest, Employee)
                .join(Employee, Employee.id == AttendanceRequest.employee_id)
                .where(
                    AttendanceRequest.id == request_id, AttendanceRequest.deleted_at.is_(None),
                    Employee.deleted_at.is_(None),
                )
            )).one_or_none()
            if result is None:
                return
            req, employee = result
            templates = configured_templates(row)
            template = templates.get(f"{req.request_type}_{event}")
            if template is None or (event != "submitted" and req.status != event):
                return
            employee_email = await _login_email(session, employee.user_id)
            admin_to, admin_cc = [], []
            recipient_rows = (await session.execute(
                select(ActivityNotificationRecipient.activity_type, ActivityNotificationRecipient.recipient_type,
                       ActivityNotificationRecipient.email)
                .where(ActivityNotificationRecipient.activity_type.in_(("attendance", "attendance_req")),
                       ActivityNotificationRecipient.deleted_at.is_(None))
                .order_by(ActivityNotificationRecipient.email)
            )).all()
            summary_to = [email for category, kind, email in recipient_rows if category == "attendance" and kind == "to"]
            summary_cc = [email for category, kind, email in recipient_rows if category == "attendance" and kind == "cc"]
            if event == "submitted":
                admin_to = [email for category, kind, email in recipient_rows if category == "attendance_req" and kind == "to"]
                admin_cc = [email for category, kind, email in recipient_rows if category == "attendance_req" and kind == "cc"]
                recipients = [] if admin_to else await _reviewer_emails(session, employee.user_id)
                reply_to = employee_email
            else:
                recipients = [employee_email] if employee_email else []
                reply_to = await _login_email(session, req.reviewed_by)
            tab = "approvals" if event == "submitted" else "summary"
            values = {
                "employee_name": employee.display_name or employee.employee_name or employee.employee_code,
                "employee_code": employee.employee_code,
                "request_type": REQUEST_LABELS[req.request_type],
                "event": event,
                "date": f"{req.request_date:%d %b %Y}",
                "slot": {"full": "Full day", "morning": "Morning", "afternoon": "Afternoon"}[req.slot],
                "details": req.detail_summary or req.detail_label,
                "reason": req.reason or "—",
                "review_note": (req.review_note if event != "submitted" else None) or "—",
                "attendance_url": f"{settings.FRONTEND_URL.rstrip('/')}/attendance?tab={tab}",
            }

        failed = []
        subject, body = _render(template, values)
        if event == "rejected" and "{review_note}" not in template["template"]:
            body += f'<p><strong>Reason for rejection:</strong> {escape(values["review_note"])}</p>'
        for recipient in recipients:
            try:
                refused = await send_email(recipient, subject, body, reply_to=reply_to, smtp_config=smtp)
                if refused:
                    failed.append(recipient)
            except Exception:
                failed.append(recipient)
                logger.exception("Attendance email failed for request %s (%s)", request_id, event)
        admin_recipients = [*admin_to, *admin_cc] if admin_to else []
        if admin_to:
            try:
                refused = await send_email(
                    ", ".join(admin_to), subject, body, cc=admin_cc,
                    reply_to=reply_to, smtp_config=smtp,
                )
                failed.extend(refused)
            except Exception:
                failed.extend(admin_recipients)
                logger.exception("Attendance admin notification failed for request %s", request_id)
        if summary_to:
            total = len(recipients) + len(admin_recipients)
            summary_values = {
                **values,
                "sent_count": str(total - len(failed)),
                "failed_count": str(len(failed)),
                "failed_recipients": ", ".join(failed) or ("None" if total else "No eligible recipient email"),
            }
            subject, body = _render(templates["summary"], summary_values)
            await send_email(", ".join(summary_to), subject, body, cc=summary_cc, smtp_config=smtp)
    except Exception:
        logger.exception("Attendance mail processing failed for request %s (%s)", request_id, event)
