import asyncio
import asyncpg
import hashlib
import logging
import re
from datetime import datetime, time, timedelta, timezone
from html import escape
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import select, or_, and_, func, exists, text

from yo.core.config import settings
from yo.core.database import AsyncSessionLocal, engine
from yo.core.email import send_email
from yo.core.exceptions import AppException
from yo.core.mail_schedule import aware, occurrence, reminder_offset
from yo.models.calendar_event import CalendarEvent, CalendarEventGuest
from yo.models.call import Call
from yo.models.contact import Contact, ContactTag
from yo.models.email_marketing import EmailMarketing, EmailMarketingRecipient
from yo.models.employee import Employee
from yo.models.mail_delivery import MailDelivery
from yo.models.inventory import InventoryMail
from yo.services.inventory import process_inventory_mail
from yo.models.control_panel import (
    DEFAULT_ACTIVITY_EMAIL_TEMPLATE,
    DEFAULT_EMAIL_SUMMARY_SUBJECT,
    DEFAULT_EMAIL_SUMMARY_TEMPLATE,
    DEFAULT_TASK_EMAIL_TEMPLATE,
    LEGACY_EMAIL_SUMMARY_TEMPLATE,
    EmailNotificationSettings,
)
from yo.models.activity_notification_recipient import ActivityNotificationRecipient
from yo.models.meeting import Meeting
from yo.models.task import Task
from yo.models.tag import Tag
from yo.models.user import User
from yo.models.user import user_workspaces
from yo.models.workspace import Workspace
from yo.repositories.email_marketing import EmailMarketingRepository
from yo.repositories.workspace import WorkspaceRepository
from yo.services.email_marketing import EmailMarketingService
from yo.services.user_reminders import create_user_reminder
from yo.core.secret_box import decrypt_secret
from yo.core.reminders import refresh_next_reminder_at

logger = logging.getLogger(__name__)
CAMPAIGN_STATES = ("Queued", "Scheduled", "Sending")
SMTP_CONFIG_UNSET = object()


def campaign_final_status(mail_type, sent_count, pending_count, enabled_count):
    if pending_count:
        return "Sending"
    if mail_type == "Test Email":
        return "Test" if sent_count else "Failed"
    if sent_count and sent_count == enabled_count:
        return "Email Sent"
    return "Partially Sent" if sent_count else "Failed"


async def workspace_smtp(session, workspace_id):
    """Workspace SMTP settings; None means fall back to the .env settings."""
    ws = await session.get(Workspace, workspace_id) if workspace_id else None
    if not ws or ws.mail_status != "Enabled" or not (ws.mail_host and ws.mail_from_address):
        return None
    return {
        "mailer": ws.mail_mailer or "smtp", "host": ws.mail_host, "port": ws.mail_port or 587,
        "username": ws.mail_username or "", "password": decrypt_secret(ws.mail_password),
        "encryption": ws.mail_encryption or "TLS", "from_address": ws.mail_from_address,
        "from_name": ws.mail_from_name or ws.name,
    }


async def employee_smtp(session, user_id):
    employee = await session.scalar(select(Employee).where(
        Employee.user_id == user_id, Employee.status == 1, Employee.deleted_at.is_(None),
    ))
    if not employee or employee.smtp_status != "Enabled":
        raise AppException("Enable SMTP for this employee in Yatzar Team → Mails before using the signed-in sender.", 409)
    password = decrypt_secret(employee.smtp_password)
    if not all((employee.smtp_host, employee.smtp_port, employee.smtp_username, password,
                employee.smtp_encryption, employee.smtp_from_address, employee.smtp_from_name)):
        raise AppException("Complete this employee's SMTP settings in Yatzar Team → Mails before sending.", 409)
    return {
        "mailer": employee.smtp_mailer or "smtp", "host": employee.smtp_host,
        "port": employee.smtp_port, "username": employee.smtp_username,
        "password": password, "encryption": employee.smtp_encryption,
        "from_address": employee.smtp_from_address, "from_name": employee.smtp_from_name,
    }


async def deliver(
    session, source, kind, when, recipient, subject, body,
    reply_to=None, calendar=None, cc=None, to_addresses=None, smtp_config=SMTP_CONFIG_UNSET,
):
    recipient = recipient.strip().lower()
    key = hashlib.sha256(f"{kind}:{source.id}:{when.isoformat()}:{recipient}".encode()).hexdigest()
    delivery = await session.scalar(select(MailDelivery).where(MailDelivery.delivery_key == key))
    now = datetime.now(timezone.utc)
    if delivery is None:
        delivery = MailDelivery(delivery_key=key, workspace_id=source.workspace_id,
                                source_type=kind, source_id=source.id,
                                recipient=recipient, subject=subject[:500], attempts=0)
        session.add(delivery)
    elif delivery.status == "Sent":
        return "Sent"
    elif delivery.attempts >= settings.MAIL_MAX_ATTEMPTS:
        return "Failed"
    elif delivery.next_attempt_at and aware(delivery.next_attempt_at) > now:
        return "Pending"
    delivery.attempts += 1
    try:
        to_header = ", ".join(to_addresses) if to_addresses else recipient
        await send_email(to_header, subject[:500], body, reply_to=reply_to,
                         message_id=f"<{key}@yatzar.operations>", calendar=calendar,
                         smtp_config=await workspace_smtp(session, source.workspace_id) if smtp_config is SMTP_CONFIG_UNSET else smtp_config, cc=cc)
    except Exception:
        logger.exception("Mail delivery failed for %s to %s", kind, recipient)
        delivery.status = "Failed" if delivery.attempts >= settings.MAIL_MAX_ATTEMPTS else "Pending"
        delivery.last_error = "SMTP delivery failed; see backend logs."
        delivery.next_attempt_at = now + timedelta(seconds=min(3600, 60 * 2 ** (delivery.attempts - 1)))
    else:
        delivery.status = "Sent"
        delivery.sent_at = now
        delivery.last_error = None
        delivery.next_attempt_at = None
    await session.flush()
    return delivery.status


async def user_email(session, user_id, workspace_id):
    if user_id is None:
        return None
    user = await session.scalar(select(User).where(
        User.id == user_id, User.is_active.is_(True), User.deleted_at.is_(None),
    ))
    if user and await WorkspaceRepository(session).user_has_workspace(user.id, workspace_id):
        return user.email
    return None


def reminder_body(title, when, description=None):
    local = when.astimezone(ZoneInfo(settings.MAIL_TIMEZONE))
    return (f"<h2>{escape(title)}</h2><p>Scheduled for {escape(local.isoformat())}</p>"
            f"<p>{escape(description or '')}</p><p>Yatzar Operations</p>")


async def send_activity_reminders(session, source, kind, activity_type, title, event_time, recipients, description=None, location="", meeting_link="", setting=None, notice_rows=None, settings_loaded=False, activity_recipients=None):
    if setting is None and not settings_loaded:
        setting = await session.scalar(select(EmailNotificationSettings).where(
            EmailNotificationSettings.recipient_type == "template",
            EmailNotificationSettings.deleted_at.is_(None),
        ))
    if setting is None:
        lead_minutes, at_time_enabled, mail_enabled = 15, True, True
        subject_template = "Reminder: {title}"
        body_template = DEFAULT_ACTIVITY_EMAIL_TEMPLATE
    else:
        lead_minutes = getattr(setting, f"{activity_type}_lead_minutes")
        at_time_enabled = getattr(setting, f"{activity_type}_at_time_enabled")
        mail_enabled = getattr(setting, f"{activity_type}_enabled")
        subject_template = getattr(setting, f"{activity_type}_subject")
        body_template = getattr(setting, f"{activity_type}_template")
        if body_template in {
            '<h2>{title}</h2><p>{when}</p><p>{details}</p>',
            '<h2>{title}</h2><p>{when}</p><p>{details}</p><p>{location}</p><p><a href="{meeting_link}">Join meeting</a></p>',
        }:
            body_template = DEFAULT_ACTIVITY_EMAIL_TEMPLATE
    targets = []
    if lead_minutes > 0:
        targets.append((event_time - timedelta(minutes=lead_minutes), "before"))
    if at_time_enabled:
        targets.append((event_time, "time"))
    zone = ZoneInfo(settings.MAIL_TIMEZONE)
    values = {
        "title": escape(title),
        "when": escape(event_time.astimezone(zone).strftime("%A, %d %B %Y, %I:%M %p %Z")),
        "details": escape(description or ""),
        "location": escape(location or ""),
        "meeting_link": escape(meeting_link or ""),
    }
    for milestone_at, milestone in targets:
        now = datetime.now(timezone.utc)
        if milestone_at > now or now >= milestone_at + timedelta(minutes=5):
            continue
        delivery_results = []
        for email, recipient_id in recipients:
            if recipient_id and source.workspace_id:
                workspace = await session.get(Workspace, source.workspace_id)
                if activity_type == "meetings":
                    target_path = f"/workspace/{source.workspace_id}/meetings?meeting_id={source.id}"
                elif activity_type == "calls":
                    target_path = f"/workspace/{source.workspace_id}/calls?call_id={source.id}"
                else:
                    target_path = f"/workspace/{source.workspace_id}/calendar?date={event_time.astimezone(zone).date().isoformat()}"
                await create_user_reminder(
                    session, recipient_id, kind, source.id,
                    f"{title} reminder", f"{values['when']} · {workspace.name if workspace else 'Workspace'}",
                    target_path, milestone_at,
                    f"reminder:{kind}:{source.id}:{recipient_id}:{event_time.isoformat()}:{milestone}",
                    source.workspace_id,
                )
            if not mail_enabled:
                continue
            subject = subject_template.format_map(values)[:500]
            body = body_template.format_map(values)
            if not meeting_link:
                body = body.replace('<a href="">Join meeting</a>', "")
            status = await deliver(session, source, f"{kind}_{milestone}", milestone_at, email,
                                   subject, body)
            delivery_results.append((email, status))
        if mail_enabled and delivery_results:
            if activity_recipients is None:
                activity_recipients = list(await session.scalars(select(ActivityNotificationRecipient).where(
                    ActivityNotificationRecipient.activity_type == activity_type,
                    ActivityNotificationRecipient.deleted_at.is_(None),
                )))
            category_rows = [row for row in activity_recipients if row.activity_type == activity_type]
            to_addresses = [row.email for row in category_rows if row.recipient_type == "to" and row.email]
            cc_addresses = [row.email for row in category_rows if row.recipient_type == "cc" and row.email]
            if to_addresses:
                successful = sum(status == "Sent" for _, status in delivery_results)
                failed = [(email, status) for email, status in delivery_results if status != "Sent"]
                heading = "Calls reminder summary" if activity_type == "calls" else "Meetings reminder summary"
                summary_body, replacements = re.subn(r"<h[1-6][^>]*>.*?</h[1-6]>", f"<h2>{heading}</h2>", body, count=1, flags=re.IGNORECASE | re.DOTALL)
                if not replacements:
                    summary_body = f"<h2>{heading}</h2>" + body
                summary_body += f"<p><strong>Sent:</strong> {successful}; <strong>Unsuccessful:</strong> {len(failed)}</p>"
                if failed:
                    summary_body += "<ul>" + "".join(f"<li>{escape(email)} ({escape(status)})</li>" for email, status in failed) + "</ul>"
                await deliver(
                    session, source, f"{activity_type}_summary_{milestone}", milestone_at,
                    to_addresses[0], f"{heading}: {title}", summary_body,
                    cc=cc_addresses, to_addresses=to_addresses,
                )


async def process_task_reminder(session, task, workspace, now, setting=None, notice_rows=None, settings_loaded=False, activity_recipients=None):
    if setting is None and not settings_loaded:
        setting = await session.scalar(select(EmailNotificationSettings).where(
            EmailNotificationSettings.recipient_type == "template",
            EmailNotificationSettings.deleted_at.is_(None),
        ))
    lead_minutes = setting.tasks_popup_lead_minutes if setting else 0
    recipients = {task.task_owner_id, task.assigned_to} - {None}
    zone = ZoneInfo(settings.MAIL_TIMEZONE)
    due_at = datetime.combine(task.due_date, task.due_time or time.min, tzinfo=zone).astimezone(timezone.utc) if task.due_date else None

    async def popup(title, when, milestone):
        if not task.workspace_id:
            return
        for recipient_id in recipients:
            await create_user_reminder(
                session, recipient_id, "task", task.id, title,
                f"Due {task.due_date.isoformat()} · {workspace.name}",
                f"/workspace/{task.workspace_id}/task?task_id={task.id}", when,
                f"reminder:task:{task.id}:{recipient_id}:{milestone}:{task.due_date.isoformat()}",
                task.workspace_id,
            )

    if task.status.lower() in {"completed", "cancelled", "canceled"}:
        return
    if due_at:
        lead_at = due_at - timedelta(minutes=lead_minutes)
        if lead_minutes and lead_at <= now < due_at:
            await popup(f"Upcoming task due: {task.subject}", due_at, "lead")
        if now.astimezone(zone).date() == task.due_date:
            await popup(f"Task due today: {task.subject}", due_at, "due-day")

    if not task.reminder_enabled or not task.reminder_at:
        return
    when = occurrence(task.reminder_at, "Daily" if task.repeat_enabled else "None", now)
    if when > now or now >= when + timedelta(minutes=5):
        return
    reminder_kind = (task.reminder_type or "").lower()
    if "popup" in reminder_kind or "email" in reminder_kind:
        await popup(f"Task reminder: {task.subject}", when, "custom")
    if "email" not in reminder_kind:
        return

    local_when = when.astimezone(zone).strftime("%A, %d %B %Y, %I:%M %p %Z")
    if not setting or not setting.tasks_enabled:
        delivery_results = []
        for recipient_id in sorted(recipients, key=str):
            email = await user_email(session, recipient_id, task.workspace_id)
            delivery_results.append((email or str(recipient_id), "Not sent: disabled in Control Panel"))
    else:
        values = {"title": escape(task.subject), "when": escape(local_when), "details": escape(task.description or "")}
        subject = (setting.tasks_subject or "Reminder: {title}").format_map(values)[:500]
        body = (setting.tasks_template or DEFAULT_TASK_EMAIL_TEMPLATE).format_map(values)
        delivery_results = []
        for recipient_id in sorted(recipients, key=str):
            email = await user_email(session, recipient_id, task.workspace_id)
            if not email:
                delivery_results.append((str(recipient_id), "Not sent: recipient email unavailable"))
                continue
            status = await deliver(session, task, "task_reminder", when, email, subject, body)
            delivery_results.append((email, status))

    rows = activity_recipients
    if rows is None:
        rows = list(await session.scalars(select(ActivityNotificationRecipient).where(
            ActivityNotificationRecipient.activity_type == "tasks",
            ActivityNotificationRecipient.deleted_at.is_(None),
        )))
    else:
        rows = [row for row in rows if row.activity_type == "tasks"]
    to_addresses = [row.email for row in rows if row.recipient_type == "to" and row.email]
    cc_addresses = [row.email for row in rows if row.recipient_type == "cc" and row.email]
    if to_addresses:
        sent = sum(status == "Sent" for _, status in delivery_results)
        report_body = (f"<h2>Task reminder delivery report</h2><p><strong>Task:</strong> {escape(task.subject)}</p>"
                       f"<p><strong>Scheduled:</strong> {escape(local_when)}</p>"
                       f"<p><strong>Sent:</strong> {sent}; <strong>Not sent/unsuccessful:</strong> {len(delivery_results) - sent}</p><ul>"
                       + "".join(f"<li>{escape(email)}: {escape(status)}</li>" for email, status in delivery_results)
                       + "</ul>")
        await deliver(session, task, "task_reminder_report", when, to_addresses[0],
                      f"Task reminder delivery: {task.subject}", report_body,
                      cc=cc_addresses, to_addresses=to_addresses)


async def process_reminder(model, source_id=None, session=None, settings_row=None, notification_settings=None, source=None, activity_recipients=None):
    if session is None:
        async with AsyncSessionLocal() as worker_session, worker_session.begin():
            return await process_reminder(
                model, source_id, worker_session, settings_row, notification_settings, activity_recipients=activity_recipients,
            )
    if source is None:
        source = await session.scalar(select(model).where(
            model.id == source_id, model.deleted_at.is_(None),
        ).with_for_update(skip_locked=True))
    if source is None:
        return
    workspace = await session.get(Workspace, source.workspace_id) if source.workspace_id else None
    if not workspace or workspace.deleted_at is not None or workspace.status != "Enabled":
        source.next_reminder_at = None
        return
    now = datetime.now(timezone.utc)
    if model is Task:
        await process_task_reminder(session, source, workspace, now, settings_row, notification_settings, True, activity_recipients)
        await refresh_next_reminder_at(session, source, now, settings_row, settings_loaded=True, processed=True)
        return
    elif model is Call:
        target_user = source.assigned_to or source.created_by
        email = await user_email(session, target_user, source.workspace_id)
        recipients = [(email, target_user)] if email and target_user else []
        if source.call_status == "Scheduled":
            await send_activity_reminders(session, source, "call_reminder", "calls", source.subject,
                aware(source.call_start_time), recipients, source.follow_up,
                setting=settings_row, notice_rows=notification_settings, settings_loaded=True, activity_recipients=activity_recipients)
        if source.follow_up_at:
            await send_activity_reminders(session, source, "call_followup", "calls", f"Follow up: {source.subject}",
                aware(source.follow_up_at), recipients, source.follow_up,
                setting=settings_row, notice_rows=notification_settings, settings_loaded=True, activity_recipients=activity_recipients)
    elif model is CalendarEvent:
        title = source.title
        for offset, audience in ((reminder_offset(source.reminder), "owner"),
                                 (reminder_offset(source.guests_reminder), "guests")):
            if offset is None:
                continue
            event_time = occurrence(source.starts_at, source.repeat_frequency, now, offset)
            when = event_time - offset
            end = event_time + (aware(source.ends_at) - aware(source.starts_at))
            if not when <= now < end:
                continue
            if audience == "owner":
                email = await user_email(session, source.created_by, source.workspace_id)
                if email:
                    await deliver(session, source, "calendar", when, email, f"Reminder: {title}", reminder_body(title, event_time, source.description))
                if source.created_by:
                    await create_user_reminder(session, source.created_by, "calendar", source.id,
                        f"Event reminder: {title}", f"{event_time.isoformat()} · {workspace.name}",
                        f"/workspace/{source.workspace_id}/calendar", when,
                        f"reminder:calendar:{source.id}:{source.created_by}:{event_time.isoformat()}:{when.isoformat()}",
                        source.workspace_id)
            else:
                for guest in source.guests:
                    if not guest.is_removed and not guest.is_organizer and guest.response != "declined":
                        await deliver(session, source, "calendar", when, guest.email, f"Reminder: {title}", reminder_body(title, event_time, source.description))
    else:
        title = source.title
        event_time = occurrence(source.starts_at, source.repeat_frequency, now, timedelta(minutes=15))
        recipients = []
        owner_email = await user_email(session, source.created_by, source.workspace_id)
        if owner_email:
            recipients.append((owner_email, source.created_by))
        if "email" in source.participants_reminder.lower():
            contact_ids = [UUID(p["id"]) for p in source.participants if p.get("id") and p.get("type") != "team"]
            team_ids = [UUID(p["id"]) for p in source.participants if p.get("id") and p.get("type") == "team"]
            contacts = await session.scalars(select(Contact).where(
                Contact.id.in_(contact_ids), Contact.workspace_id == source.workspace_id,
                Contact.deleted_at.is_(None), Contact.email_opt_out.is_(False), Contact.email.is_not(None),
            )) if contact_ids else []
            recipients.extend((contact.email.strip(), None) for contact in contacts if contact.email and contact.email.strip())
            if team_ids and source.workspace_id:
                team_users = await session.scalars(select(User).join(
                    user_workspaces, user_workspaces.c.user_id == User.id,
                ).where(
                    User.id.in_(team_ids), user_workspaces.c.workspace_id == source.workspace_id,
                    User.is_active.is_(True), User.deleted_at.is_(None), User.email.is_not(None),
                ))
                recipients.extend((team_user.email.strip(), team_user.id) for team_user in team_users if team_user.email and team_user.email.strip())
            unique_recipients = {}
            for email, user_id in recipients:
                unique_recipients.setdefault(email.strip().lower(), (email.strip(), user_id))
            recipients = list(unique_recipients.values())
        location = source.location if (source.venue or "").lower() in {"in-office", "in office", "office"} else ""
        meeting_link = source.meeting_link if (source.venue or "").lower() not in {"in-office", "in office", "office"} else ""
        await send_activity_reminders(session, source, "meeting_reminder", "meetings", title,
            event_time, recipients, source.description, location, meeting_link,
            setting=settings_row, notice_rows=notification_settings, settings_loaded=True, activity_recipients=activity_recipients)
    await refresh_next_reminder_at(session, source, now, settings_row, settings_loaded=True, processed=True)


async def process_due_batch(model, now, settings_row, notification_settings, limit=20, activity_recipients=None):
    async with AsyncSessionLocal() as session, session.begin():
        records = list(await session.scalars(select(model).where(
            model.deleted_at.is_(None), model.next_reminder_at.is_not(None),
            model.next_reminder_at <= now,
        ).order_by(model.next_reminder_at, model.id).limit(limit).with_for_update(skip_locked=True)))
        for record in records:
            await process_reminder(
                model, session=session, settings_row=settings_row,
                notification_settings=notification_settings, source=record, activity_recipients=activity_recipients,
            )
    return len(records)


async def process_campaign(campaign_id, max_recipients=None, notification_settings=None):
    limit = min(settings.MAIL_BATCH_SIZE, max_recipients or settings.MAIL_BATCH_SIZE)
    processed = 0
    async with AsyncSessionLocal() as session:
        campaign = await session.scalar(select(EmailMarketing).where(
            EmailMarketing.id == campaign_id, EmailMarketing.deleted_at.is_(None),
            EmailMarketing.status.in_(CAMPAIGN_STATES),
        ).with_for_update(skip_locked=True))
        if not campaign:
            return 0
        now = datetime.now(timezone.utc)
        if campaign.scheduled_at and aware(campaign.scheduled_at) > now:
            return 0
        workspace = await session.get(Workspace, campaign.workspace_id) if campaign.workspace_id else None
        if not workspace or workspace.deleted_at is not None or workspace.status != "Enabled":
            return 0
        smtp_config = await workspace_smtp(session, campaign.workspace_id)
        repository = EmailMarketingRepository(session, campaign.workspace_id)
        recipients = await repository.get_pending_recipients(
            campaign.id, limit, settings.MAIL_MAX_ATTEMPTS, now,
        )
        contacts_by_id = {}
        if campaign.mail_type == "Bulk Email":
            user_ids = [recipient.user_id for recipient in recipients if recipient.user_id]
            if user_ids:
                contacts = await session.scalars(select(Contact).join(ContactTag, ContactTag.contact_id == Contact.id).join(Tag, Tag.id == ContactTag.tag_id).where(
                    Contact.id.in_(user_ids),
                    ContactTag.tag_id.in_(campaign.tag_ids), Contact.workspace_id == campaign.workspace_id,
                    Contact.deleted_at.is_(None), Contact.email_opt_out.is_(False),
                    Tag.workspace_id == campaign.workspace_id, Tag.deleted_at.is_(None), Tag.status == 1,
                ).distinct())
                contacts_by_id = {contact.id: contact for contact in contacts}
        service = EmailMarketingService(repository)
        when = aware(campaign.scheduled_at or campaign.created_at)
        for recipient in recipients:
            if campaign.mail_type == "Bulk Email":
                contact = contacts_by_id.get(recipient.user_id)
                if (not contact or (contact.email or "").strip().lower() != recipient.email.strip().lower()):
                    recipient.is_enabled = False
                    await session.commit()
                    processed += 1
                    continue
            html = service.prepare_email_content(campaign.content, campaign.id, recipient.user_id or recipient.id)
            result = await deliver(session, campaign, "marketing", when, recipient.email,
                                   campaign.subject, html, reply_to=campaign.from_email,
                                   smtp_config=smtp_config)
            if result == "Sent":
                recipient.sent = True
            campaign.status = "Sending"
            await session.commit()
            processed += 1
            if settings.MAIL_SEND_DELAY_MS:
                await asyncio.sleep(settings.MAIL_SEND_DELAY_MS / 1000)

        sent_count, pending_count, enabled_count = await repository.count_delivery_states(
            campaign.id, settings.MAIL_MAX_ATTEMPTS,
        )
        campaign.sent_count = sent_count
        campaign.status = campaign_final_status(
            campaign.mail_type, sent_count, pending_count, enabled_count,
        )
        if not pending_count:
            campaign.sent_at = now if sent_count else None
            if campaign.mail_type != "Test Email" and campaign.status != "Sending":
                await session.flush()
                final_recipients = list(await session.scalars(select(EmailMarketingRecipient).where(
                    EmailMarketingRecipient.email_marketing_id == campaign.id,
                ).order_by(EmailMarketingRecipient.created_at, EmailMarketingRecipient.id)))
                await send_campaign_summary(session, campaign, final_recipients, notification_settings)
        await session.commit()
    return processed


async def send_campaign_summary(session, campaign, recipients, setting_rows=None):
    if setting_rows is None:
        setting_rows = list(await session.scalars(select(EmailNotificationSettings).where(
            EmailNotificationSettings.deleted_at.is_(None),
        )))
    to_addresses = [row.email for row in setting_rows if row.recipient_type == "to" and row.email]
    cc_addresses = [row.email for row in setting_rows if row.recipient_type == "cc" and row.email]
    if not to_addresses:
        campaign.summary_sent_at = datetime.now(timezone.utc)
        return
    if campaign.notification_eligible_at is None:
        campaign.summary_sent_at = datetime.now(timezone.utc)
        return
    campaign_activation_time = aware(campaign.notification_eligible_at)
    settings_activation_time = max(aware(row.configured_at) for row in setting_rows if row.recipient_type == "to")
    if campaign_activation_time < settings_activation_time:
        return
    template = next((row for row in setting_rows if row.recipient_type == "template"), None)
    summary_when = aware(campaign.sent_at or campaign.scheduled_at or campaign.created_at)
    enabled = [recipient for recipient in recipients if recipient.is_enabled]
    successful = [recipient for recipient in enabled if recipient.sent]
    unsuccessful = [recipient for recipient in enabled if not recipient.sent]
    local_time = summary_when.astimezone(ZoneInfo(settings.MAIL_TIMEZONE)).strftime("%Y-%m-%d %H:%M:%S %Z")
    failures = "<br>".join(escape(recipient.email) for recipient in unsuccessful)
    values = {
        "{campaign_name}": escape(campaign.campaign_name),
        "{campaign_subject}": escape(campaign.subject),
        "{sent_on}": escape(local_time),
        "{successful_count}": str(len(successful)),
        "{failed_count}": str(len(unsuccessful)),
        "{failed_recipients}": failures or "None",
    }
    subject_values = {
        "{campaign_name}": campaign.campaign_name,
        "{campaign_subject}": campaign.subject,
        "{sent_on}": local_time,
        "{successful_count}": str(len(successful)),
        "{failed_count}": str(len(unsuccessful)),
        "{failed_recipients}": ", ".join(recipient.email for recipient in unsuccessful) or "None",
    }
    body = (template.summary_template if template else None) or DEFAULT_EMAIL_SUMMARY_TEMPLATE
    if body == LEGACY_EMAIL_SUMMARY_TEMPLATE:
        body = DEFAULT_EMAIL_SUMMARY_TEMPLATE
    subject = (template.summary_subject if template else None) or DEFAULT_EMAIL_SUMMARY_SUBJECT
    for placeholder, value in values.items():
        body = body.replace(placeholder, value)
    for placeholder, value in subject_values.items():
        subject = subject.replace(placeholder, value).replace("\r", " ").replace("\n", " ")
    # logger.info("Sending marketing summary to %s (campaign: %s)", to_addresses, campaign.campaign_name)
    try:
        result = await deliver(
            session, campaign, "marketing_summary", summary_when,
            to_addresses[0],
            subject, body,
            reply_to=campaign.from_email, cc=cc_addresses,
            to_addresses=to_addresses,
        )
        if result in {"Sent", "Failed"}:
            campaign.summary_sent_at = datetime.now(timezone.utc)
    except Exception:
        logger.exception("Delivery failed for campaign summary %s", campaign.campaign_name)


async def _tick_work():
    now = datetime.now(timezone.utc)
    async with AsyncSessionLocal() as session:
        notification_settings = list(await session.scalars(select(EmailNotificationSettings).where(
            EmailNotificationSettings.deleted_at.is_(None),
        )))
        activity_recipients = list(await session.scalars(select(ActivityNotificationRecipient).where(
            ActivityNotificationRecipient.deleted_at.is_(None),
        )))
    template_setting = next((row for row in notification_settings if row.recipient_type == "template"), None)
    remaining_mail = settings.MAIL_MAX_PER_TICK
    for model in (Task, Meeting, CalendarEvent, Call):
        try:
            await process_due_batch(model, now, template_setting, notification_settings, activity_recipients=activity_recipients)
        except Exception:
            logger.exception("Mail worker could not process due %s", model.__tablename__)
    if remaining_mail > 0:
        async with AsyncSessionLocal() as session:
            campaign_ids = list(await session.scalars(select(EmailMarketing.id).where(
                EmailMarketing.deleted_at.is_(None), EmailMarketing.status.in_(CAMPAIGN_STATES),
                or_(EmailMarketing.scheduled_at.is_(None), EmailMarketing.scheduled_at <= now),
            ).order_by(EmailMarketing.scheduled_at, EmailMarketing.id).limit(settings.MAIL_MAX_PER_TICK)))
        for campaign_id in campaign_ids:
            if remaining_mail <= 0:
                break
            try:
                remaining_mail -= await process_campaign(campaign_id, remaining_mail, notification_settings)
            except Exception:
                logger.exception("Mail worker could not process campaign %s", campaign_id)
    async with AsyncSessionLocal() as session:
        completed_ids = list(await session.scalars(select(EmailMarketing.id).where(
            EmailMarketing.deleted_at.is_(None),
            EmailMarketing.status.in_(("Email Sent", "Partially Sent", "Failed")),
            EmailMarketing.summary_sent_at.is_(None),
        ).order_by(EmailMarketing.sent_at, EmailMarketing.id).limit(settings.MAIL_MAX_PER_TICK)))
    for campaign_id in completed_ids:
        try:
            async with AsyncSessionLocal() as session, session.begin():
                campaign = await session.get(EmailMarketing, campaign_id)
                if campaign:
                    recipients = list(await session.scalars(select(EmailMarketingRecipient).where(
                        EmailMarketingRecipient.email_marketing_id == campaign.id,
                    )))
                    await send_campaign_summary(session, campaign, recipients, notification_settings)
        except Exception:
            logger.exception("Mail worker could not send campaign summary for %s", campaign_id)
    from yo.services.calendar_mail import sweep_calendar_mail  # local import avoids a circular import
    await sweep_calendar_mail()
    await process_inventory_mail(now, settings.MAIL_MAX_PER_TICK)


ADVISORY_LOCK_KEY = 735921864203


async def tick() -> bool:
    """Run one tick only when this process owns the PostgreSQL worker lock."""
    async with engine.connect() as connection:
        acquired = await connection.scalar(
            text("SELECT pg_try_advisory_lock(:lock_key)"), {"lock_key": ADVISORY_LOCK_KEY},
        )
        await connection.commit()
        if not acquired:
            logger.info("Skipping mail tick because another worker holds the advisory lock")
            return False
        try:
            await _tick_work()
            return True
        finally:
            try:
                await connection.execute(
                    text("SELECT pg_advisory_unlock(:lock_key)"), {"lock_key": ADVISORY_LOCK_KEY},
                )
                await connection.commit()
            except Exception:
                await connection.invalidate()
                logger.exception("Could not release mail worker advisory lock")


def calculate_sleep_seconds(next_moment, now, poll_seconds, max_idle_seconds, active=False):
    if active:
        return poll_seconds
    if next_moment is None:
        return max_idle_seconds
    seconds = (next_moment - now).total_seconds()
    return min(max(seconds, poll_seconds), max_idle_seconds)


async def seconds_until_next_work(max_idle_seconds=None) -> float:
    now = datetime.now(timezone.utc)
    max_idle = max_idle_seconds if max_idle_seconds is not None else settings.MAIL_MAX_IDLE_SECONDS
    async with AsyncSessionLocal() as session:
        active_campaign = await session.scalar(select(exists(select(EmailMarketing.id).where(
            EmailMarketing.deleted_at.is_(None), EmailMarketing.status.in_(("Queued", "Sending")),
        ))))
        active_delivery = await session.scalar(select(exists(select(MailDelivery.id).where(
            MailDelivery.status == "Pending",
            or_(MailDelivery.next_attempt_at.is_(None), MailDelivery.next_attempt_at <= now),
        ))))
        pending_new = select(CalendarEventGuest.id).join(
            CalendarEvent, CalendarEventGuest.event_id == CalendarEvent.id,
        ).where(
            CalendarEvent.deleted_at.is_(None), CalendarEventGuest.is_removed.is_(False),
            CalendarEventGuest.is_organizer.is_(False),
            CalendarEventGuest.notified_sequence < CalendarEvent.sequence,
        )
        pending_cancel = select(CalendarEventGuest.id).where(
            or_(CalendarEventGuest.is_removed.is_(True)),
            CalendarEventGuest.is_organizer.is_(False),
            CalendarEventGuest.notified_sequence >= 0,
            CalendarEventGuest.cancel_sent.is_(False),
        )
        pending_calendar = await session.scalar(select(exists(pending_new.union(pending_cancel))))
        active_inventory = await session.scalar(select(func.min(InventoryMail.scheduled_at)).where(
            InventoryMail.status.in_(("Queued", "Scheduled")),
        ))
        if active_campaign or active_delivery or pending_calendar:
            return settings.MAIL_POLL_SECONDS
        moments = [active_inventory]
        for model in (Task, Meeting, Call, CalendarEvent):
            moments.append(await session.scalar(select(func.min(model.next_reminder_at)).where(
                model.deleted_at.is_(None), model.next_reminder_at.is_not(None),
            )))
        moments.append(await session.scalar(select(func.min(EmailMarketing.scheduled_at)).where(
            EmailMarketing.deleted_at.is_(None), EmailMarketing.status == "Scheduled",
            EmailMarketing.scheduled_at.is_not(None),
        )))
        moments.append(await session.scalar(select(func.min(MailDelivery.next_attempt_at)).where(
            MailDelivery.status == "Pending", MailDelivery.next_attempt_at.is_not(None),
        )))
    earliest = min((moment for moment in moments if moment is not None), default=None)
    return calculate_sleep_seconds(earliest, now, settings.MAIL_POLL_SECONDS, max_idle)


async def _listen_for_wakeups(stop: asyncio.Event, wake: asyncio.Event, listener_ready: asyncio.Event):
    dsn = settings.DATABASE_URL.replace("postgresql+asyncpg://", "postgresql://", 1)
    while not stop.is_set():
        connection = None
        try:
            connection = await asyncpg.connect(dsn)
            await connection.add_listener("mail_worker_wake", lambda *_: wake.set())
            listener_ready.set()
            wake.set()
            while not stop.is_set() and not connection.is_closed():
                try:
                    await asyncio.wait_for(stop.wait(), timeout=30)
                except asyncio.TimeoutError:
                    pass
        except Exception:
            listener_ready.clear()
            logger.warning("Mail worker LISTEN connection is unavailable; using fallback polling", exc_info=True)
        finally:
            listener_ready.clear()
            if connection is not None and not connection.is_closed():
                await connection.close()
        if not stop.is_set():
            try:
                await asyncio.wait_for(stop.wait(), timeout=30)
            except asyncio.TimeoutError:
                pass


async def _wait_for_wakeup(stop: asyncio.Event, wake: asyncio.Event, timeout: float):
    if wake.is_set():
        wake.clear()
        return
    stop_task = asyncio.create_task(stop.wait())
    wake_task = asyncio.create_task(wake.wait())
    done, pending = await asyncio.wait(
        {stop_task, wake_task}, timeout=timeout, return_when=asyncio.FIRST_COMPLETED,
    )
    for task in pending:
        task.cancel()
    if pending:
        await asyncio.gather(*pending, return_exceptions=True)
    if wake_task in done:
        wake.clear()


async def run_mail_worker(stop: asyncio.Event):
    wake = asyncio.Event()
    listener_ready = asyncio.Event()
    listener_task = asyncio.create_task(_listen_for_wakeups(stop, wake, listener_ready))
    try:
        while not stop.is_set():
            tick_failed = False
            try:
                await tick()
            except Exception:
                tick_failed = True
                logger.exception("Mail worker iteration failed")
            if stop.is_set():
                break
            if tick_failed:
                timeout = settings.MAIL_POLL_SECONDS
            else:
                max_idle = settings.MAIL_MAX_IDLE_SECONDS
                if not listener_ready.is_set():
                    max_idle = min(max_idle, 300)
                try:
                    timeout = await seconds_until_next_work(max_idle)
                except Exception:
                    logger.exception("Could not calculate next mail worker wake-up")
                    timeout = settings.MAIL_POLL_SECONDS
            await _wait_for_wakeup(stop, wake, timeout)
    finally:
        listener_task.cancel()
        try:
            await listener_task
        except asyncio.CancelledError:
            pass
