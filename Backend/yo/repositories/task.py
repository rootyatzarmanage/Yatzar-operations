import uuid
from datetime import datetime, timezone

from sqlalchemy import false, func, or_, select, true
from sqlalchemy.ext.asyncio import AsyncSession

from yo.models.task import Task
from yo.core.search import ilike_pattern
from yo.models.contact import Contact
from yo.models.tag import Tag
from yo.models.employee import Employee
from yo.models.user import User, user_workspaces
from yo.repositories.contact import ContactRepository
from yo.repositories.workspace import WorkspaceRepository


class TaskRepository:
    def __init__(self, session: AsyncSession, workspace_id: uuid.UUID | None):
        self.session = session
        self.workspace_id = workspace_id

    @staticmethod
    def visibility_condition(visibility: dict | None, user_id: uuid.UUID):
        visibility = visibility or {"visibility": "individual"}
        if visibility.get("visibility") == "all":
            return true()
        if visibility.get("visibility") == "other":
            created_by_ids = visibility.get("created_by_user_ids", [])
            assigned_to_ids = visibility.get("assigned_to_user_ids", [])
            return or_(Task.created_by.in_(created_by_ids), Task.assigned_to.in_(assigned_to_ids))
        return or_(Task.task_owner_id == user_id, Task.assigned_to == user_id)

    async def list_tasks(self, user_id: uuid.UUID, search: str | None = None, visibility: dict | None = None):
        query = select(Task).where(
            Task.deleted_at.is_(None),
            WorkspaceRepository.scope_condition(Task.workspace_id, user_id, self.workspace_id),
            self.visibility_condition(visibility, user_id),
        )

        search_term = ilike_pattern(search)
        if search_term:
            query = query.where(
                Task.subject.ilike(search_term, escape="\\")
            )

        result = await self.session.execute(
            query.order_by(Task.created_at.desc())
        )
        return list(result.scalars().all())

    async def get_by_id(self, task_id: uuid.UUID, user_id: uuid.UUID, visibility: dict | None = None):
        result = await self.session.execute(
            select(Task).where(
                Task.id == task_id,
                Task.deleted_at.is_(None),
                Task.workspace_id == self.workspace_id,
                self.visibility_condition(visibility, user_id),
            )
        )
        return result.scalar_one_or_none()

    async def reallocation_options(self, workspace_id: uuid.UUID):
        counts_result = await self.session.execute(
            select(Task.assigned_to, Task.status, func.count())
            .where(
                Task.workspace_id == workspace_id,
                Task.deleted_at.is_(None),
                Task.assigned_to.is_not(None),
            )
            .group_by(Task.assigned_to, Task.status)
        )
        counts: dict[uuid.UUID, dict[str, int]] = {}
        for user_id, status, count in counts_result.all():
            user_counts = counts.setdefault(user_id, {"pending_tasks": 0, "completed_tasks": 0})
            user_counts["completed_tasks" if status == "Completed" else "pending_tasks"] += count

        people_result = await self.session.execute(
            select(User, Employee)
            .outerjoin(Employee, Employee.user_id == User.id)
            .where(User.id.in_(counts) if counts else false())
        )
        task_assignees = {user.id: (user, employee) for user, employee in people_result.all()}
        member_result = await self.session.execute(
            select(User, Employee)
            .join(user_workspaces, user_workspaces.c.user_id == User.id)
            .outerjoin(Employee, Employee.user_id == User.id)
            .where(user_workspaces.c.workspace_id == workspace_id)
            .order_by(User.first_name, User.last_name, User.username)
        )
        workspace_people = {user.id: (user, employee) for user, employee in member_result.all()}

        def current_employee(user, employee):
            return bool(
                user.is_active and user.deleted_at is None
                and (employee is None or (
                    employee.status == 1
                    and employee.deleted_at is None
                    and (not employee.employment_status or employee.employment_status.strip().lower() == "active")
                ))
            )

        def person(user_id, user, employee):
            name = None
            if employee:
                name = employee.display_name or employee.employee_name
            if not name and user:
                name = " ".join(part for part in (user.first_name, user.last_name) if part).strip() or user.username
            return {"user_id": user_id, "name": name or "Former user"}

        former_assignees = []
        for user_id, task_counts in counts.items():
            pair = task_assignees.get(user_id)
            if pair is None:
                former_assignees.append({**person(user_id, None, None), **task_counts})
                continue
            user, employee = pair
            if user_id in workspace_people and current_employee(user, employee):
                continue
            former_assignees.append({**person(user_id, user, employee), **task_counts})

        active_members = []
        for user_id, (user, employee) in workspace_people.items():
            if current_employee(user, employee):
                active_members.append(person(user_id, user, employee))
        former_assignees.sort(key=lambda item: item["name"].casefold())
        active_members.sort(key=lambda item: item["name"].casefold())
        return {"former_assignees": former_assignees, "active_members": active_members}

    async def reallocation_person(self, user_id: uuid.UUID):
        result = await self.session.execute(
            select(User, Employee).outerjoin(Employee, Employee.user_id == User.id).where(User.id == user_id)
        )
        row = result.first()
        return row if row else None

    async def reallocation_tasks(self, workspace_id: uuid.UUID, from_user_id: uuid.UUID, *, lock: bool = False):
        query = select(Task).where(
            Task.workspace_id == workspace_id,
            Task.assigned_to == from_user_id,
            Task.deleted_at.is_(None),
        ).order_by(Task.created_at, Task.id)
        if lock:
            query = query.with_for_update()
        result = await self.session.execute(query)
        return list(result.scalars().all())

    async def get_active_tag(self, tag_id: uuid.UUID):
        result = await self.session.execute(
            select(Tag).where(
                Tag.id == tag_id,
                Tag.workspace_id == self.workspace_id,
                Tag.status == 1,
                Tag.deleted_at.is_(None),
            )
        )
        return result.scalar_one_or_none()

    async def get_customers(self, contact_ids: list[uuid.UUID], user_id: uuid.UUID, workspace_id: uuid.UUID | None = None):
        if not contact_ids:
            return []

        result = await self.session.execute(
            select(Contact).where(
                Contact.id.in_(contact_ids),
                ContactRepository.access_condition(user_id),
                Contact.workspace_id == (workspace_id if workspace_id is not None else self.workspace_id),
                Contact.deleted_at.is_(None),
            )
        )
        return list(result.scalars().all())

    async def create(self, values: dict):
        task = Task(**values)
        self.session.add(task)

        await self.session.flush()
        await self.session.refresh(task)

        return task

    async def update(self, task: Task, values: dict):
        for key, value in values.items():
            setattr(task, key, value)

        await self.session.flush()
        await self.session.refresh(task)

        return task

    async def soft_delete(self, task: Task, user_id: uuid.UUID):
        task.deleted_at = datetime.now(timezone.utc)
        task.deleted_by = user_id

        await self.session.flush()
