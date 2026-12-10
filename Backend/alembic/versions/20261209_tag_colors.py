"""Add unique workspace-scoped colors to tags."""

import colorsys
from collections import defaultdict

import sqlalchemy as sa
from alembic import op


revision = "20261209_tag_colors"
down_revision = "20261209_visibility_groups"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("tags", sa.Column("color", sa.String(length=7), nullable=True))

    bind = op.get_bind()
    rows = bind.execute(
        sa.text("SELECT id, workspace_id FROM tags ORDER BY workspace_id, id")
    )
    next_color_index = defaultdict(int)
    colors_by_workspace = defaultdict(set)

    for tag_id, workspace_id in rows:
        color_index = next_color_index[workspace_id]
        while True:
            hue = (color_index * 0.618033988749895) % 1
            red, green, blue = colorsys.hsv_to_rgb(hue, 0.72, 0.90)
            color = f"#{round(red * 255):02X}{round(green * 255):02X}{round(blue * 255):02X}"
            if color not in colors_by_workspace[workspace_id]:
                break
            color_index += 1

        colors_by_workspace[workspace_id].add(color)
        next_color_index[workspace_id] = color_index + 1
        bind.execute(
            sa.text("UPDATE tags SET color = :color WHERE id = :tag_id"),
            {"color": color, "tag_id": tag_id},
        )

    op.alter_column(
        "tags",
        "color",
        existing_type=sa.String(length=7),
        nullable=False,
    )
    op.create_index(
        "uq_tags_workspace_color",
        "tags",
        ["workspace_id", "color"],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
        sqlite_where=sa.text("deleted_at IS NULL"),
    )


def downgrade():
    op.drop_index("uq_tags_workspace_color", table_name="tags")
    op.drop_column("tags", "color")
