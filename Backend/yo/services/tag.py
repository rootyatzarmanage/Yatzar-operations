import uuid
from sqlalchemy import select

from yo.core.exceptions import AppException, NotFoundException
from yo.repositories.tag import TagRepository
from yo.schemas.requests.tag import TagCreateRequest, TagUpdateRequest
from yo.models.tag import Tag


class TagService:

    @staticmethod
    def normalize_name(name: str) -> str:
        return "".join(name.split()).lower()

    def __init__(self, repository: TagRepository):
        self.repository = repository

    async def list_tags(self, include_inactive: bool = False):
        return await self.repository.list_tags(include_inactive)

    async def get_tag(self, tag_id: uuid.UUID):
        tag = await self.repository.get_tag(tag_id)
        if not tag:
            raise NotFoundException("Tag", str(tag_id))
        return tag

    async def _ensure_unique_color(
        self,
        color: str,
        workspace_id: uuid.UUID | None,
        exclude_tag_id: uuid.UUID | None = None,
    ) -> str:
        normalized_color = color.upper()
        query = select(Tag.id).where(
            Tag.workspace_id == workspace_id,
            Tag.deleted_at.is_(None),
            Tag.color == normalized_color,
        )
        if exclude_tag_id is not None:
            query = query.where(Tag.id != exclude_tag_id)
        if await self.repository.session.scalar(query):
            raise AppException("Tag color already exists in this workspace.", 409)
        return normalized_color

    async def create_tag(self,request: TagCreateRequest,user_id: uuid.UUID):
        name = request.name.strip()
        normalized_name = self.normalize_name(name)
        if not normalized_name:
            raise AppException("Tag name cannot be empty.", 400)
        existing_tags = list(await self.repository.session.scalars(select(Tag).where(
            Tag.workspace_id == request.workspace_id,
        )))
        same_name = next(
            (tag for tag in existing_tags if self.normalize_name(tag.name) == normalized_name),
            None,
        )
        if same_name and same_name.deleted_at is None:
            raise AppException("Tag name already exists.", 409)

        color = await self._ensure_unique_color(request.color, request.workspace_id)
        if same_name:
            # Tags are soft-deleted and their name remains unique per workspace.
            # Reuse the row so existing CRM records keep their tag relationship.
            return await self.repository.update_tag(same_name, {
                "name": name,
                "color": color,
                "status": request.status,
                "deleted_at": None,
                "deleted_by": None,
                "created_by": user_id,
            })

        return await self.repository.create_tag(
            name=name,
            color=color,
            status=request.status,
            user_id=user_id,
            workspace_id=request.workspace_id,
        )

    async def update_tag(self,tag_id: uuid.UUID,request: TagUpdateRequest):
        tag = await self.get_tag(tag_id)
        values = request.model_dump(exclude_unset=True)

        if "name" in values:
            name = values["name"]
            if name is None:
                raise AppException("Tag name cannot be empty.", 400)
            name = name.strip()
            normalized_name = self.normalize_name(name)
            if not normalized_name:
                raise AppException("Tag name cannot be empty.", 400)
            values["name"] = name

            existing_tags = await self.repository.session.scalars(select(Tag).where(
                Tag.workspace_id == tag.workspace_id,
                Tag.deleted_at.is_(None),
            ))
            if any(self.normalize_name(item.name) == normalized_name and item.id != tag_id for item in existing_tags):
                raise AppException("Tag name already exists.", 409)

        if "color" in values:
            if values["color"] is None:
                raise AppException("Tag color cannot be empty.", 400)
            values["color"] = await self._ensure_unique_color(
                values["color"],
                tag.workspace_id,
                exclude_tag_id=tag_id,
            )

        return await self.repository.update_tag(tag, values)

    async def delete_tag(self,tag_id: uuid.UUID,user_id: uuid.UUID):
        tag = await self.get_tag(tag_id)
        await self.repository.delete_tag(tag, user_id)
