import re
from copy import deepcopy
from datetime import datetime, timezone
from html import escape
from pathlib import Path
from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, File, Form, UploadFile
from fastapi.responses import FileResponse, Response
from sqlalchemy import select
from starlette.concurrency import run_in_threadpool

from yo.core.auth.dependencies import CurrentUser
from yo.core.database import DatabaseSession
from yo.core.exceptions import AppException, ConflictException
from yo.core.mail_worker_notify import notify_mail_worker
from yo.core.schemas.responses import SuccessResponse
from yo.models.contact import Contact
from yo.models.employee import Employee
from yo.models.inventory import InventoryDocument, InventoryFile, InventoryMail
from yo.models.user import User
from yo.models.workspace import Workspace
from yo.schemas.requests.inventory import (
    DocumentStatusInput, InventoryBatchMailInput, InventoryColumnsInput, InventoryFileFavouriteInput, InventoryFileMoveInput,
    InventoryFileRenameInput, InventoryFolderInput,
    InventoryMailInput, InventoryProfileInput, InventoryProgressInput,
    InventorySettingsInput, IssueDocumentInput, OrderOptionInput, ProductInput, SaveRateCard, TemplateInput,
)
from yo.schemas.responses.inventory import DocumentResponse, InventoryMailResponse
from yo.services.inventory import (
    DEFAULT_TEMPLATES, clean_html, document_can_be_attached, effective_progress, make_pdf, unique_addresses, update_progress,
)
from yo.services.role import RoleService
from yo.services.workspace import WorkspaceService
from yo.core.storage import STORAGE_DIR

router = APIRouter(prefix="/inventory/{workspace_id}", tags=["Inventory"])
MAX_RECORD_FILE_SIZE = 25 * 1024 * 1024
STAGE_MENUS = {"contact": "contacts", "lead": "leads", "customer": "customers"}
TEMPLATE_PREFIXES = {"Enquiry": "ENQ", "Proposal": "PRO", "Order": "ORD", "Delivery": "DEL", "Go-live": "GOL", "Account": "ACC"}
STANDARD_TEMPLATE_CODE = re.compile(r"[A-Z]+-\d{4}-\d{4,}")
LEGACY_TEMPLATE_YEAR = 2026


async def inventory_workspace(session, user, workspace_id, action="view", *, lock=False, menu="inventory"):
    roles = RoleService(session)
    await roles.check_permission(user, menu, "view")
    if action != "view":
        await roles.check_permission(user, menu, action)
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


def template_reference_codes(settings):
    # Keep the registry keys used by existing documents and mail. Reserve the
    # codes of hidden built-ins so hiding and restoring them preserves numbering.
    templates = {**DEFAULT_TEMPLATES, **settings.get("templates", {})}
    codes = {key: key for key in templates if STANDARD_TEMPLATE_CODE.fullmatch(key)}
    used = set(codes.values())
    for key, stored in sorted(settings.get("template_reference_codes", {}).items()):
        if key not in codes and STANDARD_TEMPLATE_CODE.fullmatch(stored) and stored not in used:
            codes[key] = stored
            used.add(stored)
    for key in sorted(templates):
        stored = templates[key].get("reference_code")
        if key not in codes and stored and STANDARD_TEMPLATE_CODE.fullmatch(stored) and stored not in used:
            codes[key] = stored
            used.add(stored)
    for key in [*DEFAULT_TEMPLATES, *sorted(set(templates) - set(DEFAULT_TEMPLATES))]:
        if key in codes:
            continue
        stage = DEFAULT_TEMPLATES.get(key, templates[key])["stage"]
        prefix = f"{TEMPLATE_PREFIXES.get(stage, 'DOC')}-{LEGACY_TEMPLATE_YEAR}-"
        number = 1
        while f"{prefix}{number:04d}" in used:
            number += 1
        codes[key] = f"{prefix}{number:04d}"
        used.add(codes[key])
    return codes


def effective_templates(settings):
    hidden = set(settings.get("hidden_template_codes", []))
    custom = settings.get("templates", {})
    templates = {code: value for code, value in DEFAULT_TEMPLATES.items() if code not in hidden and code not in custom}
    return {**templates, **custom}


def saved_template_version(template, version):
    if not template:
        return None
    if template["version"] == version:
        return template
    return next((item for item in template.get("history", []) if item["version"] == version), None)


def order_options_from_rate(rate):
    return {
        "groupsEnabled": rate.get("groupsEnabled", {}),
        "optionalUnits": rate.get("optionalUnits", []),
        **{group: rate.get(group, []) for group in ("plans", "years", "vol", "optional")},
    }


def compatible_order_column_type(group, default_type, column_type):
    if default_type == column_type:
        return True
    if group not in ORDER_OPTION_GROUPS:
        return False
    return {default_type, column_type} in ({"number", "percent"}, {"text", "date"})


def configured_rate(rate):
    if rate.get("version"):
        return {**rate, **order_options_from_rate(rate)}
    return None


@router.get("")
async def get_inventory(workspace_id: UUID, session: DatabaseSession, current_user: CurrentUser,
                        section: Literal["templates", "products"] | None = None):
    workspace = await inventory_workspace(session, current_user, workspace_id, menu=section or "inventory")
    config = workspace.inventory_settings or {}
    rate = config.get("rate") or {}
    codes = template_reference_codes(config)
    templates = effective_templates(config)
    employee = await session.scalar(select(Employee).where(
        Employee.user_id == current_user.id, Employee.status == 1, Employee.deleted_at.is_(None),
    ))
    user_smtp_configured = bool(employee and employee.smtp_status == "Enabled" and all((
        employee.smtp_host, employee.smtp_port, employee.smtp_username, employee.smtp_password,
        employee.smtp_encryption, employee.smtp_from_address, employee.smtp_from_name,
    )))
    return SuccessResponse(data={
        "products": [] if section == "templates" else list(config.get("products", {}).values()),
        "columns": config.get("columns", {}),
        "order_option_titles": config.get("order_option_titles", {}),
        "templates": [] if section == "products" else [{**template, "reference_code": codes[key]} for key, template in templates.items()],
        "progress": effective_progress(config),
        "progress_templates": [
            {**{field: template[field] for field in ("code", "name", "kind", "params")}, "reference_code": codes[key]}
            for key, template in templates.items() if not template["internal"]
        ] if section == "products" else [],
        "reserved_template_codes": sorted(codes.values()),
        "company": config.get("company", {}),
        "rate": configured_rate(rate),
        "order_options": order_options_from_rate(rate),
        "workspace_from": workspace.mail_from_address,
        "user_from": current_user.email,
        "user_smtp_configured": user_smtp_configured,
        "user_smtp_from": employee.smtp_from_address if user_smtp_configured and employee else None,
    })


@router.put("/products/{product_id}")
async def put_product(workspace_id: UUID, product_id: UUID, payload: ProductInput, session: DatabaseSession, current_user: CurrentUser):
    workspace = await inventory_workspace(session, current_user, workspace_id, lock=True, menu="products")
    if product_id != payload.id or not payload.name.strip():
        raise AppException("Enter a valid product name and ID.", 422)
    config = deepcopy(workspace.inventory_settings or {})
    products = config.setdefault("products", {})
    key = str(product_id)
    await RoleService(session).check_permission(current_user, "products", "update" if key in products else "create")
    products[key] = payload.model_dump(mode="json")
    workspace.inventory_settings = config
    return SuccessResponse(data=products[key])


@router.delete("/products/{product_id}")
async def remove_product(workspace_id: UUID, product_id: UUID, session: DatabaseSession, current_user: CurrentUser):
    workspace = await inventory_workspace(session, current_user, workspace_id, "delete", lock=True, menu="products")
    config = deepcopy(workspace.inventory_settings or {})
    config.get("products", {}).pop(str(product_id), None)
    workspace.inventory_settings = config
    return SuccessResponse(data=True)


def validate_order_rows(group, rows):
    if group == "plans":
        names = [row["name"].strip() for row in rows]
        if any(not name for name in names) or len(set(names)) != len(names):
            raise AppException("Enter a unique name for each hosting plan.", 422)
        rows.sort(key=lambda row: row["max"])
    elif group == "optional":
        if any(not row["name"].strip() for row in rows) or len({row["k"] for row in rows}) != len(rows):
            raise AppException("Enter a name for each optional item and check for duplicate items.", 422)
    else:
        minimum = 1 if group == "years" else 0
        if len({row[0] for row in rows}) != len(rows) or any(
            row[0] < minimum or not 0 <= row[1] <= 1 for row in rows
        ):
            raise AppException("Use unique thresholds and discounts from 0% to 100%.", 422)
        if group == "vol":
            rows.sort(key=lambda row: row[0])


def validate_rate_card(rate):
    if not rate.get("version", "").strip() or any(
        not 0 <= value < float("inf") for value in rate["tiers"].values()
    ):
        raise AppException("Enter a rate card version and valid tier prices.", 422)


@router.put("/settings")
async def put_settings(workspace_id: UUID, payload: InventorySettingsInput, session: DatabaseSession, current_user: CurrentUser):
    workspace = await inventory_workspace(session, current_user, workspace_id, "update", lock=True, menu="products")
    if payload.company is None and payload.rate is None:
        raise AppException("Provide company details or order options.", 422)
    config = {}
    if payload.company is not None:
        if any(isinstance(value, bool) != (key == "lut") for key, value in payload.company.items()):
            raise AppException("Check company settings.", 422)
        config["company"] = payload.company
    rate = payload.rate
    if rate is not None:
        saved_rate = rate.model_dump(mode="json")
        validate_rate_card(saved_rate)
        for group in ("plans", "years", "vol", "optional"):
            validate_order_rows(group, saved_rate[group])
        config["rate"] = saved_rate
    workspace.inventory_settings = {**(workspace.inventory_settings or {}), **config}
    return SuccessResponse(data=config)


@router.put("/order-options")
async def put_order_option(workspace_id: UUID, payload: OrderOptionInput, session: DatabaseSession, current_user: CurrentUser):
    workspace = await inventory_workspace(session, current_user, workspace_id, "update", lock=True, menu="products")
    config = deepcopy(workspace.inventory_settings or {})
    rate = config.get("rate") or {}
    if isinstance(payload, SaveRateCard):
        fields = payload.rate.model_dump(mode="json")
        if "version" in fields:
            validate_rate_card(fields)
        rate.update(fields)
    else:
        rows = payload.model_dump(mode="json")["rows"]
        validate_order_rows(payload.group, rows)
        if payload.group == "optional" and payload.optionalUnits is not None:
            names = [unit.name.casefold() for unit in payload.optionalUnits]
            if len(names) != len(set(names)):
                raise AppException("Use unique optional unit names.", 422)
            rate["optionalUnits"] = [unit.model_dump() for unit in payload.optionalUnits]
        rate[payload.group] = rows
        rate.setdefault("groupsEnabled", {})[payload.group] = payload.enabled
    config["rate"] = rate
    workspace.inventory_settings = config
    return SuccessResponse(data={"rate": configured_rate(rate), "order_options": order_options_from_rate(rate)})


@router.put("/progress")
async def put_inventory_progress(workspace_id: UUID, payload: InventoryProgressInput, session: DatabaseSession, current_user: CurrentUser):
    workspace = await inventory_workspace(session, current_user, workspace_id, "update", lock=True, menu="products")
    config = workspace.inventory_settings or {}
    if payload.revision != effective_progress(config)["revision"]:
        raise ConflictException("The progress workflow changed. Reload Products before saving.")
    workflow = payload.model_dump(mode="json")
    workflow["revision"] += 1
    workspace.inventory_settings = {**config, "progress": workflow}
    return SuccessResponse(data=workflow)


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
ORDER_OPTION_GROUPS = {"rate", "plans", "years", "vol", "optional"}


@router.put("/columns/{group}")
async def put_inventory_columns(workspace_id: UUID, group: str, payload: InventoryColumnsInput, session: DatabaseSession, current_user: CurrentUser):
    workspace = await inventory_workspace(session, current_user, workspace_id, "update", lock=True, menu="products")
    fields = COLUMN_FIELDS.get(group)
    if fields is None:
        raise AppException("Unknown inventory table.", 404)
    keys = {column.key for column in payload.columns}
    required = REQUIRED_COLUMNS.get(group)
    if ((required and required not in keys) or len(keys) != len(payload.columns)
        or any(not column.label.strip() or (
            not compatible_order_column_type(group, fields[column.key], column.type)
            if column.key in fields else not column.key.startswith("custom_")
        ) for column in payload.columns)):
        raise AppException("Keep the required column and use unique, valid column names and keys.", 422)
    config = deepcopy(workspace.inventory_settings or {})
    columns = payload.model_dump(mode="json")["columns"]
    config.setdefault("columns", {})[group] = columns
    if payload.title is not None:
        title = payload.title.strip()
        if group not in ORDER_OPTION_GROUPS or not title:
            raise AppException("Enter a valid order options card name.", 422)
        config.setdefault("order_option_titles", {})[group] = title
    workspace.inventory_settings = config
    return SuccessResponse(data=columns)


@router.put("/templates/{code}")
async def put_template(workspace_id: UUID, code: str, payload: TemplateInput, session: DatabaseSession, current_user: CurrentUser):
    workspace = await inventory_workspace(session, current_user, workspace_id, lock=True, menu="templates")
    if code != payload.code or not payload.name.strip():
        raise AppException("Enter a template name and valid code.", 422)
    config = deepcopy(workspace.inventory_settings or {})
    templates = config.setdefault("templates", {})
    previous = effective_templates(config).get(code)
    codes = template_reference_codes(config)
    if code not in codes and code in codes.values():
        raise ConflictException("That template code is already assigned. Reload before creating a template.")
    await RoleService(session).check_permission(current_user, "templates", "update" if previous else "create")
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
    if code in codes:
        values["reference_code"] = codes[code]
    config["hidden_template_codes"] = [item for item in config.get("hidden_template_codes", []) if item != code]
    templates[code] = values
    config["template_reference_codes"] = codes
    values["reference_code"] = template_reference_codes(config)[code]
    workspace.inventory_settings = config
    return SuccessResponse(data=values)


@router.delete("/templates/{code}")
async def remove_template(workspace_id: UUID, code: str, session: DatabaseSession, current_user: CurrentUser):
    workspace = await inventory_workspace(session, current_user, workspace_id, "delete", lock=True, menu="templates")
    config = deepcopy(workspace.inventory_settings or {})
    config["template_reference_codes"] = template_reference_codes(config)
    config.get("templates", {}).pop(code, None)
    if code in DEFAULT_TEMPLATES:
        config["hidden_template_codes"] = list({*config.get("hidden_template_codes", []), code})
    workspace.inventory_settings = config
    return SuccessResponse(data=True)


def register_files(workspace_id: UUID, contact_id: UUID, *, folders: bool = False):
    return select(InventoryFile).where(
        InventoryFile.contact_id == contact_id,
        InventoryFile.workspace_id == workspace_id,
        InventoryFile.is_folder.is_(folders),
    )


async def validate_register_folder(session, workspace_id: UUID, contact_id: UUID, folder_id: UUID | None):
    if folder_id is not None and await session.scalar(
        register_files(workspace_id, contact_id, folders=True).where(InventoryFile.id == folder_id)
    ) is None:
        raise AppException("Folder not found in this record.", 404)


def register_folder_response(folder: InventoryFile):
    return {
        "id": str(folder.id), "name": folder.name,
        "parent_id": str(folder.folder_id) if folder.folder_id else None,
    }


def register_uploader_name(user: User):
    return " ".join(part for part in (user.first_name, user.last_name) if part) or user.username


def register_file_response(file: InventoryFile):
    return {
        "id": str(file.id), "name": file.name, "content_type": file.content_type,
        "size": file.size, "uploaded_at": file.uploaded_at,
        "folder_id": str(file.folder_id) if file.folder_id else None,
    }


def draft_key(workspace_id, user_id):
    return f"{workspace_id}:{user_id}"


@router.get("/records/{contact_id}")
async def get_inventory_record(workspace_id: UUID, contact_id: UUID, session: DatabaseSession, current_user: CurrentUser):
    workspace = await inventory_workspace(session, current_user, workspace_id)
    contact = await inventory_contact(session, current_user, workspace_id, contact_id)
    documents = await session.scalars(select(InventoryDocument).where(
        InventoryDocument.contact_id == contact_id, InventoryDocument.workspace_id == workspace_id,
    ).order_by(InventoryDocument.issued_at, InventoryDocument.revision))
    mails = await session.scalars(select(InventoryMail).where(
        InventoryMail.contact_id == contact_id, InventoryMail.workspace_id == workspace_id,
    ).order_by(InventoryMail.created_at.desc()))
    files = await session.execute(
        register_files(workspace_id, contact_id).add_columns(User)
        .join(User, User.id == InventoryFile.uploaded_by)
        .order_by(InventoryFile.uploaded_at.desc())
    )
    folders = await session.scalars(register_files(workspace_id, contact_id, folders=True).order_by(InventoryFile.name))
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
    profile = dict(contact.inventory_profile or {})
    drafts = profile.pop("_drafts", {})
    return SuccessResponse(data={
        "stage": contact.stage, "defaults": fields, "profile": profile or None,
        "draft": drafts.get(draft_key(workspace_id, current_user.id)),
        "documents": [document_response(doc, workspace.inventory_settings or {}) for doc in documents],
        "files": [
            {
                **register_file_response(file),
                "favourite": current_user.id in file.favourite_user_ids,
                "uploader_name": register_uploader_name(uploader),
            }
            for file, uploader in files
        ],
        "folders": [register_folder_response(folder) for folder in folders],
        "mails": [InventoryMailResponse.model_validate(mail) for mail in mails],
    })


@router.post("/records/{contact_id}/folders")
async def create_inventory_folder(workspace_id: UUID, contact_id: UUID, payload: InventoryFolderInput,
                                  session: DatabaseSession, current_user: CurrentUser):
    await inventory_workspace(session, current_user, workspace_id, "update")
    await inventory_contact(session, current_user, workspace_id, contact_id, "update", lock=True)
    await validate_register_folder(session, workspace_id, contact_id, payload.parent_id)
    siblings = await session.scalars(
        register_files(workspace_id, contact_id, folders=True).where(InventoryFile.folder_id == payload.parent_id)
    )
    if any(folder.name.casefold() == payload.name.casefold() for folder in siblings):
        raise ConflictException("A folder with this name already exists here.")
    folder = InventoryFile(
        workspace_id=workspace_id, contact_id=contact_id, folder_id=payload.parent_id,
        name=payload.name, is_folder=True, uploaded_by=current_user.id,
    )
    session.add(folder)
    await session.flush()
    return SuccessResponse(data=register_folder_response(folder))


@router.patch("/records/{contact_id}/files/{file_id}")
async def move_inventory_file(workspace_id: UUID, contact_id: UUID, file_id: UUID,
                              payload: InventoryFileMoveInput, session: DatabaseSession, current_user: CurrentUser):
    await inventory_workspace(session, current_user, workspace_id, "update")
    await inventory_contact(session, current_user, workspace_id, contact_id, "update")
    await validate_register_folder(session, workspace_id, contact_id, payload.folder_id)
    row = await session.scalar(
        register_files(workspace_id, contact_id).where(InventoryFile.id == file_id).with_for_update()
    )
    if row is None:
        raise AppException("Uploaded file not found.", 404)
    row.folder_id = payload.folder_id
    return SuccessResponse(data=register_file_response(row))


@router.patch("/records/{contact_id}/files/{file_id}/name")
async def rename_inventory_file(workspace_id: UUID, contact_id: UUID, file_id: UUID,
                                payload: InventoryFileRenameInput, session: DatabaseSession, current_user: CurrentUser):
    await inventory_workspace(session, current_user, workspace_id, "update")
    await inventory_contact(session, current_user, workspace_id, contact_id, "update")
    if payload.name in {".", ".."} or re.search(r"[\\/\x00-\x1f\x7f]", payload.name):
        raise AppException("Enter a valid file name without slashes or control characters.", 422)
    row = await session.scalar(
        register_files(workspace_id, contact_id).where(InventoryFile.id == file_id).with_for_update()
    )
    if row is None:
        raise AppException("Uploaded file not found.", 404)
    row.name = payload.name
    return SuccessResponse(data=register_file_response(row))


@router.put("/records/{contact_id}/files/{file_id}/favourite")
async def set_inventory_file_favourite(workspace_id: UUID, contact_id: UUID, file_id: UUID,
                                       payload: InventoryFileFavouriteInput, session: DatabaseSession, current_user: CurrentUser):
    await inventory_workspace(session, current_user, workspace_id)
    await inventory_contact(session, current_user, workspace_id, contact_id)
    row = await session.scalar(
        register_files(workspace_id, contact_id).where(InventoryFile.id == file_id).with_for_update()
    )
    if row is None:
        raise AppException("Uploaded file not found.", 404)
    if payload.favourite and current_user.id not in row.favourite_user_ids:
        row.favourite_user_ids = [*row.favourite_user_ids, current_user.id]
    elif not payload.favourite and current_user.id in row.favourite_user_ids:
        row.favourite_user_ids = [user_id for user_id in row.favourite_user_ids if user_id != current_user.id]
    return SuccessResponse(data=payload.favourite)


@router.post("/records/{contact_id}/files")
async def upload_inventory_file(workspace_id: UUID, contact_id: UUID, session: DatabaseSession,
                                current_user: CurrentUser, file: UploadFile = File(...), folder_id: UUID | None = Form(None)):
    await inventory_workspace(session, current_user, workspace_id, "create")
    await inventory_contact(session, current_user, workspace_id, contact_id, "update")
    await validate_register_folder(session, workspace_id, contact_id, folder_id)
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
    row = InventoryFile(id=uuid4(), workspace_id=workspace_id, contact_id=contact_id, folder_id=folder_id, name=name,
        storage_name=storage_name, content_type=file.content_type or "application/octet-stream", size=len(content), uploaded_by=current_user.id)
    session.add(row)
    await session.flush()
    return SuccessResponse(data={
        **register_file_response(row), "favourite": False, "uploader_name": register_uploader_name(current_user),
    })


@router.get("/records/{contact_id}/files/{file_id}")
async def download_inventory_file(workspace_id: UUID, contact_id: UUID, file_id: UUID,
                                  session: DatabaseSession, current_user: CurrentUser):
    await inventory_workspace(session, current_user, workspace_id)
    await inventory_contact(session, current_user, workspace_id, contact_id)
    row = await session.scalar(register_files(workspace_id, contact_id).where(InventoryFile.id == file_id))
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
    row = await session.scalar(
        register_files(workspace_id, contact_id).where(InventoryFile.id == file_id).with_for_update()
    )
    if row is None:
        raise AppException("Uploaded file not found.", 404)
    path = STORAGE_DIR / "inventory-records" / str(workspace_id) / str(contact_id) / row.storage_name
    path.unlink(missing_ok=True)
    await session.delete(row)
    return SuccessResponse(data=True)


@router.put("/records/{contact_id}/profile")
async def put_inventory_profile(
    workspace_id: UUID, contact_id: UUID, payload: InventoryProfileInput, session: DatabaseSession,
    current_user: CurrentUser, mode: Literal["save", "draft", "finish"] = "save",
):
    await inventory_workspace(session, current_user, workspace_id, "update")
    contact = await inventory_contact(session, current_user, workspace_id, contact_id, "update", lock=True)
    current = contact.inventory_profile or {}
    if payload.version != current.get("version", 0):
        raise ConflictException("The record changed. Reload before saving.")
    if len(payload.model_dump_json()) > 500000:
        raise AppException("Inventory details exceed the record size limit.", 422)
    values = payload.model_dump(mode="json")
    drafts = dict(current.get("_drafts", {}))
    key = draft_key(workspace_id, current_user.id)
    if mode == "draft":
        # Drafts are private and do not advance the shared version or update progress.
        drafts[key] = values
        contact.inventory_profile = {**current, "_drafts": drafts}
    else:
        if mode == "finish":
            drafts.pop(key, None)
        values["version"] += 1
        contact.inventory_profile = {**values, "_drafts": drafts} if drafts else values
    return SuccessResponse(data=values)


@router.delete("/records/{contact_id}/profile/draft")
async def discard_inventory_draft(workspace_id: UUID, contact_id: UUID, session: DatabaseSession, current_user: CurrentUser):
    await inventory_workspace(session, current_user, workspace_id, "update")
    contact = await inventory_contact(session, current_user, workspace_id, contact_id, "update", lock=True)
    current = dict(contact.inventory_profile or {})
    drafts = dict(current.pop("_drafts", {}))
    drafts.pop(draft_key(workspace_id, current_user.id), None)
    contact.inventory_profile = {**current, "_drafts": drafts} if drafts else current or None
    return SuccessResponse(data=True)


@router.post("/records/{contact_id}/documents")
async def issue_inventory_document(workspace_id: UUID, contact_id: UUID, payload: IssueDocumentInput, session: DatabaseSession, current_user: CurrentUser):
    workspace = await inventory_workspace(session, current_user, workspace_id, "create", lock=True)
    contact = await inventory_contact(session, current_user, workspace_id, contact_id, "update", lock=True)
    match = await session.get(InventoryDocument, payload.id)
    if match:
        if match.contact_id != contact_id or match.workspace_id != workspace_id:
            raise ConflictException("Document request ID is already in use.")
        return SuccessResponse(data=document_response(match, workspace.inventory_settings or {}))
    config = deepcopy(workspace.inventory_settings or {})
    current_template = effective_templates(config).get(payload.code)
    template = saved_template_version(current_template, payload.template_version)
    if not template or not current_template or current_template["kind"] != "doc" or template["kind"] != "doc":
        raise ConflictException("This document template version is no longer available.")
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
        meta={**payload.meta, "internal": bool(current_template.get("internal") or template.get("internal"))},
        issued_at=now, issued_by=current_user.id,
    )
    session.add(document)
    await session.flush()
    update_progress(contact, payload.code, payload.meta, now.date().isoformat(), config)
    return SuccessResponse(data=document_response(document, workspace.inventory_settings or {}))


def document_response(document, settings):
    return DocumentResponse.model_validate(document).model_copy(
        update={"can_attach": document_can_be_attached(document, settings)}
    )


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


@router.get("/records/{contact_id}/documents/{document_id}/pdf")
async def preview_inventory_pdf(workspace_id: UUID, contact_id: UUID, document_id: UUID, session: DatabaseSession, current_user: CurrentUser):
    await inventory_workspace(session, current_user, workspace_id)
    await inventory_contact(session, current_user, workspace_id, contact_id)
    document = await inventory_document(session, workspace_id, contact_id, document_id)
    pdf = await run_in_threadpool(make_pdf, document.html)
    return Response(pdf, media_type="application/pdf", headers={"Cache-Control": "private, no-store"})


@router.patch("/records/{contact_id}/documents/{document_id}")
async def update_document_status(workspace_id: UUID, contact_id: UUID, document_id: UUID, payload: DocumentStatusInput, session: DatabaseSession, current_user: CurrentUser):
    workspace = await inventory_workspace(session, current_user, workspace_id, "update")
    await inventory_contact(session, current_user, workspace_id, contact_id, "update")
    document = await inventory_document(session, workspace_id, contact_id, document_id, lock=True)
    document.status = payload.status
    return SuccessResponse(data=document_response(document, workspace.inventory_settings or {}))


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
        matching = list(await session.scalars(select(InventoryDocument).where(
            InventoryDocument.id.in_(attachment_ids), InventoryDocument.contact_id == contact_id,
            InventoryDocument.workspace_id == workspace_id, InventoryDocument.status != "Void",
        )))
        if {document.id for document in matching} != set(attachment_ids):
            raise AppException("Select available documents from this record.", 422)
        if any(not document_can_be_attached(document, workspace.inventory_settings or {}) for document in matching):
            raise AppException("Internal documents and documents with unknown sharing status cannot be attached.", 422)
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
                current_template = effective_templates(workspace.inventory_settings or {}).get(document.code)
                template = saved_template_version(current_template, document.template_version)
                if not current_template or not template or current_template.get("internal") or template.get("internal"):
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
