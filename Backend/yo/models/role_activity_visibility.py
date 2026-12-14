import uuid

from sqlalchemy import CheckConstraint, ForeignKey, String, UniqueConstraint, Uuid, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from yo.core.database.base import Base, TimestampMixin


class RoleActivityVisibility(Base, TimestampMixin):
    __tablename__ = "role_activity_visibility"
    __table_args__ = (
        CheckConstraint("visibility IN ('individual', 'all', 'other')", name="ck_role_activity_visibility_mode"),
        UniqueConstraint(
            "role_id", "menu_id", "workspace_id",
            name="uq_role_activity_visibility_scope",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    role_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("roles.id", ondelete="CASCADE"), nullable=False)
    menu_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("menus.id", ondelete="CASCADE"), nullable=False)
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    visibility: Mapped[str] = mapped_column(String(20), nullable=False, default="individual", server_default="individual")
    created_by_user_ids: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list, server_default=text("'[]'::jsonb"))
    assigned_to_user_ids: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list, server_default=text("'[]'::jsonb"))
    member_groups: Mapped[list[dict]] = mapped_column(JSONB, nullable=False, default=list, server_default=text("'[]'::jsonb"))
