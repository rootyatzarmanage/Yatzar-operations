from typing import AsyncGenerator

from fastapi import Request, Response
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from yo.core.database.engine import engine


AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


async def get_database_session(
    request: Request, response: Response,
) -> AsyncGenerator[AsyncSession, None]:
    from yo.core.audit import (
        add_fallback_audit,
        begin_audit_request,
        bind_audit_session,
        end_audit_request,
        persist_pending_audit,
    )

    audit_tokens = begin_audit_request(request)
    async with AsyncSessionLocal() as database_session:
        bind_audit_session(database_session)
        try:
            yield database_session
            await database_session.flush()
            # FastAPI may leave the injected response status unset for routes
            # that don't explicitly set one. Such responses default to 200.
            status_code = response.status_code if response.status_code is not None else 200
            request_succeeded = status_code < 400
            if request_succeeded:
                add_fallback_audit(database_session.sync_session)
            persist_pending_audit(database_session, request_succeeded)
            await database_session.commit()
        except Exception:
            await database_session.rollback()
            raise
        finally:
            await database_session.close()
            end_audit_request(audit_tokens)
