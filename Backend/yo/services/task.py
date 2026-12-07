from datetime import datetime, timezone
from uuid import UUID, uuid4
from fastapi import HTTPException

from yo.services.workspace import WorkspaceService
from yo.core.assignee import validate_assignee
from yo.repositories.task import TaskRepository
from yo.schemas.requests.task import TaskCreateRequest, TaskUpdateRequest
from yo.models.user import User
from yo.models.workspace import Workspace
from yo.services.notifications import create_notification
from yo.core.reminders import refresh_next_reminder_at
from yo.core.mail_worker_notify import notify_mail_worker

TASK_STATUSES = {"Not Started", "Deferred", "In Progress", "Waiting for input", "Completed"}


def user_label(user):
    if not user:
        return "A workspace member"
    return " ".join(part for part in (user.first_name, user.last_name) if part).strip() or user.username


class TaskService:
    def __init__(self, repository: TaskRepository, user_id: UUID):
        self.repository = repository
        self.user_id = user_id

    @staticmethod
    def _validate_reminder(enabled, at, kind):
        if enabled and at is None:
            raise HTTPException(400, "reminder_at is required when reminders are enabled.")
        if enabled and (kind or "").lower() not in {"email", "popup", "email and popup"}:
            raise HTTPException(400, "reminder_type must be Email, Popup, or Email and Popup.")

    async def _validate_selection(self, selection, user_id: UUID) -> dict:
        selection_type = selection.selection_type
        contact_ids = list(set(selection.contact_ids))
        tag_id = selection.tag_id

        if selection_type == "name":
            tag_id = None

        elif selection_type == "tag":
            if tag_id is None:
                raise HTTPException(400, "Select a tag.")

            tag = await self.repository.get_active_tag(tag_id)
            if not tag:
                raise HTTPException(
                    400, "Selected tag is not active or does not exist."
                )

            contacts = await self.repository.get_customers(contact_ids, user_id)

            if len(contacts) != len(contact_ids):
                raise HTTPException(
                    400, "One or more selected contacts do not exist or are deleted."
                )

            if any(contact.tag_id != tag_id for contact in contacts):
                raise HTTPException(
                    400, "All selected contacts must belong to the selected tag."
                )

        contacts = await self.repository.get_customers(contact_ids, user_id)
        if len(contacts) != len(contact_ids):
            raise HTTPException(
                400, "One or more selected contacts do not exist or are deleted."
            )

        return {
            "selection_type": selection_type,
            "tag_id": str(tag_id) if tag_id else None,
            "contact_ids": [str(contact_id) for contact_id in contact_ids],
        }

    async def list_tasks(self, user_id: UUID, search: str | None = None):
        if self.repository.workspace_id is not None:
            await WorkspaceService(self.repository.session).ensure_access(
                self.user_id, self.repository.workspace_id,
            )
        return await self.repository.list_tasks(user_id, search)

    async def get_task(self, task_id: UUID, user_id: UUID):
        await WorkspaceService(self.repository.session).ensure_access(
            self.user_id, self.repository.workspace_id,
        )
        task = await self.repository.get_by_id(task_id, user_id)
        if not task:
            raise HTTPException(404, "Task not found.")
        return task

    async def create_task(self, request: TaskCreateRequest, user_id: UUID):
        await WorkspaceService(self.repository.session).ensure_access(
            self.user_id, self.repository.workspace_id,
        )
        self._validate_reminder(request.reminder_enabled, request.reminder_at, request.reminder_type)
        await validate_assignee(self.repository.session, request.assigned_to, self.repository.workspace_id)
        values = request.model_dump(exclude={"contact_selection"})
        if values.get("due_date") is None:
            values["due_time"] = None
        values["contact_selection"] = await self._validate_selection(
            request.contact_selection, user_id
        )
        values["task_owner_id"] = user_id
        values["created_by"] = user_id
        values["updated_by"] = user_id

        task = await self.repository.create(values)
        await refresh_next_reminder_at(self.repository.session, task)
        if task.assigned_to and task.assigned_to != user_id:
            await self._notify(task, task.assigned_to, "Task assigned", f"{user_label(await self.repository.session.get(User, user_id))} assigned you: {task.subject}", f"task:assign:{uuid4()}")
        return task

    async def update_task(self, task_id: UUID, request: TaskUpdateRequest, user_id: UUID):
        await WorkspaceService(self.repository.session).ensure_access(
            self.user_id, self.repository.workspace_id,
        )
        task = await self.get_task(task_id, user_id)
        if task.task_owner_id != user_id:
            raise HTTPException(403, "Only the task owner can edit task details.")
        values = request.model_dump(exclude_unset=True)
        if values.get("due_date", task.due_date) is None:
            values["due_time"] = None
        self._validate_reminder(
            values.get("reminder_enabled", task.reminder_enabled),
            values.get("reminder_at", task.reminder_at),
            values.get("reminder_type", task.reminder_type),
        )
        if values.get("assigned_to") is not None:
            await validate_assignee(self.repository.session, values["assigned_to"], self.repository.workspace_id)

        if "contact_selection" in values:
            selection = request.contact_selection
            if selection is not None:
                values["contact_selection"] = await self._validate_selection(
                    selection, user_id
                )

        values["updated_by"] = user_id
        changed_assignee = values.get("assigned_to") and values.get("assigned_to") != task.assigned_to
        updated = await self.repository.update(task, values)
        await refresh_next_reminder_at(self.repository.session, updated)
        if changed_assignee and updated.assigned_to != user_id:
            await self._notify(updated, updated.assigned_to, "Task assigned", f"{user_label(await self.repository.session.get(User, user_id))} assigned you: {updated.subject}", f"task:assign:{uuid4()}")
        return updated

    async def _notify(self, task, recipient_id, title, message, dedupe_key):
        workspace = await self.repository.session.get(Workspace, task.workspace_id)
        await create_notification(
            self.repository.session, recipient_id, task.workspace_id, "task", task.id,
            title, f"{message} · {workspace.name if workspace else 'Workspace'}",
            f"/workspace/{task.workspace_id}/task?task_id={task.id}", dedupe_key,
        )

    async def assignee_update(self, task_id: UUID, status: str | None, reply: str | None, user_id: UUID):
        task = await self.get_task(task_id, user_id)
        if task.assigned_to != user_id:
            raise HTTPException(403, "Only the assigned user can update task status or reply.")
        if status is not None:
            if status not in TASK_STATUSES:
                raise HTTPException(422, "Invalid task status.")
            task.status = status
        message = (reply or "").strip()
        if message:
            task.reply = message
            task.reply_by = user_id
            task.reply_at = datetime.now(timezone.utc)
        await self.repository.session.flush()
        await refresh_next_reminder_at(self.repository.session, task)
        actor = user_label(await self.repository.session.get(User, user_id))
        workspace = await self.repository.session.get(Workspace, task.workspace_id)
        details = f"{actor} updated {task.subject} in {workspace.name if workspace else 'Workspace'}; status: {task.status}."
        await self._notify(task, task.task_owner_id, "Task updated", details, f"task:update:{uuid4()}")
        return task

    async def delete_task(self, task_id: UUID, user_id: UUID):
        await WorkspaceService(self.repository.session).ensure_access(
            self.user_id, self.repository.workspace_id,
        )
        task = await self.get_task(task_id, user_id)
        await self.repository.soft_delete(task, user_id)
        task.next_reminder_at = None
        await self.repository.session.flush()
        await notify_mail_worker(self.repository.session)
