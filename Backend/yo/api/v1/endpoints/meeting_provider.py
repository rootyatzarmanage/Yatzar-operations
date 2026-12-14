import html
import logging
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from starlette.concurrency import run_in_threadpool

from yo.core.auth.dependencies import CurrentUser
from yo.core.database.dependencies import DatabaseSession
from yo.core.microsoft_teams import authorization_url, create_online_meeting, exchange_code, get_signed_in_profile
from yo.core.mail_schedule import aware
from yo.core.secret_box import encrypt_secret
from yo.core.schemas.responses import SuccessResponse
from yo.models.user_meeting_provider import UserMeetingProvider


router = APIRouter(prefix="/meeting-providers/teams", tags=["Meeting Providers"])
logger = logging.getLogger(__name__)


class TeamsMeetingDraftRequest(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    starts_at: datetime
    ends_at: datetime

    @field_validator("starts_at", "ends_at")
    @classmethod
    def normalize_time(cls, value):
        return aware(value)


@router.get("/status")
async def teams_connection_status(session: DatabaseSession, current_user: CurrentUser):
    connection = await session.scalar(select(UserMeetingProvider).where(
        UserMeetingProvider.user_id == current_user.id,
        UserMeetingProvider.provider == "Microsoft Teams",
    ))
    return SuccessResponse(data={"connected": bool(connection and connection.refresh_token), "account": connection.provider_email if connection else None})


@router.post("/connect")
async def connect_teams(session: DatabaseSession, current_user: CurrentUser):
    state = secrets.token_urlsafe(32)
    connection = await session.scalar(select(UserMeetingProvider).where(
        UserMeetingProvider.user_id == current_user.id,
        UserMeetingProvider.provider == "Microsoft Teams",
    ).with_for_update())
    if connection is None:
        connection = UserMeetingProvider(
            user_id=current_user.id,
            provider="Microsoft Teams",
        )
        session.add(connection)
    connection.oauth_state = state
    connection.state_expires_at = datetime.now(timezone.utc) + timedelta(minutes=10)
    await session.flush()
    return SuccessResponse(data={"authorization_url": authorization_url(state)})


@router.post("/meetings")
async def create_teams_meeting_draft(
    payload: TeamsMeetingDraftRequest,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    if payload.ends_at <= payload.starts_at:
        raise HTTPException(400, "Meeting end must be after its start.")
    if payload.starts_at <= datetime.now(timezone.utc):
        raise HTTPException(400, "Choose a future start time before creating a Teams meeting link.")
    from yo.services.meeting_provider import get_teams_access_token

    access_token, _ = await get_teams_access_token(session, current_user.id)
    provider_id, meeting_link = await run_in_threadpool(
        create_online_meeting,
        access_token, payload.title, payload.starts_at, payload.ends_at,
    )
    return SuccessResponse(data={"meeting_provider_id": provider_id, "meeting_link": meeting_link})


@router.delete("/connection")
async def disconnect_teams(session: DatabaseSession, current_user: CurrentUser):
    connection = await session.scalar(select(UserMeetingProvider).where(
        UserMeetingProvider.user_id == current_user.id,
        UserMeetingProvider.provider == "Microsoft Teams",
    ))
    if connection is not None:
        await session.delete(connection)
    return SuccessResponse(data={"connected": False})


@router.get("/callback", response_class=HTMLResponse, include_in_schema=False)
async def teams_oauth_callback(
    session: DatabaseSession,
    code: str | None = Query(default=None),
    state: str | None = Query(default=None),
    error: str | None = Query(default=None),
):
    connected = False
    if state and code and not error:
        connection = await session.scalar(select(UserMeetingProvider).where(
            UserMeetingProvider.oauth_state == state,
            UserMeetingProvider.provider == "Microsoft Teams",
            UserMeetingProvider.state_expires_at > datetime.now(timezone.utc),
        ).with_for_update())
        if connection is not None:
            try:
                tokens = await run_in_threadpool(exchange_code, code)
                profile = await run_in_threadpool(get_signed_in_profile, tokens["access_token"])
                connection.access_token = encrypt_secret(tokens["access_token"])
                if tokens.get("refresh_token"):
                    connection.refresh_token = encrypt_secret(tokens["refresh_token"])
                connection.token_expires_at = datetime.now(timezone.utc) + timedelta(seconds=int(tokens.get("expires_in", 3600)))
                connection.provider_user_id = profile.get("id")
                connection.provider_email = profile.get("mail") or profile.get("userPrincipalName")
                connection.oauth_state = None
                connection.state_expires_at = None
                await session.flush()
                connected = True
            except Exception:
                logger.exception("Microsoft Teams OAuth callback failed")
                connection.oauth_state = None
                connection.state_expires_at = None
                await session.flush()

    message = "Microsoft Teams connected to this Yatzar user." if connected else "Microsoft Teams could not be connected. Close this window and try again."
    safe_message = html.escape(message)
    return HTMLResponse(
        f"<!doctype html><html><head><title>Teams connection</title></head><body><p>{safe_message}</p>"
        "<p>Return to Yatzar; the meeting form will update automatically.</p>"
        "<button type=\"button\" onclick=\"window.close()\">Close this window</button></body></html>",
        status_code=200 if connected else 400,
    )
