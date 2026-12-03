from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession


async def notify_mail_worker(session: AsyncSession) -> None:
    await session.execute(text("SELECT pg_notify('mail_worker_wake', '1')"))
