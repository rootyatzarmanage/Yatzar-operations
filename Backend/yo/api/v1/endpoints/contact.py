import logging
from uuid import UUID
 
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy import select
 
from yo.core.database import DatabaseSession
from yo.core.exceptions import AppException
from yo.core.schemas.responses import SuccessResponse
from yo.core.auth.dependencies import CurrentUser
from yo.core.auth.permissions import require_permission
from yo.repositories.contact import ContactRepository
from yo.models.audit_log import AuditLog
from yo.schemas.requests.contact import (
    ContactCreateRequest,
    ContactUpdateRequest,
    ContactBulkDeleteRequest,
    ContactRestoreRequest,
)
from yo.schemas.responses.contact import (
    ContactResponse,
    ContactListResponse,
)
 
from yo.services.contact import ContactService
from yo.services.role import RoleService
 
logger = logging.getLogger(__name__)
 
router = APIRouter(
    prefix="/contacts",
    tags=["Contacts"],
)
 
 
@router.get(
    "",
    response_model=SuccessResponse[ContactListResponse],
    status_code=status.HTTP_200_OK,
    summary="Get contacts, leads or customers",
    dependencies=[Depends(require_permission("contacts", "view"))],
)
async def list_contacts(
    session: DatabaseSession,
    current_user: CurrentUser,
    stage: str = Query(
        default="contact",
        pattern="^(contact|lead|customer)$",
    ),
    workspace_id: UUID | None = Query(default=None),
    search: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    per_page: int = Query(default=5, ge=1, le=100),
) -> SuccessResponse[ContactListResponse]:
    try:
        repository = ContactRepository(session)
        service = ContactService(repository)
        result = await service.list_by_stage(
            user_id=current_user.id, workspace_id=workspace_id,
            stage=stage,
            search=search,
            page=page,
            per_page=per_page,
        )
 
        items = result["items"]
        total = result["total"]
        data = ContactListResponse(
            items=[
                ContactResponse.model_validate(item)
                for item in items
            ],
            total=total,
            page=page,
            per_page=per_page,
        )
 
        logger.info(
            "Contact records fetched successfully",
            extra={
                "stage": stage,
                "count": len(items),
                "page": page,
            },
        )
 
        return SuccessResponse(
            success=True,
            message=f"{stage.title()} records fetched successfully",
            data=data,
        )
    except (HTTPException, AppException):
        raise
    except Exception:
        logger.exception("Failed to fetch contact records")
        raise HTTPException(
            status_code=500,
            detail="Failed to fetch contact records.",
        )
 
@router.get(
    "/trash",
    response_model=SuccessResponse[ContactListResponse],
    status_code=status.HTTP_200_OK,
    summary="List deleted contacts, leads, or customers",
)
async def list_deleted_contacts(
    session: DatabaseSession,
    current_user: CurrentUser,
    workspace_id: UUID,
    stage: str = Query(pattern="^(contact|lead|customer)$"),
    search: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    per_page: int = Query(default=25, ge=1, le=100),
) -> SuccessResponse[ContactListResponse]:
    permission_menu = {"contact": "contacts", "lead": "leads", "customer": "customers"}[stage]
    await RoleService(session).check_permission(current_user, permission_menu, "delete")
    service = ContactService(ContactRepository(session))
    result = await service.list_deleted_by_stage(
        stage, current_user.id, workspace_id, search, page, per_page,
    )
    data = ContactListResponse(
        items=[ContactResponse.model_validate(item) for item in result["items"]],
        total=result["total"],
        page=result["page"],
        per_page=result["per_page"],
    )
    return SuccessResponse(
        success=True,
        message=f"Deleted {stage} records fetched successfully",
        data=data,
    )


@router.get(
    "/{contact_id}/timeline",
    summary="Get a contact, lead, or customer audit timeline",
)
async def get_contact_timeline(
    contact_id: UUID,
    session: DatabaseSession,
    current_user: CurrentUser,
    workspace_id: UUID | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    per_page: int = Query(default=100, ge=1, le=100),
):
    service = ContactService(ContactRepository(session))
    contact = await service.get_by_id(contact_id, current_user.id, workspace_id)
    permission_menu = {"contact": "contacts", "lead": "leads", "customer": "customers"}.get(contact.stage, "contacts")
    await RoleService(session).check_permission(current_user, permission_menu, "view")
    query = select(AuditLog).where(AuditLog.entity_id == str(contact_id))
    if contact.workspace_id is not None:
        query = query.where(AuditLog.workspace_id == contact.workspace_id)
    events = await session.scalars(query.order_by(AuditLog.event_at.desc()).offset((page - 1) * per_page).limit(per_page))
    return SuccessResponse(
        success=True,
        message="Record timeline fetched successfully",
        data=[{
            "id": event.id,
            "action": event.action,
            "entity_type": event.entity_type,
            "summary": event.summary,
            "actor_name": event.actor_name,
            "changed_fields": event.changed_fields,
            "changed_values": event.changed_values,
            "event_at": event.event_at,
        } for event in events],
    )
    return SuccessResponse(
        success=True,
        message=f"Deleted {stage} records fetched successfully",
        data=ContactListResponse(
            items=[ContactResponse.model_validate(item) for item in result["items"]],
            total=result["total"],
            page=page,
            per_page=per_page,
        ),
    )

@router.post(
    "/{contact_id}/image",
    response_model=SuccessResponse[ContactResponse],
    status_code=status.HTTP_200_OK,
    summary="Upload contact image",
    dependencies=[Depends(require_permission("contacts", "update"))],
)
async def upload_contact_image(
    contact_id: UUID,
    session: DatabaseSession,
    current_user: CurrentUser,
    workspace_id: UUID | None = Query(default=None),
    file: UploadFile = File(...),
) -> SuccessResponse[ContactResponse]:
    repository = ContactRepository(session)
    service = ContactService(repository)
 
    contact = await service.get_by_id(contact_id, current_user.id, workspace_id)
 
    image_path = await service.save_contact_image(
        current_user.id,
        contact_id,
        file,
        workspace_id,
    )
 
    await repository.update_by_id(
        contact_id,
        {
            "photo": image_path,
            "updated_by": current_user.id,
        },
    )
 
    contact = await service.get_by_id(contact_id, current_user.id, workspace_id)
 
    return SuccessResponse(
        success=True,
        message="Contact image uploaded successfully",
        data=ContactResponse.model_validate(contact),
    )
 
@router.post(
    "",
    response_model=SuccessResponse[ContactResponse],
    status_code=status.HTTP_201_CREATED,
    summary="Create a contact",
    dependencies=[Depends(require_permission("contacts", "create"))],
)
async def create_contact(
    payload: ContactCreateRequest,
    session: DatabaseSession,
    current_user: CurrentUser
) -> SuccessResponse[ContactResponse]:
    try:
        repository = ContactRepository(session)
        service = ContactService(repository)
 
        contact = await service.create(payload, current_user.id)
 
        return SuccessResponse(
            success=True,
            message="Contact created successfully",
            data=ContactResponse.model_validate(contact),
        )
    except (HTTPException, AppException):
        raise
    except Exception:
        logger.exception("Failed to create contact")
        raise HTTPException(
            status_code=500,
            detail="Failed to create contact.",
        )
 
 
@router.get(
    "/{contact_id}",
    response_model=SuccessResponse[ContactResponse],
    status_code=status.HTTP_200_OK,
    summary="Get contact by ID",
    dependencies=[Depends(require_permission("contacts", "view"))],
)
async def get_contact(
    contact_id: UUID,
    session: DatabaseSession,
    current_user: CurrentUser,
    workspace_id: UUID | None = Query(default=None),
) -> SuccessResponse[ContactResponse]:
    try:
        repository = ContactRepository(session)
        service = ContactService(repository)
 
        contact = await service.get_by_id(contact_id, current_user.id, workspace_id)
 
        return SuccessResponse(
            success=True,
            message="Contact fetched successfully",
            data=ContactResponse.model_validate(contact),
        )
    except (HTTPException, AppException):
        raise
    except Exception:
        logger.exception(
            "Failed to fetch contact",
            extra={"contact_id": str(contact_id)},
        )
        raise HTTPException(
            status_code=500,
            detail="Failed to fetch contact.",
        )
 
 
@router.put(
    "/{contact_id}",
    response_model=SuccessResponse[ContactResponse],
    status_code=status.HTTP_200_OK,
    summary="Update a contact",
    dependencies=[Depends(require_permission("contacts", "update"))],
)
async def update_contact(
    contact_id: UUID,
    payload: ContactUpdateRequest,
    session: DatabaseSession,
    current_user: CurrentUser,
    workspace_id: UUID | None = Query(default=None),
) -> SuccessResponse[ContactResponse]:
    try:
        repository = ContactRepository(session)
        service = ContactService(repository)
 
        contact = await service.update(
            contact_id,
            payload,
            current_user.id,
            workspace_id,
        )
 
        return SuccessResponse(
            success=True,
            message="Contact updated successfully",
            data=ContactResponse.model_validate(contact),
        )
    except (HTTPException, AppException):
        raise
    except Exception:
        logger.exception(
            "Failed to update contact",
            extra={"contact_id": str(contact_id)},
        )
        raise HTTPException(
            status_code=500,
            detail="Failed to update contact.",
        )
 
 
@router.post(
    "/{contact_id}/move-to-lead",
    response_model=SuccessResponse[ContactResponse],
    status_code=status.HTTP_200_OK,
    summary="Move contact to leads",
    dependencies=[Depends(require_permission("contacts", "update"))],
)
async def move_to_lead(
    contact_id: UUID,
    session: DatabaseSession,
    current_user: CurrentUser,
    workspace_id: UUID | None = Query(default=None),
) -> SuccessResponse[ContactResponse]:
    try:
        repository = ContactRepository(session)
        service = ContactService(repository)
 
        contact = await service.move_to(
            contact_id,
            "lead",
            current_user.id,
            workspace_id,
        )
 
        return SuccessResponse(
            success=True,
            message="Contact moved to leads successfully",
            data=ContactResponse.model_validate(contact),
        )
    except (HTTPException, AppException):
        raise
    except Exception:
        logger.exception("Failed to move contact to lead")
        raise HTTPException(
            status_code=500,
            detail="Failed to move contact to lead.",
        )
 
 
@router.post(
    "/{contact_id}/move-to-customer",
    response_model=SuccessResponse[ContactResponse],
    status_code=status.HTTP_200_OK,
    summary="Move contact to customers",
    dependencies=[Depends(require_permission("contacts", "update"))],
)
async def move_to_customer(
    contact_id: UUID,
    session: DatabaseSession,
    current_user: CurrentUser,
    workspace_id: UUID | None = Query(default=None),
) -> SuccessResponse[ContactResponse]:
    try:
        repository = ContactRepository(session)
        service = ContactService(repository)
 
        contact = await service.move_to(
            contact_id,
            "customer",
            current_user.id,
            workspace_id,
        )
 
        return SuccessResponse(
            success=True,
            message="Contact moved to customers successfully",
            data=ContactResponse.model_validate(contact),
        )
    except (HTTPException, AppException):
        raise
    except Exception:
        logger.exception("Failed to move contact to customer")
        raise HTTPException(
            status_code=500,
            detail="Failed to move contact to customer.",
        )
 
 
@router.post(
    "/restore",
    response_model=SuccessResponse[dict[str, int]],
    status_code=status.HTTP_200_OK,
    summary="Restore deleted contacts, leads, or customers",
)
async def restore_contacts(
    payload: ContactRestoreRequest,
    session: DatabaseSession,
    current_user: CurrentUser,
) -> SuccessResponse[dict[str, int]]:
    service = ContactService(ContactRepository(session))
    contacts = await service.get_deleted_records(
        payload.contact_ids, current_user.id, payload.workspace_id,
    )
    permission_menu = {"contact": "contacts", "lead": "leads", "customer": "customers"}
    role_service = RoleService(session)
    for menu_key in {permission_menu[contact.stage] for contact in contacts}:
        await role_service.check_permission(current_user, menu_key, "delete")
    restored = await service.restore_many(
        payload.contact_ids, current_user.id, payload.workspace_id,
    )
    return SuccessResponse(
        success=True,
        message="Selected records restored successfully",
        data={"restored": restored},
    )


@router.post(
    "/bulk-delete",
    response_model=SuccessResponse[dict[str, int]],
    status_code=status.HTTP_200_OK,
    summary="Bulk delete contacts",
    dependencies=[Depends(require_permission("contacts", "delete"))],
)
async def bulk_delete_contacts(
    payload: ContactBulkDeleteRequest,
    session: DatabaseSession,
    current_user: CurrentUser,
    workspace_id: UUID | None = Query(default=None),
) -> SuccessResponse[dict[str, int]]:
    try:
        repository = ContactRepository(session)
        service = ContactService(repository)
 
        deleted = await service.bulk_delete(
            payload.ids,
            current_user.id,
            workspace_id,
        )
 
        return SuccessResponse(
            success=True,
            message="Contacts deleted successfully",
            data={"deleted": deleted},
        )
    except (HTTPException, AppException):
        raise
    except Exception:
        logger.exception("Failed to bulk delete contacts")
        raise HTTPException(
            status_code=500,
            detail="Failed to bulk delete contacts.",
        )
 
 
@router.delete(
    "/{contact_id}",
    response_model=SuccessResponse[dict[str, str]],
    status_code=status.HTTP_200_OK,
    summary="Delete a contact",
    dependencies=[Depends(require_permission("contacts", "delete"))],
)
async def delete_contact(
    contact_id: UUID,
    session: DatabaseSession,
    current_user: CurrentUser,
    workspace_id: UUID | None = Query(default=None),
) -> SuccessResponse[dict[str, str]]:
    try:
        repository = ContactRepository(session)
        service = ContactService(repository)
 
        await service.delete(contact_id, current_user.id, workspace_id)
 
        return SuccessResponse(
            success=True,
            message="Contact deleted successfully",
            data={"deleted_id": str(contact_id)},
        )
    except (HTTPException, AppException):
        raise
    except Exception:
        logger.exception("Failed to delete contact")
        raise HTTPException(
            status_code=500,
            detail="Failed to delete contact.",
        )
