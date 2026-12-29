"""Transactional audit capture for authenticated API writes.

Event metadata, changed field names, and non-sensitive field values are recorded.
Credential and secret values are deliberately omitted.
"""

from __future__ import annotations

from contextvars import ContextVar
from dataclasses import dataclass
from datetime import date, datetime, timezone
from decimal import Decimal
from enum import Enum
import json
from typing import Any
from uuid import UUID

from fastapi import Request
from sqlalchemy import event, inspect, select
from sqlalchemy.orm import Session

from yo.models.audit_log import AuditLog


@dataclass(frozen=True)
class AuditActor:
    id: UUID
    name: str


@dataclass(frozen=True)
class AuditRequest:
    method: str
    path: str
    menu_name: str
    workspace_id: UUID | None
    workspace_name: str | None
    target_id: str | None
    payload: dict[str, Any]


_actor: ContextVar[AuditActor | None] = ContextVar("audit_actor", default=None)
_request: ContextVar[AuditRequest | None] = ContextVar("audit_request", default=None)
_captured: ContextVar[bool] = ContextVar("audit_captured", default=False)
_AUDIT_REQUEST_KEY = "yatzar_audit_request"
_AUDIT_ACTOR_KEY = "yatzar_audit_actor"
_AUDIT_CAPTURED_KEY = "yatzar_audit_captured"

_SKIP_TABLES = {"audit_logs", "contact_tags"}
_SENSITIVE_FIELD_NAMES = (
    "password", "token", "secret", "credential", "authorization", "mail_password",
    "confirm_account_number",
)
_AUDIT_METADATA_FIELDS = {
    "id", "user_id", "created_at", "updated_at", "deleted_at",
    "created_by", "updated_by", "deleted_by",
}

_MENU_BY_PREFIX = {
    "auth": "Authentication",
    "profile": "Profile",
    "workspaces": "Workspaces",
    "employees": "Teams",
    "roles": "Roles",
    "permissions": "Roles",
    "contacts": "Contacts",
    "leads": "Leads",
    "customers": "Customers",
    "tags": "Tags",
    "tasks": "Task",
    "meetings": "Meetings",
    "calls": "Calls",
    "calendar": "Calendar",
    "calendar-events": "Calendar",
    "event-webinars": "Event Webinar",
    "campaigns": "Email Marketing",
    "email-marketing": "Email Marketing",
    "inventory": "Inventory",
    "mail": "Email Marketing",
    "support": "Control Panel",
    "control-panel": "Control Panel",
    "notifications": "Notifications",
    "announcements": "Announcements",
    "utility": "Utility",
    "meeting-providers": "Meeting Providers",
    "attendance": "Attendance",
}


def _menu_for_path(path: str, params: dict[str, Any] | None = None) -> str:
    segment = path.strip("/").split("/")
    api_index = segment.index("v1") + 1 if "v1" in segment else 0
    name = segment[api_index] if api_index < len(segment) else "Application"
    if name == "contacts":
        stage = str((params or {}).get("stage", "contact"))
        return {"lead": "Leads", "customer": "Customers"}.get(stage, "Contacts")
    return _MENU_BY_PREFIX.get(name, name.replace("-", " ").title())


async def begin_audit_request(request: Request) -> tuple[Any, Any, Any]:
    params: dict[str, Any] = dict(request.path_params)
    params.update(request.query_params)
    workspace_value = params.get("workspace_id")
    try:
        workspace_id = UUID(str(workspace_value)) if workspace_value else None
    except (ValueError, TypeError):
        workspace_id = None
    target_value = next((
        params.get(key) for key in (
            "contact_id", "lead_id", "customer_id", "workspace_id", "task_id",
            "meeting_id", "call_id", "tag_id", "campaign_id", "event_id", "id",
        ) if params.get(key) is not None
    ), None)
    payload: dict[str, Any] = {}
    content_type = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
    if request.method.upper() in {"POST", "PUT", "PATCH", "DELETE"} and content_type == "application/json":
        try:
            raw_body = await request.body()
            if len(raw_body) <= 262_144:
                decoded_body = json.loads(raw_body)
                if isinstance(decoded_body, dict):
                    payload = decoded_body
        except (UnicodeDecodeError, json.JSONDecodeError):
            pass
    context = AuditRequest(
        method=request.method.upper(),
        path=request.url.path[:500],
        menu_name=_menu_for_path(request.url.path, params),
        workspace_id=workspace_id,
        workspace_name=None,
        target_id=str(target_value)[:100] if target_value is not None else None,
        payload=payload,
    )
    return _request.set(context), _actor.set(None), _captured.set(False)


def end_audit_request(tokens: tuple[Any, Any, Any]) -> None:
    request_token, actor_token, captured_token = tokens
    _request.reset(request_token)
    _actor.reset(actor_token)
    _captured.reset(captured_token)


def bind_audit_session(async_session: Any) -> None:
    """Copy request metadata into the DB session for reliable flush hooks."""
    sync_session = async_session.sync_session
    sync_session.info[_AUDIT_REQUEST_KEY] = _request.get()
    sync_session.info[_AUDIT_ACTOR_KEY] = _actor.get()
    sync_session.info[_AUDIT_CAPTURED_KEY] = False


def set_audit_actor(user: Any, async_session: Any | None = None) -> None:
    display_name = " ".join(
        part.strip() for part in (getattr(user, "first_name", None), getattr(user, "last_name", None))
        if isinstance(part, str) and part.strip()
    )
    if not display_name:
        display_name = str(getattr(user, "username", "Unknown user"))
    actor = AuditActor(id=user.id, name=display_name[:255])
    _actor.set(actor)
    if async_session is not None:
        async_session.sync_session.info[_AUDIT_ACTOR_KEY] = actor


def _action_for_entity(action: str, request: AuditRequest) -> str:
    if action not in {"deleted", "restored", "moved"}:
        request_action = _request_action(request)
        if request_action in {"sent", "tested"}:
            return request_action
    if action == "created":
        return "created"
    if action == "deleted":
        return "deleted"
    if action == "restored":
        return "restored"
    if action == "moved":
        return "moved"
    return "updated"


def _entity_action(entity: Any, operation: str, state: Any) -> str:
    if operation == "created":
        return "created"
    if operation == "deleted":
        return "deleted"
    deleted_history = state.attrs.deleted_at if hasattr(state.attrs, "deleted_at") else None
    if deleted_history is not None and deleted_history.history.has_changes():
        old = deleted_history.history.deleted
        new = getattr(entity, "deleted_at", None)
        if new is not None and (not old or old[0] is None):
            return "deleted"
        if new is None and old and old[0] is not None:
            return "restored"
    stage_history = state.attrs.stage if hasattr(state.attrs, "stage") else None
    if stage_history is not None and stage_history.history.has_changes():
        return "moved"
    return "updated"


def _changed_fields(state: Any, is_new: bool, is_deleted: bool = False) -> list[str]:
    keys = {
        attribute.key
        for attribute in state.mapper.column_attrs
        if is_new or is_deleted or state.attrs[attribute.key].history.has_changes()
    }
    return sorted(
        key for key in keys
        if key.lower() not in _AUDIT_METADATA_FIELDS
        and not any(sensitive in key.lower() for sensitive in _SENSITIVE_FIELD_NAMES)
        and (not is_new or not _is_empty_audit_value(getattr(state.object, key, None)))
    )


def _is_empty_audit_value(value: Any) -> bool:
    if value is None or value is False:
        return True
    if isinstance(value, str):
        return not value.strip()
    if isinstance(value, (dict, list, tuple, set)):
        return not value
    return False


def _json_safe(value: Any) -> Any:
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    if isinstance(value, UUID):
        return str(value)
    if isinstance(value, (date, datetime)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, Enum):
        return _json_safe(value.value)
    if isinstance(value, dict):
        return {
            str(key): _json_safe(item)
            for key, item in value.items()
            if not any(sensitive in str(key).lower() for sensitive in _SENSITIVE_FIELD_NAMES)
        }
    if isinstance(value, (list, tuple, set)):
        return [_json_safe(item) for item in value]
    if isinstance(value, (bytes, bytearray, memoryview)):
        return "[binary omitted]"
    return str(value)


def _changed_values(state: Any, is_new: bool, is_deleted: bool = False) -> dict[str, dict[str, Any]]:
    changes: dict[str, dict[str, Any]] = {}
    entity = state.object
    table = getattr(entity, "__tablename__", "")
    for field in _changed_fields(state, is_new, is_deleted):
        if table == "attendance_requests" and field == "document_note":
            continue
        if table == "attendance_leave_attachments" and field in {"name", "content"}:
            continue
        if field in {"inventory_settings", "inventory_profile"} or (
            table in {"inventory_documents", "inventory_mail"}
            and field in {"html", "to_emails", "cc_emails", "bcc_emails", "from_address"}
        ):
            continue
        current_value = getattr(entity, field, None)
        if is_new:
            changes[field] = {"old": None, "new": _json_safe(current_value)}
        elif is_deleted:
            changes[field] = {"old": _json_safe(current_value), "new": None}
        else:
            history = state.attrs[field].history
            old_value = history.deleted[0] if history.deleted else None
            new_value = history.added[0] if history.added else current_value
            changes[field] = {"old": _json_safe(old_value), "new": _json_safe(new_value)}
    return changes


def _entity_type(entity: Any) -> str:
    table = getattr(entity, "__tablename__", entity.__class__.__name__)
    if table == "contacts":
        stage = getattr(entity, "stage", "contact")
        return {"lead": "Lead", "customer": "Customer"}.get(stage, "Contact")
    words = table.replace("_", " ").split()
    return " ".join(word.capitalize() for word in words)


def _workspace_id(entity: Any, request: AuditRequest) -> UUID | None:
    value = getattr(entity, "workspace_id", None)
    if value is None and getattr(entity, "__tablename__", "") == "workspaces":
        value = getattr(entity, "id", None)
    return value if isinstance(value, UUID) else request.workspace_id


def _request_action(request: AuditRequest) -> str:
    path = request.path.lower()
    if "restore" in path:
        return "restored"
    if "move" in path or "stage" in path:
        return "moved"
    if "test" in path and ("mail" in path or "smtp" in path):
        return "tested"
    if "send" in path or "dispatch" in path:
        return "sent"
    if request.method == "POST":
        return "created"
    if request.method == "DELETE":
        return "deleted"
    return "updated"


def _request_entity_type(request: AuditRequest) -> str:
    if request.menu_name in {"Contacts", "Leads", "Customers"}:
        return request.menu_name.removesuffix("s")
    return request.menu_name.removesuffix("s")


async def add_fallback_audit(async_session: Any) -> None:
    session = async_session.sync_session
    request = session.info.get(_AUDIT_REQUEST_KEY) or _request.get()
    actor = session.info.get(_AUDIT_ACTOR_KEY) or _actor.get()
    if request is None or actor is None or request.method not in {"POST", "PUT", "PATCH", "DELETE"}:
        return
    if session.info.get(_AUDIT_CAPTURED_KEY, _captured.get()):
        return
    entity_id = request.target_id
    action = _request_action(request)
    entity_type = _request_entity_type(request)
    workspace_name = request.workspace_name
    if request.workspace_id is not None and workspace_name is None:
        from yo.models.workspace import Workspace

        workspace_name = await async_session.scalar(
            select(Workspace.name).where(Workspace.id == request.workspace_id)
        )
    event_at = datetime.now(timezone.utc)
    # A PUT/PATCH body usually contains the entire edit form. Treating every
    # submitted key as changed creates misleading audit entries. Real changes
    # are captured from ORM attribute history; fallback events must not guess.
    payload_fields = [] if request.method in {"PUT", "PATCH"} else [
        field for field in request.payload
        if field.lower() not in _AUDIT_METADATA_FIELDS
        and not any(sensitive in field.lower() for sensitive in _SENSITIVE_FIELD_NAMES)
        and (request.menu_name != "Inventory" or field not in {"html", "to_emails", "cc_emails", "bcc_emails", "manual_from", "messages"})
    ]
    payload_changes = {
        field: {"new": _json_safe(request.payload[field])}
        for field in payload_fields
    }
    session.info.setdefault("_pending_audit_logs", []).append({
        "workspace_id": request.workspace_id,
        "workspace_name": workspace_name,
        "actor_user_id": actor.id,
        "actor_name": actor.name,
        "menu_name": request.menu_name,
        "action": action,
        "entity_type": entity_type,
        "entity_id": entity_id,
        "outcome": "success",
        "request_method": request.method,
        "request_path": request.path,
        "changed_fields": payload_fields,
        "changed_values": payload_changes,
        "summary": f"{action.capitalize()} {entity_type.lower()} using {request.menu_name}.",
        "event_at": event_at,
        "deleted_at": event_at if action == "deleted" else None,
    })


def persist_pending_audit(async_session: Any, successful: bool) -> None:
    sync_session = async_session.sync_session
    pending = sync_session.info.pop("_pending_audit_logs", [])
    if not successful:
        return
    sync_session.add_all(AuditLog(**values) for values in pending)


@event.listens_for(Session, "before_flush")
def capture_orm_changes(session: Session, _flush_context: Any, _instances: Any) -> None:
    request = session.info.get(_AUDIT_REQUEST_KEY) or _request.get()
    actor = session.info.get(_AUDIT_ACTOR_KEY) or _actor.get()
    if request is None or actor is None:
        return

    pending: list[tuple[Any, str, list[str], dict[str, dict[str, Any]]]] = []
    for entity in tuple(session.new):
        if getattr(entity, "__tablename__", "") not in _SKIP_TABLES:
            state = inspect(entity)
            pending.append((entity, "created", _changed_fields(state, True), _changed_values(state, True)))
    for entity in tuple(session.dirty):
        if getattr(entity, "__tablename__", "") in _SKIP_TABLES or not session.is_modified(entity, include_collections=True):
            continue
        state = inspect(entity)
        fields = _changed_fields(state, False)
        values = _changed_values(state, False)
        if getattr(entity, "__tablename__", "") == "contacts":
            tag_history = state.attrs["tag_links"]
            if tag_history.history.has_changes():
                old_tag_ids = [str(link.tag_id) for link in tag_history.history.deleted]
                new_tag_ids = [str(link.tag_id) for link in tag_history.history.added]
                fields.append("tag_ids")
                values["tag_ids"] = {"old": old_tag_ids, "new": new_tag_ids}
        pending.append((entity, _entity_action(entity, "updated", state), fields, values))
    for entity in tuple(session.deleted):
        if getattr(entity, "__tablename__", "") not in _SKIP_TABLES:
            state = inspect(entity)
            pending.append((entity, _entity_action(entity, "deleted", state), _changed_fields(state, False, is_deleted=True), _changed_values(state, False, is_deleted=True)))

    if not pending:
        return

    from yo.models.workspace import Workspace

    workspace_ids = {
        value for entity, _action, _fields, _values in pending
        if isinstance((value := _workspace_id(entity, request)), UUID)
    }
    if request.workspace_id is not None:
        workspace_ids.add(request.workspace_id)
    workspace_names: dict[UUID, str] = {}
    for entity, _action, _fields, _values in pending:
        if getattr(entity, "__tablename__", "") == "workspaces" and isinstance(getattr(entity, "id", None), UUID):
            workspace_names[entity.id] = str(getattr(entity, "name", ""))
    missing_ids = workspace_ids - workspace_names.keys()
    if missing_ids:
        rows = session.execute(select(Workspace.id, Workspace.name).where(Workspace.id.in_(missing_ids))).all()
        workspace_names.update({workspace_id: name for workspace_id, name in rows})

    for entity, action, fields, values in pending:
        workspace_id = _workspace_id(entity, request)
        event_at = datetime.now(timezone.utc)
        deleted_at = getattr(entity, "deleted_at", None)
        if action == "deleted" and deleted_at is None:
            deleted_at = event_at
        entity_type = _entity_type(entity)
        session.info.setdefault("_pending_audit_logs", []).append({
            "workspace_id": workspace_id,
            "workspace_name": workspace_names.get(workspace_id) if workspace_id else request.workspace_name,
            "actor_user_id": actor.id,
            "actor_name": actor.name,
            "menu_name": (
                "Workspaces" if entity_type == "Workspace"
                else "Leads" if entity_type == "Lead"
                else "Customers" if entity_type == "Customer"
                else request.menu_name
            ),
            "action": _action_for_entity(action, request),
            "entity_type": entity_type,
            "entity_id": str(getattr(entity, "id", "")) or None,
            "outcome": "success",
            "request_method": request.method,
            "request_path": request.path,
            "changed_fields": fields,
            "changed_values": values,
            "summary": (
                f"Tags updated for {entity_type.lower()}."
                if "tag_ids" in fields
                else f"{_action_for_entity(action, request).capitalize()} {entity_type.lower()} record."
            ),
            "event_at": event_at,
            "deleted_at": deleted_at,
        })
    session.info[_AUDIT_CAPTURED_KEY] = True
    _captured.set(True)
