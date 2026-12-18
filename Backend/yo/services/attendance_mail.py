import logging
from html import escape
from uuid import UUID

from sqlalchemy import select

from yo.core.config import settings
from yo.core.database import AsyncSessionLocal
from yo.core.email import send_email, smtp_configured
from yo.models.attendance import AttendanceRequest
from yo.models.employee import Employee
from yo.models.permission import Role
from yo.models.user import User

logger = logging.getLogger(__name__)


def _slot_label(slot: str) -> str:
    return {
        "full": "Full day",
        "morning": "Morning",
        "afternoon": "Afternoon",
    }.get(slot, slot.title())


async def _resolve_super_admin_emails(session) -> list[str]:
    rows = await session.scalars(
        select(User.email)
        .join(Role, User.role_id == Role.id)
        .where(
            Role.name == "Super Admin",
            User.is_active.is_(True),
            User.deleted_at.is_(None),
            Role.deleted_at.is_(None),
        )
    )
    emails: list[str] = []
    seen: set[str] = set()
    for raw in rows:
        cleaned = (raw or "").strip()
        if cleaned and cleaned.lower() not in seen:
            seen.add(cleaned.lower())
            emails.append(cleaned)
    if not emails and settings.DEFAULT_SUPER_ADMIN_EMAIL:
        emails.append(settings.DEFAULT_SUPER_ADMIN_EMAIL.strip())
    return emails


async def _resolve_employee_email(session, employee: Employee) -> str | None:
    if employee.user_id is not None:
        user_email = await session.scalar(
            select(User.email).where(
                User.id == employee.user_id,
                User.is_active.is_(True),
                User.deleted_at.is_(None),
            )
        )
        if user_email and user_email.strip():
            return user_email.strip()
    if employee.email and employee.email.strip():
        return employee.email.strip()
    return None


def _leave_requested_html(
    employee_name: str,
    employee_code: str,
    leave_label: str,
    date_text: str,
    slot_text: str,
    reason: str | None,
) -> str:
    attendance_url = f"{settings.FRONTEND_URL.rstrip('/')}/attendance"
    reason_block = (
        f"<p><b>Reason:</b> {escape(reason)}</p>"
        if reason and reason.strip()
        else ""
    )
    return f"""
<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#1f2937">
  <h2 style="margin:0 0 6px;color:#111827">New Leave Request</h2>
  <p style="margin:0 0 16px;color:#6b7280">
    <b>{escape(employee_name)}</b> ({escape(employee_code)}) submitted a leave request for your review.
  </p>
  <p><b>Leave type:</b> {escape(leave_label)}</p>
  <p><b>Date:</b> {escape(date_text)}</p>
  <p><b>Duration:</b> {escape(slot_text)}</p>
  {reason_block}
  <p style="margin-top:20px">
    <a href="{escape(attendance_url)}"
       style="display:inline-block;padding:10px 20px;border-radius:6px;background:#465fff;color:#ffffff;text-decoration:none;font-weight:600">
      Review in Attendance Approvals
    </a>
  </p>
</div>
""".strip()


def _leave_approved_html(
    employee_name: str,
    leave_label: str,
    date_text: str,
    slot_text: str,
    review_note: str | None,
) -> str:
    attendance_url = f"{settings.FRONTEND_URL.rstrip('/')}/attendance"
    note_block = (
        f"<p><b>Reviewer note:</b> {escape(review_note)}</p>"
        if review_note and review_note.strip()
        else ""
    )
    return f"""
<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#1f2937">
  <h2 style="margin:0 0 6px;color:#16a34a">Leave Request Approved</h2>
  <p style="margin:0 0 16px;color:#6b7280">
    Hi {escape(employee_name)}, your leave request has been approved.
  </p>
  <p><b>Leave type:</b> {escape(leave_label)}</p>
  <p><b>Date:</b> {escape(date_text)}</p>
  <p><b>Duration:</b> {escape(slot_text)}</p>
  {note_block}
  <p style="margin-top:20px">
    <a href="{escape(attendance_url)}"
       style="display:inline-block;padding:10px 20px;border-radius:6px;background:#16a34a;color:#ffffff;text-decoration:none;font-weight:600">
      View Attendance Summary
    </a>
  </p>
</div>
""".strip()


async def send_leave_requested_mail(request_id: UUID) -> None:
    if not smtp_configured():
        return
    try:
        async with AsyncSessionLocal() as session:
            req = await session.scalar(
                select(AttendanceRequest).where(
                    AttendanceRequest.id == request_id,
                    AttendanceRequest.deleted_at.is_(None),
                )
            )
            if req is None or req.request_type != "leave":
                return
            employee = await session.scalar(
                select(Employee).where(
                    Employee.id == req.employee_id,
                    Employee.deleted_at.is_(None),
                )
            )
            if employee is None:
                return
            admin_emails = await _resolve_super_admin_emails(session)
            if not admin_emails:
                return
            employee_email = await _resolve_employee_email(session, employee)
            emp_name = employee.employee_name or employee.display_name or employee.employee_code
            leave_label = req.detail_label or "Leave"
            date_text = f"{req.request_date:%a, %d %b %Y}"
            slot_text = _slot_label(req.slot)
            subject = f"Leave Request: {emp_name} · {leave_label} ({req.request_date:%d %b %Y})"
            html_body = _leave_requested_html(
                employee_name=emp_name,
                employee_code=employee.employee_code,
                leave_label=leave_label,
                date_text=date_text,
                slot_text=slot_text,
                reason=req.reason,
            )
            await send_email(
                ", ".join(admin_emails),
                subject,
                html_body,
                reply_to=employee_email,
            )
    except Exception:
        logger.exception("Failed sending leave request notification email for request %s", request_id)


async def send_leave_approved_mail(request_id: UUID) -> None:
    if not smtp_configured():
        return
    try:
        async with AsyncSessionLocal() as session:
            req = await session.scalar(
                select(AttendanceRequest).where(
                    AttendanceRequest.id == request_id,
                    AttendanceRequest.deleted_at.is_(None),
                )
            )
            if req is None or req.request_type != "leave" or req.status != "approved":
                return
            employee = await session.scalar(
                select(Employee).where(
                    Employee.id == req.employee_id,
                    Employee.deleted_at.is_(None),
                )
            )
            if employee is None:
                return
            employee_email = await _resolve_employee_email(session, employee)
            if not employee_email:
                return

            reviewer_email: str | None = None
            if req.reviewed_by is not None:
                reviewer = await session.scalar(
                    select(User.email).where(
                        User.id == req.reviewed_by,
                        User.is_active.is_(True),
                        User.deleted_at.is_(None),
                    )
                )
                if reviewer and reviewer.strip():
                    reviewer_email = reviewer.strip()

            emp_name = employee.employee_name or employee.display_name or employee.employee_code
            leave_label = req.detail_label or "Leave"
            date_text = f"{req.request_date:%a, %d %b %Y}"
            slot_text = _slot_label(req.slot)
            subject = f"Leave Approved: {leave_label} ({req.request_date:%d %b %Y})"
            html_body = _leave_approved_html(
                employee_name=emp_name,
                leave_label=leave_label,
                date_text=date_text,
                slot_text=slot_text,
                review_note=req.review_note,
            )
            await send_email(
                employee_email,
                subject,
                html_body,
                reply_to=reviewer_email,
            )
    except Exception:
        logger.exception("Failed sending leave approval email for request %s", request_id)
