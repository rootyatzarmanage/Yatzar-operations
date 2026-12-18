"""SMTP transport adapted from Internship-Backend/base/ycpa/core/email.py.

Use the standard-library SMTP client in a thread so no additional package is
required and blocking network I/O never runs on FastAPI's event loop.
"""
import logging
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr, getaddresses, make_msgid

from starlette.concurrency import run_in_threadpool

from yo.core.config import settings
from yo.core.exceptions import AppException

logger = logging.getLogger(__name__)


def smtp_configured() -> bool:
    return bool(settings.MAIL_HOST and settings.MAIL_FROM_ADDRESS)


def default_smtp_config() -> dict:
    return {
        "mailer": settings.MAIL_MAILER, "host": settings.MAIL_HOST, "port": settings.MAIL_PORT,
        "username": settings.MAIL_USERNAME, "password": settings.MAIL_PASSWORD,
        "encryption": settings.MAIL_ENCRYPTION, "from_address": settings.MAIL_FROM_ADDRESS,
        "from_name": settings.MAIL_FROM_NAME,
    }


def _send(to: str, subject: str, html_body: str, reply_to: str | None, message_id: str | None,
          calendar=None, smtp_config: dict | None = None, cc: list[str] | None = None,
          attachments: list[tuple[str, str, str, bytes]] | None = None, bcc: list[str] | None = None):
    cfg = smtp_config or default_smtp_config()
    if (cfg["mailer"] or "").lower() != "smtp" or not (cfg["host"] and cfg["from_address"]):
        raise RuntimeError("Configure mailer=smtp, host and from address.")
    encryption = (cfg["encryption"] or "").lower()
    if encryption not in {"tls", "starttls", "ssl", "smtps", "none", ""}:
        raise RuntimeError("MAIL_ENCRYPTION must be TLS, SSL or none.")
    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = formataddr((cfg["from_name"], cfg["from_address"]))
    to_addresses = [address.strip() for _, address in getaddresses([to]) if address.strip()]
    cc_addresses = [address.strip() for _, address in getaddresses(cc or []) if address.strip()]
    bcc_addresses = [address.strip() for _, address in getaddresses(bcc or []) if address.strip()]
    # A single SMTP message with all recipients avoids sending a duplicate copy
    # to each Cc recipient when a campaign has multiple To recipients.
    all_addresses = list(dict.fromkeys(address.lower() for address in (*to_addresses, *cc_addresses, *bcc_addresses)))
    if not to_addresses or not all_addresses:
        raise ValueError("At least one valid email recipient is required.")
    message["To"] = ", ".join(to_addresses)
    if cc_addresses:
        message["Cc"] = ", ".join(cc_addresses)
    message["Message-ID"] = message_id or make_msgid()
    if reply_to:
        message["Reply-To"] = reply_to
    message.set_content("This message contains an HTML version. Please use an HTML-capable email client.")
    message.add_alternative(html_body, subtype="html")
    if calendar:
        method, ics = calendar
        message.add_alternative(ics, subtype="calendar", params={"method": method})
        message.add_attachment(ics.encode(), maintype="application", subtype="ics", filename="invite.ics")
    for filename, maintype, subtype, content in attachments or []:
        message.add_attachment(content, maintype=maintype, subtype=subtype, filename=filename)
    context = ssl.create_default_context()
    implicit_tls = encryption in {"ssl", "smtps"}
    smtp_class = smtplib.SMTP_SSL if implicit_tls else smtplib.SMTP
    options = {"timeout": settings.MAIL_TIMEOUT}
    if implicit_tls:
        options["context"] = context
    with smtp_class(cfg["host"], cfg["port"], **options) as smtp:
        if encryption in {"tls", "starttls"}:
            smtp.starttls(context=context)
        if cfg["username"]:
            smtp.login(cfg["username"], cfg["password"])
        return smtp.send_message(message, from_addr=cfg.get("envelope_from") or cfg["from_address"], to_addrs=all_addresses)


async def send_email(to: str, subject: str, html_body: str, *, reply_to: str | None = None,
                     message_id: str | None = None, calendar=None,
                     smtp_config: dict | None = None, cc: list[str] | None = None,
                     attachments: list[tuple[str, str, str, bytes]] | None = None, bcc: list[str] | None = None) -> dict:
    try:
        return await run_in_threadpool(_send, to, subject, html_body, reply_to, message_id, calendar, smtp_config, cc, attachments, bcc)
    except Exception:
        logger.exception("SMTP delivery failed")
        raise AppException("SMTP delivery failed. Check mail configuration and backend logs.", 502) from None
