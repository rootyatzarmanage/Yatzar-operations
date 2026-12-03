from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from yo.core.exceptions import AppException
from yo.core.security import decode_session_claims, verify_password
from yo.core.config import settings
from yo.core.rate_limit import login_rate_limiter
from yo.models.user import User
from yo.repositories.user import UserRepository
from yo.schemas.requests.auth import LoginRequest


class AuthService:
    def __init__(self, session: AsyncSession):
        self.repository = UserRepository(session)

    async def get_session_user(self, session_token: str | None) -> User:
        claims = decode_session_claims(session_token)
        if not claims:
            raise AppException("Authentication is required.", 401)
        legacy = "iat" not in claims or "ver" not in claims
        if legacy and not settings.ALLOW_LEGACY_SESSIONS:
            raise AppException("Authentication is required.", 401)
        user = await self.repository.get_active_for_auth(user_id=UUID(claims["sub"]))
        if not user:
            raise AppException("Authentication is required.", 401)
        if not legacy:
            changed_at = user.password_changed_at
            if changed_at is not None and int(changed_at.timestamp()) > int(claims["iat"]):
                raise AppException("Authentication is required.", 401)
            if int(claims["ver"]) != user.session_version:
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
