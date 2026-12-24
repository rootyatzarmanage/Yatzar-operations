import json
import logging
from datetime import datetime, timezone
from html import escape
from pathlib import Path
from uuid import UUID

from bs4 import BeautifulSoup, Comment
from sqlalchemy import select
from starlette.concurrency import run_in_threadpool

from yo.core.database.session import AsyncSessionLocal
from yo.core.email import default_smtp_config, send_email
from yo.core.exceptions import AppException
from yo.models.activity_notification_recipient import ActivityNotificationRecipient
from yo.models.contact import Contact
from yo.models.inventory import InventoryDocument, InventoryMail
from yo.models.workspace import Workspace
from yo.schemas.requests.inventory import InventoryProgressInput

logger = logging.getLogger(__name__)

DEFAULT_TEMPLATES = {
    item["code"]: {**item, "version": 1, "builtin": True, "subject": item.get("subject") or "",
                   "versioned": item.get("versioned", True), "fy": item.get("fy", False),
                   "internal": item.get("internal", False), "params": item.get("params", []), "defaults": {}}
    for item in json.loads((Path(__file__).with_name("inventory_templates.json")).read_text(encoding="utf-8"))
}

def document_can_be_attached(document, settings):
    if document.status == "Void":
        return False
    template = settings.get("templates", {}).get(document.code) or DEFAULT_TEMPLATES.get(document.code)
    if (document.meta or {}).get("internal") is True or (template and template.get("internal")):
        return False
    if (document.meta or {}).get("internal") is False:
        return True
    if not template:
        return False
    version = next((version for version in [template, *template.get("history", [])]
                    if version["version"] == document.template_version), None)
    return version is not None and not version.get("internal", False)


DEFAULT_PROGRESS = InventoryProgressInput.model_validate_json(
    Path(__file__).with_name("inventory_progress.json").read_text(encoding="utf-8")
).model_dump(mode="json")
SAFE_TAGS = set("a article b blockquote br caption col colgroup dd div dl dt em footer h1 h2 h3 h4 h5 header hr i li ol p section small span strong sub sup table tbody td th thead tfoot tr u ul".split())
PDF_STYLE = """
@page { size: A4; margin: 17mm; }
body { font: 10pt sans-serif; color: #202a36; line-height: 1.5; }
h1, h2, h3 { color: #174c77; break-after: avoid; }
table { width: 100%; border-collapse: collapse; margin: 8pt 0; }
td, th { padding: 4pt; vertical-align: top; }
.grid { font-size: 8.5pt; line-height: 1.25; }
.grid td, .grid th { border: 1px solid #cbd5e1; padding: 3pt; }
.grid.sm { font-size: 7.5pt; table-layout: fixed; }
.grid.sm td, .grid.sm th { padding: 2pt; overflow-wrap: anywhere; }
.grid th, .grid tr.grand td { background: #1f4e9a; color: white; font-weight: bold; }
.grid tr.sec td { background: #eaf0f8; color: #1f4e9a; font-weight: bold; }
.grid tr.tot td { font-weight: bold; }
th { background: #edf4f9; text-align: left; } tr { break-inside: avoid; }
.r { text-align: right; }.ref,.muted,.lh-addr { color: #536477; }
.lh { border-bottom: 1px solid #cbd5e1; padding-bottom: 8pt; }
.lh-name { font-weight: bold; font-size: 13pt; }
.ph { background: #fff2b4; } .ft { margin-top: 12pt; color: #536477; }
"""


def clean_html(value, *, template=False):
    soup = BeautifulSoup(value, "html.parser")
    for tag in soup.find_all(("script", "style", "iframe", "object", "embed", "svg", "math", "textarea")):
        tag.decompose()
    for comment in soup.find_all(string=lambda value: isinstance(value, Comment)):
        comment.extract()
    for tag in soup.find_all(True):
        if tag.name not in SAFE_TAGS:
            tag.unwrap()
            continue
        attributes = {}
        for key in ("class", "colspan", "rowspan", "width", "start"):
            if key in tag.attrs:
                attributes[key] = tag[key]
        href = str(tag.get("href", ""))
        if tag.name == "a" and (href.lower().startswith(("https://", "http://", "mailto:")) or (template and href.startswith("{{"))):
            attributes["href"] = href
        tag.attrs = attributes
    return str(soup)


def unique_addresses(values, exclude=()):
    seen = {address.casefold() for address in exclude}
    addresses = []
    for value in values:
        address = str(value).strip().casefold()
        if address and address not in seen:
            addresses.append(address)
            seen.add(address)
    return addresses


def effective_progress(settings):
    return settings.get("progress") or DEFAULT_PROGRESS


def progress_items(settings):
    return [step for stage in effective_progress(settings)["stages"] for step in stage["steps"]]


def matching_progress_items(items, code, milestone=None):
    return [
        step for step in items
        if step.get("completion_template") == code
        and (not step.get("invoice_milestone") or milestone in (step["invoice_milestone"], "ALL"))
    ]


def update_progress(contact, code, meta, day, settings):
    items = progress_items(settings)
    matches = matching_progress_items(items, code, meta.get("milestone"))
    if not matches:
        return
    profile = contact.inventory_profile or {}
    steps = dict(profile.get("steps", {})) if "steps" in profile else {
        step["id"]: {"done": True} for step in items if step.get("initially_complete")
    }
    changed = False
    for item in matches:
        key = item["id"]
        value = steps.get(key, {})
        if not value.get("done"):
            steps[key] = {**value, "done": True, "na": False, "date": day}
            changed = True
    if changed:
        contact.inventory_profile = {**profile, "steps": steps, "version": profile.get("version", 0) + 1}


def make_pdf(html):
    from weasyprint import HTML

    def reject_external(*args, **kwargs):
        raise ValueError("External resources are disabled for inventory PDFs.")

    return HTML(string=f'<meta charset="utf-8"><style>{PDF_STYLE}</style>{html}',
                url_fetcher=reject_external).write_pdf(presentational_hints=True)


async def deliver_inventory_mail(mail_id):
    async with AsyncSessionLocal() as session:
        row = await session.scalar(select(InventoryMail).where(
            InventoryMail.id == mail_id, InventoryMail.status.in_(("Queued", "Scheduled")),
            InventoryMail.scheduled_at <= datetime.now(timezone.utc),
        ).with_for_update(skip_locked=True))
        if row is None:
            return
        row.status = "Sending"
        # Commit the claim before SMTP. An interrupted handoff requires review
        # rather than an automatic retry that might deliver a second copy.
        await session.commit()
        delivered = []
        rejected = []
        handoff_started = False
        attachments = []
        config = None
        docs = []
        try:
            from yo.services.mail_worker import employee_smtp, workspace_smtp

            workspace = await session.get(Workspace, row.workspace_id)
            contact = await session.get(Contact, row.contact_id)
            if (not workspace or workspace.deleted_at or workspace.status != "Enabled"
                or not contact or contact.deleted_at or contact.workspace_id != row.workspace_id):
                raise AppException("The record or workspace is no longer available.", 409)
            config = (await employee_smtp(session, row.created_by) if row.sender == "user"
                      else await workspace_smtp(session, row.workspace_id))
            if config is None:
                if workspace.mail_status != "Enabled":
                    raise AppException("Workspace mail is disabled.", 409)
                config = default_smtp_config()
            if not config["host"]:
                raise AppException("SMTP is not configured.", 409)
            config = {
                **config,
                "envelope_from": config["from_address"],
            }

            # Non-workspace senders keep their selected address as Reply-To
            # while sending through the configured SMTP account.
            reply_to = (row.from_address if row.sender != "workspace"
                        and row.from_address.lower() != config["from_address"].lower() else None)
            if row.attachment_ids:
                docs = list(await session.scalars(select(InventoryDocument).where(
                    InventoryDocument.id.in_([UUID(value) for value in row.attachment_ids]),
                    InventoryDocument.contact_id == row.contact_id,
                    InventoryDocument.workspace_id == row.workspace_id,
                )))
                if len(docs) != len(row.attachment_ids) or any(doc.status == "Void" for doc in docs):
                    raise AppException("An attachment is no longer available.", 409)
                for doc in docs:
                    if not document_can_be_attached(doc, workspace.inventory_settings or {}):
                        raise AppException("An attachment is internal or its sharing status could not be verified.", 409)
                    filename = f"{doc.reference}-R{doc.revision}.pdf"
                    attachments.append((filename, "application", "pdf", await run_in_threadpool(make_pdf, doc.html)))
            handoff_started = True
            refused = await send_email(
                ", ".join(row.to_emails), row.subject, row.html, smtp_config=config, reply_to=reply_to,
                cc=row.cc_emails, bcc=row.bcc_emails, attachments=attachments, message_id=f"<inventory-{row.id}@{row.from_address.split('@')[-1]}>",
            )
            rejected = list(refused)
            delivered = [address for address in (*row.to_emails, *row.cc_emails, *row.bcc_emails) if address not in refused]
            row.status = "Partially Sent" if rejected else "Sent"
            if rejected:
                row.error = "SMTP rejected one or more recipient addresses."
            settings = workspace.inventory_settings or {}
            if row.template_code and delivered and matching_progress_items(progress_items(settings), row.template_code):
                current = await session.get(Contact, row.contact_id, populate_existing=True, with_for_update=True)
                if current and not current.deleted_at and current.workspace_id == row.workspace_id:
                    update_progress(current, row.template_code, {}, datetime.now(timezone.utc).date().isoformat(), settings)
            for doc in docs:
                if doc.status == "Issued" and delivered:
                    doc.status = "Sent"
        except Exception as exc:
            logger.exception("Inventory mail delivery failed for %s", mail_id)
            row.status = "Failed"
            row.error = str(exc)[:500] if isinstance(exc, AppException) else "Delivery failed. Check the mail worker logs."
        row.completed_at = datetime.now(timezone.utc)
        await session.commit()
        if config is None:
            row.summary_status = "Skipped"
            await session.commit()
            return
        # An SMTP exception can follow server acceptance. Avoid sending another
        # copy to primary recipients until their original delivery is known.
        copy_already_sent = (
            [*row.to_emails, *row.cc_emails, *row.bcc_emails] if handoff_started and row.status == "Failed" else delivered
        )
        await send_inventory_summary(session, row, config, delivered, rejected, copy_already_sent, attachments)


async def send_inventory_summary(session, row, config, delivered, rejected, copy_already_sent, attachments):
    recipients = list(await session.scalars(select(ActivityNotificationRecipient).where(
        ActivityNotificationRecipient.activity_type == "inventory",
        ActivityNotificationRecipient.deleted_at.is_(None),
    ).order_by(ActivityNotificationRecipient.email)))
    to = unique_addresses([recipient.email for recipient in recipients if recipient.recipient_type == "to"])
    cc = unique_addresses([recipient.email for recipient in recipients if recipient.recipient_type == "cc"], to)
    if not to and not cc:
        row.summary_status = "Skipped"
        await session.commit()
        return
    visible_rejections = [address for address in rejected if address not in row.bcc_emails]
    rejected_detail = f"Rejected: {escape(', '.join(visible_rejections))}." if visible_rejections else ""
    summary = (
        f"<h2>Inventory email delivery summary</h2><p><b>Subject:</b> {escape(row.subject)}</p>"
        f"<p><b>From:</b> {escape(row.from_address)}<br><b>To:</b> {escape(', '.join(row.to_emails))}"
        f"<br><b>Cc:</b> {escape(', '.join(row.cc_emails))}</p>"
        f"<p><b>Status:</b> {escape(row.status)}. Delivered to {len(delivered)} address(es). "
        f"{rejected_detail}</p>"
    )
    row.summary_status = "Sending"
    await session.commit()
    failures = False
    for needs_copy in (False, True):
        group_to = [email for email in to if (email not in copy_already_sent) == needs_copy]
        group_cc = [email for email in cc if (email not in copy_already_sent) == needs_copy]
        if not group_to and not group_cc:
            continue
        if not group_to:
            group_to, group_cc = group_cc[:1], group_cc[1:]
        try:
            refused = await send_email(
                ", ".join(group_to), f"Inventory summary: {row.subject}"[:500],
                summary + (f"<hr><h3>Original message</h3><blockquote>{row.html}</blockquote>" if needs_copy else ""),
                smtp_config=config, cc=group_cc, attachments=attachments if needs_copy else None,
                message_id=f"<inventory-summary-{row.id}-{int(needs_copy)}@{row.from_address.split('@')[-1]}>",
            )
            failures = failures or bool(refused)
        except Exception:
            logger.exception("Inventory summary delivery failed for %s", row.id)
            failures = True
    row.summary_status = "Failed" if failures else "Sent"
    await session.commit()


async def process_inventory_mail(now, limit):
    async with AsyncSessionLocal() as session:
        ids = list(await session.scalars(select(InventoryMail.id).where(
            InventoryMail.status.in_(("Queued", "Scheduled")), InventoryMail.scheduled_at <= now,
        ).order_by(InventoryMail.scheduled_at).limit(limit)))
    for mail_id in ids:
        try:
            await deliver_inventory_mail(mail_id)
        except Exception:
            logger.exception("Unable to process inventory mail %s", mail_id)
