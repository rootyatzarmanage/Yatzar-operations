import json
from copy import deepcopy
from datetime import datetime, timezone
from html import escape
from pathlib import Path
from uuid import UUID

from fastapi import APIRouter, File, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import select

from yo.core.auth.dependencies import CurrentUser
from yo.core.database import DatabaseSession
from yo.core.exceptions import AppException, ConflictException
from yo.core.mail_worker_notify import notify_mail_worker
from yo.core.schemas.responses import SuccessResponse
from yo.models.contact import Contact
from yo.models.inventory import InventoryDocument, InventoryFile, InventoryMail
from yo.models.workspace import Workspace
from yo.schemas.requests.inventory import (
    DocumentStatusInput, InventoryBatchMailInput, InventoryColumnsInput, InventoryMailInput, InventoryProfileInput,
    InventorySettingsInput, IssueDocumentInput, ProductInput, TemplateInput,
)
from yo.schemas.responses.inventory import DocumentResponse, InventoryMailResponse
from yo.services.inventory import clean_html, unique_addresses, update_progress
from yo.services.role import RoleService
from yo.services.workspace import WorkspaceService
from yo.core.storage import STORAGE_DIR
from uuid import uuid4

router = APIRouter(prefix="/inventory/{workspace_id}", tags=["Inventory"])
MAX_RECORD_FILE_SIZE = 25 * 1024 * 1024
DEFAULT_TEMPLATES = {
    item["code"]: {**item, "version": 1, "builtin": True, "subject": item.get("subject") or "",
                   "versioned": item.get("versioned", True), "fy": item.get("fy", False),
                   "internal": item.get("internal", False), "params": item.get("params", []), "defaults": {}}
    for item in json.loads((Path(__file__).parents[3] / "services" / "inventory_templates.json").read_text(encoding="utf-8"))
}
STAGE_MENUS = {"contact": "contacts", "lead": "leads", "customer": "customers"}


async def inventory_workspace(session, user, workspace_id, action="view", *, lock=False):
    roles = RoleService(session)
    await roles.check_permission(user, "inventory", "view")
    if action != "view":
        await roles.check_permission(user, "inventory", action)
    await WorkspaceService(session).ensure_access(user.id, workspace_id)
    query = select(Workspace).where(Workspace.id == workspace_id)
    if lock:
        query = query.with_for_update()
    return await session.scalar(query)


async def inventory_contact(session, user, workspace_id, contact_id, action="view", *, lock=False):
    query = select(Contact).where(Contact.id == contact_id, Contact.workspace_id == workspace_id, Contact.deleted_at.is_(None))
    if lock:
        query = query.with_for_update()
    contact = await session.scalar(query)
    if contact is None:
        raise AppException("The CRM record was not found in this workspace.", 404)
    await RoleService(session).check_permission(user, STAGE_MENUS[contact.stage], action)
    return contact


def effective_templates(settings):
    hidden = set(settings.get("hidden_template_codes", []))
    custom = settings.get("templates", {})
    templates = {code: value for code, value in DEFAULT_TEMPLATES.items() if code not in hidden and code not in custom}
    return {**templates, **custom}


@router.get("")
async def get_inventory(workspace_id: UUID, session: DatabaseSession, current_user: CurrentUser):
    workspace = await inventory_workspace(session, current_user, workspace_id)
    config = workspace.inventory_settings or {}
    return SuccessResponse(data={
        "products": list(config.get("products", {}).values()),
        "columns": config.get("columns", {}),
        "templates": list(effective_templates(config).values()),
        "company": config.get("company", {}),
        "rate": config.get("rate"),
        "workspace_from": workspace.mail_from_address,
        "user_from": current_user.email,
    })


@router.put("/products/{product_id}")
async def put_product(workspace_id: UUID, product_id: UUID, payload: ProductInput, session: DatabaseSession, current_user: CurrentUser):
    workspace = await inventory_workspace(session, current_user, workspace_id, lock=True)
    if product_id != payload.id or not payload.name.strip():
        raise AppException("Enter a valid product name and ID.", 422)
    config = deepcopy(workspace.inventory_settings or {})
    products = config.setdefault("products", {})
    key = str(product_id)
    await RoleService(session).check_permission(current_user, "inventory", "update" if key in products else "create")
    products[key] = payload.model_dump(mode="json")
    workspace.inventory_settings = config
    return SuccessResponse(data=products[key])


@router.delete("/products/{product_id}")
async def remove_product(workspace_id: UUID, product_id: UUID, session: DatabaseSession, current_user: CurrentUser):
    workspace = await inventory_workspace(session, current_user, workspace_id, "delete", lock=True)
    config = deepcopy(workspace.inventory_settings or {})
    config.get("products", {}).pop(str(product_id), None)
    workspace.inventory_settings = config
    return SuccessResponse(data=True)


@router.put("/settings")
async def put_settings(workspace_id: UUID, payload: InventorySettingsInput, session: DatabaseSession, current_user: CurrentUser):
    workspace = await inventory_workspace(session, current_user, workspace_id, "update", lock=True)
    rate = payload.rate
    if (len({plan.name for plan in rate.plans}) != len(rate.plans)
        or len({item.k for item in rate.optional}) != len(rate.optional)
        or len({row[0] for row in rate.years}) != len(rate.years)
        or len({row[0] for row in rate.vol}) != len(rate.vol)
        or any(row[0] < 1 or not 0 <= row[1] <= 1 for row in rate.years)
        or any(row[0] < 0 or not 0 <= row[1] <= 1 for row in rate.vol)
        or any(not 0 <= value < float("inf") for value in rate.tiers.values())
        or any(isinstance(value, bool) != (key == "lut") for key, value in payload.company.items())):
        raise AppException("Check plan names, pricing, discount thresholds and company settings.", 422)
    config = payload.model_dump(mode="json")
    config["rate"]["vol"].sort(key=lambda row: row[0])
    config["rate"]["plans"].sort(key=lambda plan: plan["max"])
    workspace.inventory_settings = {**(workspace.inventory_settings or {}), **config}
    return SuccessResponse(data=config)


COLUMN_FIELDS = {
    "products": {"name": "text", "model": "text", "category": "text", "description": "text",
                 "skus": "number", "q1": "yesno", "q2": "yesno", "formats": "number", "active": "status"},
    "plans": {"name": "text", "max": "number", "onb": "number", "host": "number", "per": "number"},
    "years": {"years": "number", "discount": "percent"},
    "vol": {"minimum": "number", "discount": "percent"},
    "optional": {"name": "text", "rate": "number", "unit": "text"},
    "rate": {"version": "text", "date": "date", "tier_simple": "number", "tier_standard": "number", "tier_complex": "number",
             "inclSku": "number", "sku": "number", "existing": "number", "change": "number", "batch": "number",
             "validity": "number", "payDays": "number", "gst": "percent", "fmtPct": "percent", "expressPct": "percent", "renewCap": "percent"},
    "company": {"name": "text", "addr": "text", "cin": "text", "gstin": "text", "pan": "text", "email": "text", "phone": "text",
                "web": "text", "signatory": "text", "signTitle": "text", "udyam": "text", "sac": "text", "projectLead": "text",
                "lutArn": "text", "lutValidTo": "date", "bankHolder": "text", "bank": "text", "branch": "text", "account": "text",
                "accType": "text", "ifsc": "text", "micr": "text", "swift": "text", "bankAddress": "text", "intermediary": "text"},
}
DOCUMENT_MAIL_REFS = {"DCN": "CALL", "NDA": "NDA", "MOU": "MOU", "QUO": "QUOTE", "AGR": "AGREEMENT", "OCF": "ORDER", "INV": "INVOICE"}
REQUIRED_COLUMNS = {"products": "name", "plans": "name", "years": "years", "vol": "minimum", "optional": "name"}


@router.put("/columns/{group}")
async def put_inventory_columns(workspace_id: UUID, group: str, payload: InventoryColumnsInput, session: DatabaseSession, current_user: CurrentUser):
    workspace = await inventory_workspace(session, current_user, workspace_id, "update", lock=True)
    fields = COLUMN_FIELDS.get(group)
    if fields is None:
        raise AppException("Unknown inventory table.", 404)
    keys = {column.key for column in payload.columns}
    required = REQUIRED_COLUMNS.get(group)
    if ((required and required not in keys) or len(keys) != len(payload.columns)
        or any(not column.label.strip() or (
            fields.get(column.key) != column.type if column.key in fields else not column.key.startswith("custom_")
        ) for column in payload.columns)):
        raise AppException("Keep the required column and use unique, valid column names and keys.", 422)
    config = deepcopy(workspace.inventory_settings or {})
    columns = payload.model_dump(mode="json")["columns"]
    config.setdefault("columns", {})[group] = columns
    workspace.inventory_settings = config
    return SuccessResponse(data=columns)


@router.put("/templates/{code}")
async def put_template(workspace_id: UUID, code: str, payload: TemplateInput, session: DatabaseSession, current_user: CurrentUser):
    workspace = await inventory_workspace(session, current_user, workspace_id, lock=True)
    if code != payload.code or not payload.name.strip():
        raise AppException("Enter a template name and valid code.", 422)
    config = deepcopy(workspace.inventory_settings or {})
    templates = config.setdefault("templates", {})
    previous = effective_templates(config).get(code)
    await RoleService(session).check_permission(current_user, "inventory", "update" if previous else "create")
    version = previous["version"] if previous else 0
    if payload.expected_version != version:
        raise ConflictException("The template changed. Reload it before saving a new version.")
    values = payload.model_dump(exclude={"expected_version"})
    values["body"] = clean_html(values["body"], template=True)
    if not values["body"].strip():
        raise AppException("Enter content for the template.", 422)
    history = previous.get("history", []) if previous else []
    if previous:
        history = [*history, {key: value for key, value in previous.items() if key != "history"}][-20:]
    values.update(version=version + 1, builtin=code in DEFAULT_TEMPLATES, history=history)
    config["hidden_template_codes"] = [item for item in config.get("hidden_template_codes", []) if item != code]
    templates[code] = values
    workspace.inventory_settings = config
    return SuccessResponse(data=values)


@router.delete("/templates/{code}")
async def remove_template(workspace_id: UUID, code: str, session: DatabaseSession, current_user: CurrentUser):
    workspace = await inventory_workspace(session, current_user, workspace_id, "delete", lock=True)
    config = deepcopy(workspace.inventory_settings or {})
    config.get("templates", {}).pop(code, None)
    if code in DEFAULT_TEMPLATES:
        config["hidden_template_codes"] = list({*config.get("hidden_template_codes", []), code})
    workspace.inventory_settings = config
    return SuccessResponse(data=True)


@router.get("/records/{contact_id}")
async def get_inventory_record(workspace_id: UUID, contact_id: UUID, session: DatabaseSession, current_user: CurrentUser):
    await inventory_workspace(session, current_user, workspace_id)
    contact = await inventory_contact(session, current_user, workspace_id, contact_id)
    documents = await session.scalars(select(InventoryDocument).where(
        InventoryDocument.contact_id == contact_id, InventoryDocument.workspace_id == workspace_id,
    ).order_by(InventoryDocument.issued_at, InventoryDocument.revision))
    mails = await session.scalars(select(InventoryMail).where(
        InventoryMail.contact_id == contact_id, InventoryMail.workspace_id == workspace_id,
    ).order_by(InventoryMail.created_at.desc()))
    files = await session.scalars(select(InventoryFile).where(
        InventoryFile.contact_id == contact_id, InventoryFile.workspace_id == workspace_id,
    ).order_by(InventoryFile.uploaded_at.desc()))
    full_name = " ".join(value for value in (contact.first_name, contact.last_name) if value)
    fields = {
        "legalName": contact.company or full_name, "shortName": contact.company or contact.first_name or "",
        "contactName": full_name, "signName": full_name, "contactEmail": contact.email or "",
        "contactPhone": " ".join(value for value in (contact.phone_country_code, contact.phone) if value),
        "addr1": contact.mailing_building or "", "addr2": contact.mailing_street or "",
        "city": contact.mailing_city or "", "pin": contact.mailing_zip or "",
        "country": contact.mailing_country or "India",
    }
    if fields["country"].casefold() != "india":
        fields.update(region="INTL", stateCode="")
    elif contact.mailing_state and contact.mailing_state.casefold() != "tamil nadu":
        fields.update(region="IN", stateCode="")
    return SuccessResponse(data={
        "stage": contact.stage, "defaults": fields, "profile": contact.inventory_profile,
        "documents": [DocumentResponse.model_validate(doc) for doc in documents],
        "files": [{"id": str(file.id), "name": file.name, "content_type": file.content_type, "size": file.size,
                   "uploaded_at": file.uploaded_at} for file in files],
        "mails": [InventoryMailResponse.model_validate(mail) for mail in mails],
    })


@router.post("/records/{contact_id}/files")
async def upload_inventory_file(workspace_id: UUID, contact_id: UUID, session: DatabaseSession,
                                current_user: CurrentUser, file: UploadFile = File(...)):
    await inventory_workspace(session, current_user, workspace_id, "create")
    await inventory_contact(session, current_user, workspace_id, contact_id, "update")
    name = Path((file.filename or "upload").replace("\\", "/")).name[:255]
    if not name or name in {".", ".."}:
        raise AppException("Choose a valid file.", 400)
    content = await file.read(MAX_RECORD_FILE_SIZE + 1)
    if not content:
        raise AppException("The file is empty.", 400)
    if len(content) > MAX_RECORD_FILE_SIZE:
        raise AppException("Files must be 25 MB or smaller.", 413)
    storage_name = f"{uuid4().hex}.bin"
    directory = STORAGE_DIR / "inventory-records" / str(workspace_id) / str(contact_id)
    directory.mkdir(parents=True, exist_ok=True)
    (directory / storage_name).write_bytes(content)
    row = InventoryFile(id=uuid4(), workspace_id=workspace_id, contact_id=contact_id, name=name,
        storage_name=storage_name, content_type=file.content_type or "application/octet-stream", size=len(content), uploaded_by=current_user.id)
    session.add(row)
    await session.flush()
    return SuccessResponse(data={"id": str(row.id), "name": row.name, "content_type": row.content_type,
        "size": row.size, "uploaded_at": row.uploaded_at})


@router.get("/records/{contact_id}/files/{file_id}")
async def download_inventory_file(workspace_id: UUID, contact_id: UUID, file_id: UUID,
                                  session: DatabaseSession, current_user: CurrentUser):
    await inventory_workspace(session, current_user, workspace_id)
    await inventory_contact(session, current_user, workspace_id, contact_id)
    row = await session.scalar(select(InventoryFile).where(InventoryFile.id == file_id,
        InventoryFile.workspace_id == workspace_id, InventoryFile.contact_id == contact_id))
    if row is None:
        raise AppException("Uploaded file not found.", 404)
    path = STORAGE_DIR / "inventory-records" / str(workspace_id) / str(contact_id) / row.storage_name
    if not path.is_file():
        raise AppException("Uploaded file is missing from storage.", 404)
    return FileResponse(path, media_type=row.content_type, filename=row.name)


@router.delete("/records/{contact_id}/files/{file_id}")
async def delete_inventory_file(workspace_id: UUID, contact_id: UUID, file_id: UUID,
                                session: DatabaseSession, current_user: CurrentUser):
    await inventory_workspace(session, current_user, workspace_id, "update")
    await inventory_contact(session, current_user, workspace_id, contact_id, "update")
    row = await session.scalar(select(InventoryFile).where(InventoryFile.id == file_id,
        InventoryFile.workspace_id == workspace_id, InventoryFile.contact_id == contact_id).with_for_update())
    if row is None:
        raise AppException("Uploaded file not found.", 404)
    path = STORAGE_DIR / "inventory-records" / str(workspace_id) / str(contact_id) / row.storage_name
    path.unlink(missing_ok=True)
    await session.delete(row)
    return SuccessResponse(data=True)


@router.put("/records/{contact_id}/profile")
async def put_inventory_profile(workspace_id: UUID, contact_id: UUID, payload: InventoryProfileInput, session: DatabaseSession, current_user: CurrentUser):
    await inventory_workspace(session, current_user, workspace_id, "update")
    contact = await inventory_contact(session, current_user, workspace_id, contact_id, "update", lock=True)
    if payload.version != (contact.inventory_profile or {}).get("version", 0):
        raise ConflictException("The record changed. Reload before saving.")
    if len(payload.model_dump_json()) > 500000:
        raise AppException("Inventory details exceed the record size limit.", 422)
    values = payload.model_dump(mode="json")
    values["version"] += 1
    contact.inventory_profile = values
    return SuccessResponse(data=values)


@router.post("/records/{contact_id}/documents")
async def issue_inventory_document(workspace_id: UUID, contact_id: UUID, payload: IssueDocumentInput, session: DatabaseSession, current_user: CurrentUser):
    workspace = await inventory_workspace(session, current_user, workspace_id, "create", lock=True)
    contact = await inventory_contact(session, current_user, workspace_id, contact_id, "update", lock=True)
    match = await session.get(InventoryDocument, payload.id)
    if match:
        if match.contact_id != contact_id or match.workspace_id != workspace_id:
            raise ConflictException("Document request ID is already in use.")
        return SuccessResponse(data=DocumentResponse.model_validate(match))
    config = deepcopy(workspace.inventory_settings or {})
    template = effective_templates(config).get(payload.code)
    if not template or template["kind"] != "doc" or template["version"] != payload.template_version:
        raise ConflictException("Reload the document template before issuing.")
    now = datetime.now(timezone.utc)
    reference = None
    revision = 1
    if template["versioned"] and not payload.new_reference:
        previous = await session.scalar(select(InventoryDocument).where(
            InventoryDocument.workspace_id == workspace_id, InventoryDocument.contact_id == contact_id,
            InventoryDocument.code == payload.code, InventoryDocument.status != "Void",
        ).order_by(InventoryDocument.issued_at.desc()).limit(1))
        if previous:
            reference = previous.reference
            revisions = list(await session.scalars(select(InventoryDocument).where(
                InventoryDocument.workspace_id == workspace_id, InventoryDocument.reference == reference,
            ).with_for_update()))
            revision = max(item.revision for item in revisions) + 1
            for item in revisions:
                if item.status in {"Issued", "Sent"}:
                    item.status = "Superseded"
    if not reference:
        year = now.year if now.month >= 4 else now.year - 1
        period = f"{year}-{(year + 1) % 100:02d}" if template["fy"] else str(now.year)
        sequence_key = f"{payload.code}/{period}"
        sequence = config.setdefault("sequences", {})
        sequence[sequence_key] = sequence.get(sequence_key, 0) + 1
        reference = f"YC-AS-{payload.code}-{period}-{sequence[sequence_key]:04d}"
        workspace.inventory_settings = config
    label = f"Ref {escape(reference)}" + (f" · Rev {revision}" if template["versioned"] else "")
    body = clean_html(payload.html)
    marker = "INVENTORY_DOCUMENT_REFERENCE"
    html = body.replace(marker, label) if marker in body else f'<p class="ref">{label}</p>{body}'
    document = InventoryDocument(
        id=payload.id, workspace_id=workspace_id, contact_id=contact_id,
        code=payload.code, name=template["name"], reference=reference, revision=revision,
        template_version=template["version"], versioned=template["versioned"], html=html,
        meta=payload.meta, issued_at=now, issued_by=current_user.id,
    )
    session.add(document)
    await session.flush()
    update_progress(contact, payload.code, payload.meta, now.date().isoformat())
    return SuccessResponse(data=DocumentResponse.model_validate(document))


async def inventory_document(session, workspace_id, contact_id, document_id, *, lock=False):
    query = select(InventoryDocument).where(
        InventoryDocument.id == document_id, InventoryDocument.workspace_id == workspace_id,
        InventoryDocument.contact_id == contact_id,
    )
    document = await session.scalar(query.with_for_update() if lock else query)
    if document is None:
        raise AppException("Document not found.", 404)
    return document


@router.get("/records/{contact_id}/documents/{document_id}")
async def get_inventory_document(workspace_id: UUID, contact_id: UUID, document_id: UUID, session: DatabaseSession, current_user: CurrentUser):
    await inventory_workspace(session, current_user, workspace_id)
    await inventory_contact(session, current_user, workspace_id, contact_id)
    document = await inventory_document(session, workspace_id, contact_id, document_id)
    return SuccessResponse(data={"html": document.html})


@router.patch("/records/{contact_id}/documents/{document_id}")
async def update_document_status(workspace_id: UUID, contact_id: UUID, document_id: UUID, payload: DocumentStatusInput, session: DatabaseSession, current_user: CurrentUser):
    await inventory_workspace(session, current_user, workspace_id, "update")
    await inventory_contact(session, current_user, workspace_id, contact_id, "update")
    document = await inventory_document(session, workspace_id, contact_id, document_id, lock=True)
    document.status = payload.status
    return SuccessResponse(data=DocumentResponse.model_validate(document))


@router.get("/records/{contact_id}/mail/{mail_id}")
async def get_inventory_mail(workspace_id: UUID, contact_id: UUID, mail_id: UUID, session: DatabaseSession, current_user: CurrentUser):
    await inventory_workspace(session, current_user, workspace_id)
    await inventory_contact(session, current_user, workspace_id, contact_id)
    row = await session.scalar(select(InventoryMail).where(
        InventoryMail.id == mail_id, InventoryMail.workspace_id == workspace_id, InventoryMail.contact_id == contact_id,
    ))
    if row is None:
        raise AppException("Mail not found.", 404)
    return SuccessResponse(data={**InventoryMailResponse.model_validate(row).model_dump(), "html": row.html})


@router.post("/records/{contact_id}/mail")
async def submit_inventory_mail(workspace_id: UUID, contact_id: UUID, payload: InventoryMailInput, session: DatabaseSession, current_user: CurrentUser):
    workspace = await inventory_workspace(session, current_user, workspace_id, "create")
    await inventory_contact(session, current_user, workspace_id, contact_id, "update", lock=True)
    row = await session.get(InventoryMail, payload.id, with_for_update=True)
    if row:
        if row.contact_id != contact_id or row.workspace_id != workspace_id or row.created_by != current_user.id:
            raise ConflictException("Mail request ID is already in use.")
        if row.status != "Draft":
            return SuccessResponse(data=InventoryMailResponse.model_validate(row))
    to = unique_addresses(payload.to_emails)
    cc = unique_addresses(payload.cc_emails, to)
    sender = {"workspace": workspace.mail_from_address, "user": current_user.email, "manual": payload.manual_from}[payload.sender]
    now = datetime.now(timezone.utc)
    html = clean_html(payload.html)
    if payload.mode != "draft" and (not to or not sender or not payload.subject.strip() or not html.strip()):
        raise AppException("From, To, subject and message are required.", 422)
    if payload.mode == "schedule" and (payload.scheduled_at is None or payload.scheduled_at <= now):
        raise AppException("Choose a future send time.", 422)
    attachment_ids = list(dict.fromkeys(payload.attachment_ids))
    if attachment_ids:
        matching = list(await session.scalars(select(InventoryDocument.id).where(
            InventoryDocument.id.in_(attachment_ids), InventoryDocument.contact_id == contact_id,
            InventoryDocument.workspace_id == workspace_id, InventoryDocument.status != "Void",
        )))
        if set(matching) != set(attachment_ids):
            raise AppException("Select available documents from this record.", 422)
    if row is None:
        row = InventoryMail(id=payload.id, workspace_id=workspace_id, contact_id=contact_id, created_by=current_user.id)
        session.add(row)
    row.status = {"draft": "Draft", "schedule": "Scheduled", "send": "Queued"}[payload.mode]
    row.scheduled_at = payload.scheduled_at if payload.mode == "schedule" else now if payload.mode == "send" else None
    row.summary_status = "Skipped" if payload.mode == "draft" else "Pending"
    row.sender = payload.sender
    row.template_code = payload.template_code
    row.from_address = str(sender or "")
    row.subject = payload.subject.strip()
    row.html = html
    row.to_emails = to
    row.cc_emails = cc
    row.bcc_emails = unique_addresses(payload.bcc_emails, [*to, *cc])
    row.attachment_ids = [str(item) for item in attachment_ids]
    row.document_codes = list(dict.fromkeys(payload.document_codes))
    await session.flush()
    if payload.mode != "draft":
        await notify_mail_worker(session)
    return SuccessResponse(data=InventoryMailResponse.model_validate(row))


@router.post("/mail/batch")
async def submit_inventory_batch(workspace_id: UUID, payload: InventoryBatchMailInput, session: DatabaseSession, current_user: CurrentUser):
    workspace = await inventory_workspace(session, current_user, workspace_id, "create", lock=True)
    records = {message.record_id for message in payload.messages}
    ids = {message.mail.id for message in payload.messages}
    if len(records) != len(payload.messages) or len(ids) != len(payload.messages):
        raise AppException("Select each record once per batch.", 422)
    primary = [address for message in payload.messages if message.mail.mode != "draft"
               for address in unique_addresses(message.mail.to_emails)]
    if len(primary) != len(set(primary)):
        raise AppException("Use each To address once per batch.", 422)
    results = []
    for message in sorted(payload.messages, key=lambda item: item.record_id):
        await inventory_contact(session, current_user, workspace_id, message.record_id, "update", lock=True)
        existing = await session.get(InventoryMail, message.mail.id)
        if existing is not None and (existing.contact_id != message.record_id or existing.created_by != current_user.id):
            raise ConflictException("Mail request ID is already in use.")
        mail = message.mail
        if mail.mode != "draft" and (existing is None or existing.status == "Draft"):
            documents = list(mail.attachment_ids)
            if len(documents) + len(message.issue_documents) > 12:
                raise AppException("Attach up to 12 documents per email.", 422)
            subject = mail.subject
            html = mail.html
            for document in message.issue_documents:
                template = effective_templates(workspace.inventory_settings or {}).get(document.code)
                if template is None or template.get("internal"):
                    raise AppException("Select an external document template.", 422)
                item = await issue_inventory_document(workspace_id, message.record_id, document, session, current_user)
                documents.append(item.data.id)
                prefix = DOCUMENT_MAIL_REFS.get(document.code)
                if prefix:
                    label = item.data.reference
                    if item.data.versioned and item.data.revision > 1:
                        label = f"{label} Rev {item.data.revision}"
                    for key, value in ((f"{prefix}_REF", label), (f"{prefix}_DATE", item.data.issued_at.date().isoformat())):
                        token = "{{" + key + "}}"
                        subject = subject.replace(token, value)
                        html = html.replace(f'<span class="ph">{token}</span>', escape(value)).replace(token, escape(value))
            mail = mail.model_copy(update={"attachment_ids": documents, "subject": subject[:500], "html": html})
        result = await submit_inventory_mail(workspace_id, message.record_id, mail, session, current_user)
        results.append(result.data)
    return SuccessResponse(data=results)
