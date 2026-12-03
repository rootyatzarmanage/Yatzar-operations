from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from yo.core.exceptions import AppException
from yo.core.security import decode_session, verify_password
from yo.core.rate_limit import login_rate_limiter
from yo.models.user import User
from yo.repositories.user import UserRepository
from yo.schemas.requests.auth import LoginRequest


class AuthService:
    def __init__(self, session: AsyncSession):
        self.repository = UserRepository(session)

    async def get_session_user(self, session_token: str | None) -> User:
        user_id = decode_session(session_token)
        if not user_id:
            raise AppException("Authentication is required.", 401)
        user = await self.repository.get_active(user_id=UUID(user_id))
        if not user:
            raise AppException("Authentication is required.", 401)
        return user

    async def authenticate(self, request: LoginRequest, client_ip: str = "unknown") -> User:
        await login_rate_limiter.check(request.identifier, client_ip)
        user = await self.repository.get_active(identifier=request.identifier)
        dummy_hash = "pbkdf2_sha256$600000$AAECAwQFBgcICQoLDA0ODw==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="
        password_matches = await run_in_threadpool(
            verify_password, request.password, user.password_hash if user else dummy_hash
        )
        if not user or not password_matches:
            await login_rate_limiter.failed(request.identifier, client_ip)
            raise AppException("Invalid username/email or password.", 401)
        await login_rate_limiter.succeeded(request.identifier)
        return user
