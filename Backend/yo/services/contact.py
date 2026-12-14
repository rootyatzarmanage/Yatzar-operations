from uuid import UUID,uuid4
from datetime import datetime, timezone
from sqlalchemy import func, select
from fastapi import  UploadFile
 
from yo.core.exceptions import (
    AppException,
    ConflictException,
    NotFoundException,
)
from yo.core.storage import STORAGE_DIR, read_image
from yo.models.contact import Contact
from yo.models.contact import ContactTag
from yo.models.tag import Tag
from yo.models.user import User
from yo.repositories.contact import ContactRepository
from yo.repositories.workspace import WorkspaceRepository
from yo.schemas.requests.contact import ContactCreateRequest,ContactUpdateRequest
 
class ContactService:
 
    def __init__(self,repository: ContactRepository,):
        self.repository = repository
 
    async def _ensure_workspace_access(self, workspace_id: UUID | None, user_id: UUID) -> None:
        access = WorkspaceRepository(self.repository.session)
        if workspace_id is None:
            if await access.is_super_admin(user_id):
                return
            raise AppException("Select a workspace to access contacts.", 403)
        if not await access.user_has_workspace(user_id, workspace_id):
            raise AppException("You do not have access to the selected workspace.", 403)

    async def _ensure_tag_workspace(self, tag_id: UUID | None, workspace_id: UUID | None) -> None:
        if tag_id is None:
            return
        tag = await self.repository.session.scalar(select(Tag.id).where(
            Tag.id == tag_id, Tag.workspace_id == workspace_id,
            Tag.status == 1, Tag.deleted_at.is_(None),
        ))
        if tag is None:
            raise AppException("Select an active tag from this workspace.", 400)

    async def _ensure_owner_workspace(self, owner_id: UUID | None, workspace_id: UUID | None) -> None:
        if owner_id is None:
            return
        owner = await self.repository.session.scalar(select(User).where(
            User.id == owner_id, User.is_active.is_(True), User.deleted_at.is_(None),
        ))
        if owner is None or workspace_id is None or not await WorkspaceRepository(self.repository.session).user_has_workspace(owner_id, workspace_id):
            raise AppException("Select an active owner from this workspace.", 400)

    async def _tag_ids_from_names(self, names: str | None, workspace_id: UUID | None) -> list[UUID]:
        ids = []
        for name in (names or "").replace(";", ",").split(","):
            if name.strip():
                tag_id = await self._tag_id_from_name(name, workspace_id)
                if tag_id and tag_id not in ids:
                    ids.append(tag_id)
        return ids

    async def _normalize_and_check_email(
        self, email: str | None, workspace_id: UUID | None, exclude_id: UUID | None = None
    ) -> str | None:
        normalized = email.strip().lower() if email and email.strip() else None
        if normalized is None:
            return None
        query = select(Contact.id).where(
            Contact.workspace_id == workspace_id,
            Contact.deleted_at.is_(None),
            func.lower(func.trim(Contact.email)) == normalized,
        )
        if exclude_id is not None:
            query = query.where(Contact.id != exclude_id)
        if await self.repository.session.scalar(query) is not None:
            raise ConflictException("A contact, lead, or customer with this email already exists in this workspace.")
        return normalized

    async def _tag_id_from_name(self, name: str | None, workspace_id: UUID | None) -> UUID | None:
        normalized = "".join((name or "").split()).lower()
        if not normalized:
            return None
        tags = list(await self.repository.session.scalars(select(Tag).where(
            Tag.workspace_id == workspace_id, Tag.status == 1, Tag.deleted_at.is_(None),
        )))
        matching = [tag for tag in tags if "".join(tag.name.split()).lower() == normalized]
        if len(matching) != 1:
            raise AppException("Tag name was not found uniquely in this workspace.", 400)
        return matching[0].id
 
    async def get_by_id(
        self,
        contact_id: UUID,
        user_id: UUID,
        workspace_id: UUID | None = None,
    ) -> Contact:
        await self._ensure_workspace_access(workspace_id, user_id)
        contact = await self.repository.get_detail(contact_id, user_id)
        if not contact or (
            workspace_id is not None and contact.workspace_id != workspace_id
        ):
            raise NotFoundException(
                "Contact",
                str(contact_id),
            )
        return contact
 
    async def create(self,request: ContactCreateRequest,user_id: UUID,) -> Contact:
        await self._ensure_workspace_access(request.workspace_id, user_id)
        if request.tag_ids is not None:
            tag_ids = list(dict.fromkeys(request.tag_ids))
        elif request.tag_name is not None:
            tag_ids = await self._tag_ids_from_names(request.tag_name, request.workspace_id)
        else:
            tag_ids = [request.tag_id] if request.tag_id else []
        for tag_id in tag_ids:
            await self._ensure_tag_workspace(tag_id, request.workspace_id)
        owner_id = request.owner_id or user_id
        await self._ensure_owner_workspace(owner_id, request.workspace_id)
        values = request.model_dump(exclude={"tag_name", "tag_ids", "owner_id"})
        values["email"] = await self._normalize_and_check_email(values.get("email"), request.workspace_id)
        values["tag_id"] = tag_ids[0] if tag_ids else None
        values["owner_id"] = owner_id
        values["email_opt_out"] = bool(values.get("email_opt_out", False))
        contact = await self.repository.create(
            Contact(
                **values,
                tag_links=[ContactTag(tag_id=tag_id) for tag_id in tag_ids],
                stage="contact",
                created_by=user_id,
            )
        )
        return await self.get_by_id(contact.id, user_id, request.workspace_id)
 
    async def save_contact_image(
        self,
        user_id: UUID,
        contact_id: UUID,
        file: UploadFile,
        workspace_id: UUID | None = None,
    ) -> str:
        await self.get_by_id(contact_id, user_id, workspace_id)
        content, extension = await read_image(file)
 
        user_storage_dir = STORAGE_DIR / str(user_id)
        user_storage_dir.mkdir(parents=True, exist_ok=True)
 
        filename = f"contact_{contact_id}_{uuid4().hex}{extension}"
        destination = user_storage_dir / filename
 
        destination.write_bytes(content)
 
        return f"storage/{user_id}/{filename}"
 
 
    async def list_by_stage(self,stage: str, user_id: UUID, search: str | None = None, page: int = 1, per_page: int = 5, workspace_id: UUID | None = None):
        await self._ensure_workspace_access(workspace_id, user_id)
        return await self.repository.list_by_stage(
            user_id=user_id, workspace_id=workspace_id,
            stage=stage,
            search=search,
            page=page,
            per_page=per_page,
        )
 
    async def update(
        self,
        contact_id: UUID,
        request: ContactUpdateRequest,
        user_id: UUID,
        workspace_id: UUID | None = None,
    ) -> Contact:
        contact = await self.get_by_id(contact_id, user_id, workspace_id)
        values = request.model_dump(exclude_unset=True)
        tag_name = values.pop("tag_name", None)
        requested_tag_ids = values.pop("tag_ids", None)
        if values.get("purchased_products") is None:
            values.pop("purchased_products", None)
        if "owner_id" in values:
            await self._ensure_owner_workspace(values["owner_id"], values.get("workspace_id", workspace_id))
        if "workspace_id" in values:
            # A workspace-scoped edit must not move a contact outside the
            # workspace whose permission was used to open the record.
            if workspace_id is not None and values["workspace_id"] != workspace_id:
                raise AppException(
                    "Contacts can only be edited within the selected workspace.",
                    403,
                )
            await self._ensure_workspace_access(values["workspace_id"], user_id)
        target_workspace = values.get("workspace_id", workspace_id)
        if "email" in values or "workspace_id" in values:
            values["email"] = await self._normalize_and_check_email(
                values.get("email", (await self.get_by_id(contact_id, user_id, workspace_id)).email),
                target_workspace,
                contact_id,
            )
        if requested_tag_ids is None and tag_name is not None:
            requested_tag_ids = await self._tag_ids_from_names(tag_name, target_workspace)
        elif requested_tag_ids is None and "tag_id" in values:
            requested_tag_ids = [values["tag_id"]] if values["tag_id"] else []
        if requested_tag_ids is not None:
            requested_tag_ids = list(dict.fromkeys(requested_tag_ids))
            for tag_id in requested_tag_ids:
                await self._ensure_tag_workspace(tag_id, target_workspace)
            values["tag_id"] = requested_tag_ids[0] if requested_tag_ids else None
        if (
            "email_opt_out" in values
            and values["email_opt_out"] is None
        ):
            values["email_opt_out"] = False
 
        values["updated_by"] = user_id
        for field, value in values.items():
            setattr(contact, field, value)
        contact.updated_at = datetime.now(timezone.utc)
        if requested_tag_ids is not None:
            existing_tag_ids = {link.tag_id for link in contact.tag_links}
            if existing_tag_ids != set(requested_tag_ids):
                contact.tag_links = [ContactTag(tag_id=tag_id) for tag_id in requested_tag_ids]
                await self.repository.session.flush()
        return contact
 
    async def move_to(
        self,
        contact_id: UUID,
        stage: str,
        user_id: UUID,
        workspace_id: UUID | None = None,
    ) -> Contact:
        if stage not in {"lead", "customer"}:
            raise AppException("Invalid contact stage.", 400)
        contact = await self.get_by_id(contact_id, user_id, workspace_id)
        if contact.stage == stage:
            raise ConflictException(
                f"Record is already a {stage}."
            )
        await self.repository.update_by_id(
            contact_id,
            {
                "stage": stage,
                "updated_by": user_id,
            },
        )
        return await self.get_by_id(contact_id, user_id, workspace_id)
 
    async def delete(
        self,
        contact_id: UUID,
        user_id: UUID,
        workspace_id: UUID | None = None,
    ) -> None:
        await self.get_by_id(contact_id, user_id, workspace_id)
        await self.repository.soft_delete(contact_id,user_id)
 
    async def bulk_delete(
        self,
        ids: list[UUID],
        user_id: UUID,
        workspace_id: UUID | None = None,
    ) -> int:
        # Validate the complete batch before writing any row.
        for contact_id in set(ids):
            await self.get_by_id(contact_id, user_id, workspace_id)
        return await self.repository.soft_delete_many(ids,user_id)

    async def list_deleted_by_stage(
        self,
        stage: str,
        user_id: UUID,
        workspace_id: UUID,
        search: str | None = None,
        page: int = 1,
        per_page: int = 25,
    ):
        await self._ensure_workspace_access(workspace_id, user_id)
        return await self.repository.list_deleted_by_stage(
            user_id=user_id,
            workspace_id=workspace_id,
            stage=stage,
            search=search,
            page=page,
            per_page=per_page,
        )

    async def get_deleted_records(
        self, ids: list[UUID], user_id: UUID, workspace_id: UUID,
    ) -> list[Contact]:
        await self._ensure_workspace_access(workspace_id, user_id)
        contacts = await self.repository.get_deleted_by_ids(ids, user_id, workspace_id)
        if len(contacts) != len(set(ids)):
            raise NotFoundException("Deleted contact", "one or more selected records")
        return contacts

    async def restore_many(
        self, ids: list[UUID], user_id: UUID, workspace_id: UUID,
    ) -> int:
        contacts = await self.get_deleted_records(ids, user_id, workspace_id)
        return await self.repository.restore_many(contacts, user_id)
