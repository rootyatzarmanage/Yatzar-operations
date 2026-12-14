from collections import defaultdict
from datetime import date, datetime, time, timedelta, timezone
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import and_, select, or_

from yo.core.auth.dependencies import CurrentUser
from yo.core.config import settings
from yo.core.database.dependencies import DatabaseSession
from yo.core.schemas.responses import SuccessResponse
from yo.models.call import Call
from yo.models.meeting import Meeting
from yo.models.task import Task
from yo.repositories.workspace import WorkspaceRepository
from yo.repositories.task import TaskRepository
from yo.repositories.call import CallRepository
from yo.repositories.meeting import MeetingRepository
from yo.services.role import RoleService
from yo.schemas.responses.activity_workflow import CalendarOverviewItem

router = APIRouter(prefix="/calendar", tags=["Calendar"])


@router.get("/overview", response_model=SuccessResponse[list[CalendarOverviewItem]])
async def calendar_overview(
    session: DatabaseSession, current_user: CurrentUser,
    date_from: date = Query(...), date_to: date = Query(...),
):
    if date_to < date_from or (date_to - date_from).days > 366:
        raise HTTPException(422, "date_to must be after date_from and the range cannot exceed one year")
    workspaces = await WorkspaceRepository(session).list_for_user(current_user.id)
    workspace_names = {workspace.id: workspace.name for workspace in workspaces}
    ids = list(workspace_names)
    if not ids:
        return SuccessResponse(data=[])
    role_service = RoleService(session)
    activity_visibility = {
        workspace_id: await role_service.activity_visibility_for_workspace(current_user.role_id, workspace_id)
        for workspace_id in ids
    }
    task_visibility_scope = or_(*[
        and_(
            Task.workspace_id == workspace_id,
            TaskRepository.visibility_condition(activity_visibility[workspace_id]["tasks"], current_user.id),
        )
        for workspace_id in ids
    ])
    call_visibility_scope = or_(*[
        and_(
            Call.workspace_id == workspace_id,
            CallRepository.visibility_condition(activity_visibility[workspace_id]["calls"], current_user.id),
        )
        for workspace_id in ids
    ])
    meeting_visibility_scope = or_(*[
        and_(
            Meeting.workspace_id == workspace_id,
            MeetingRepository.user_can_access(current_user.id, activity_visibility[workspace_id]["meetings"]),
        )
        for workspace_id in ids
    ])
    zone = ZoneInfo(settings.MAIL_TIMEZONE)
    start = datetime.combine(date_from, time.min, tzinfo=zone).astimezone(timezone.utc)
    end = datetime.combine(date_to + timedelta(days=1), time.min, tzinfo=zone).astimezone(timezone.utc)
    counts = defaultdict(lambda: {"task_count": 0, "meeting_count": 0, "call_count": 0})
    tasks = await session.scalars(select(Task).where(
        Task.workspace_id.in_(ids), Task.deleted_at.is_(None), task_visibility_scope,
        Task.due_date >= date_from, Task.due_date <= date_to,
        Task.status != "Completed",
    ))
    for task in tasks:
        counts[(task.due_date, task.workspace_id)]["task_count"] += 1
    meetings = await session.scalars(select(Meeting).where(
        Meeting.workspace_id.in_(ids), Meeting.deleted_at.is_(None), meeting_visibility_scope,
        Meeting.starts_at >= start, Meeting.starts_at < end,
    ))
    for meeting in meetings:
        event_date = meeting.starts_at.astimezone(zone).date()
        counts[(event_date, meeting.workspace_id)]["meeting_count"] += 1
    calls = await session.scalars(select(Call).where(
        Call.workspace_id.in_(ids), Call.deleted_at.is_(None), call_visibility_scope,
        Call.call_status == "Scheduled", Call.call_start_time >= start, Call.call_start_time < end,
    ))
    for call in calls:
        event_date = call.call_start_time.astimezone(zone).date()
        counts[(event_date, call.workspace_id)]["call_count"] += 1
    followups = await session.scalars(select(Call).where(
        Call.workspace_id.in_(ids), Call.deleted_at.is_(None), call_visibility_scope,
        Call.follow_up_at >= start, Call.follow_up_at < end,
    ))
    for call in followups:
        event_date = call.follow_up_at.astimezone(zone).date()
        counts[(event_date, call.workspace_id)]["call_count"] += 1
    return SuccessResponse(data=[
        CalendarOverviewItem(date=event_date.isoformat(), workspace_id=workspace_id,
                             workspace_name=workspace_names[workspace_id], **values)
        for (event_date, workspace_id), values in sorted(
            counts.items(), key=lambda item: (item[0][0], workspace_names[item[0][1]].casefold()),
        )
    ])
