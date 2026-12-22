"""Store Register folders and favourites in inventory_files."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "20261222_inventory_register"
down_revision = "20261222_inventory_favourites"
branch_labels = None
depends_on = None

FILE_COLUMNS = ("storage_name", "content_type", "size", "uploaded_by")


def upgrade():
    op.add_column("inventory_files", sa.Column("is_folder", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column(
        "inventory_files",
        sa.Column("favourite_user_ids", postgresql.ARRAY(sa.Uuid()), nullable=False, server_default=sa.text("'{}'")),
    )
    for column in FILE_COLUMNS:
        op.alter_column("inventory_files", column, nullable=True)
    op.create_check_constraint(
        "ck_inventory_files_required_metadata", "inventory_files",
        "is_folder OR (storage_name IS NOT NULL AND content_type IS NOT NULL AND size IS NOT NULL AND uploaded_by IS NOT NULL)",
    )
    op.drop_constraint("fk_inventory_files_folder_id", "inventory_files", type_="foreignkey")
    op.execute("""
        INSERT INTO inventory_files (id, workspace_id, contact_id, folder_id, name, uploaded_at, is_folder)
        SELECT id, workspace_id, contact_id, parent_id, name, CURRENT_TIMESTAMP, true
        FROM inventory_folders
    """)
    op.execute("""
        UPDATE inventory_files AS file
        SET favourite_user_ids = favourites.user_ids
        FROM (
            SELECT file_id, array_agg(user_id ORDER BY user_id) AS user_ids
            FROM inventory_file_favourites
            GROUP BY file_id
        ) AS favourites
        WHERE file.id = favourites.file_id
    """)
    op.create_foreign_key(
        "fk_inventory_files_folder_id", "inventory_files", "inventory_files",
        ["folder_id"], ["id"], ondelete="SET NULL",
    )
    op.drop_table("inventory_file_favourites")
    op.drop_table("inventory_folders")
    op.create_index(
        "ix_inventory_files_root_folder_name", "inventory_files", ["contact_id", "name"],
        unique=True, postgresql_where=sa.text("is_folder AND folder_id IS NULL"),
    )
    op.create_index(
        "ix_inventory_files_child_folder_name", "inventory_files", ["folder_id", "name"],
        unique=True, postgresql_where=sa.text("is_folder AND folder_id IS NOT NULL"),
    )


def downgrade():
    op.create_table(
        "inventory_folders",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("workspace_id", sa.Uuid(), sa.ForeignKey("workspaces.id"), nullable=False),
        sa.Column("contact_id", sa.Uuid(), sa.ForeignKey("contacts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("parent_id", sa.Uuid(), sa.ForeignKey(
            "inventory_folders.id", name="fk_inventory_folders_parent_id", ondelete="CASCADE",
        )),
    )
    op.create_index(
        "ix_inventory_folders_root_name", "inventory_folders", ["contact_id", "name"],
        unique=True, postgresql_where=sa.text("parent_id IS NULL"),
    )
    op.create_index("ix_inventory_folders_child_name", "inventory_folders", ["parent_id", "name"], unique=True)
    op.execute("""
        INSERT INTO inventory_folders (id, workspace_id, contact_id, parent_id, name)
        SELECT id, workspace_id, contact_id, folder_id, name
        FROM inventory_files
        WHERE is_folder
    """)
    op.create_table(
        "inventory_file_favourites",
        sa.Column("file_id", sa.Uuid(), sa.ForeignKey("inventory_files.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
    )
    op.create_index("ix_inventory_file_favourites_user_id", "inventory_file_favourites", ["user_id"])
    op.execute("""
        INSERT INTO inventory_file_favourites (file_id, user_id)
        SELECT file.id, account.id
        FROM inventory_files AS file
        JOIN users AS account ON account.id = ANY(file.favourite_user_ids)
        WHERE NOT file.is_folder
    """)
    op.drop_index("ix_inventory_files_child_folder_name", table_name="inventory_files")
    op.drop_index("ix_inventory_files_root_folder_name", table_name="inventory_files")
    op.drop_constraint("fk_inventory_files_folder_id", "inventory_files", type_="foreignkey")
    op.execute("DELETE FROM inventory_files WHERE is_folder")
    op.create_foreign_key(
        "fk_inventory_files_folder_id", "inventory_files", "inventory_folders",
        ["folder_id"], ["id"], ondelete="SET NULL",
    )
    op.drop_constraint("ck_inventory_files_required_metadata", "inventory_files", type_="check")
    for column in FILE_COLUMNS:
        op.alter_column("inventory_files", column, nullable=False)
    op.drop_column("inventory_files", "favourite_user_ids")
    op.drop_column("inventory_files", "is_folder")
