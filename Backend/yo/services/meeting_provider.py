from datetime import datetime, timedelta, timezone
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from yo.core.exceptions import AppException
from yo.core.microsoft_teams import refresh_access_token
from yo.core.secret_box import decrypt_secret, encrypt_secret
from yo.models.user_meeting_provider import UserMeetingProvider


async def get_teams_access_token(session: AsyncSession, user_id: UUID) -> tuple[str, UserMeetingProvider]:
    connection = await session.scalar(select(UserMeetingProvider).where(
        UserMeetingProvider.user_id == user_id,
        UserMeetingProvider.provider == "Microsoft Teams",
    ))
    if connection is None or not connection.refresh_token:
        raise AppException("Connect your Microsoft Teams account before creating an online meeting.", 409)

    now = datetime.now(timezone.utc)
    if connection.access_token and connection.token_expires_at and connection.token_expires_at > now + timedelta(minutes=2):
        return decrypt_secret(connection.access_token), connection

    refresh_token = decrypt_secret(connection.refresh_token)
    if not refresh_token:
        raise AppException("Your Microsoft Teams connection has expired. Connect it again.", 409)
    tokens = await run_in_threadpool(refresh_access_token, refresh_token)
    connection.access_token = encrypt_secret(tokens["access_token"])
    connection.refresh_token = encrypt_secret(tokens.get("refresh_token") or refresh_token)
    connection.token_expires_at = now + timedelta(seconds=int(tokens.get("expires_in", 3600)))
    await session.flush()
    return tokens["access_token"], connection
