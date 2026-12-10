import time

from fastapi import APIRouter, Cookie, Depends, Header, Request, Response

from yo.core.config import settings
from yo.core.audit import set_audit_actor
from yo.core.database import DatabaseSession
from yo.core.security import decode_session_claims, encode_session
from yo.models.user import User
from yo.services.auth import AuthService
from yo.services.role import RoleService
from yo.repositories.user import UserRepository
from yo.schemas.requests.auth import LoginRequest
from yo.schemas.responses.auth import AuthUserResponse
from yo.core.schemas.responses import SuccessResponse

router = APIRouter(prefix="/auth", tags=["Authentication"])


async def _user_response(user: User, session: DatabaseSession, token: str | None = None) -> AuthUserResponse:
    profile_name = " ".join(part for part in (user.first_name, user.last_name) if part) or None
    return AuthUserResponse(
        id=user.id,
        username=user.username,
        email=user.email,
        employee_name=user.employee.employee_name if user.employee else profile_name,
        display_name=user.employee.display_name if user.employee else profile_name,
        role=user.role.name if user.role else "",
        photo=user.profile_image or (user.employee.photo if user.employee else None),
        token=token,
        permissions=await RoleService(session).effective_permissions(user),
        workspaces=[
            {"id": workspace.id, "name": workspace.name}
            for workspace in user.workspaces
            if workspace.deleted_at is None and workspace.status == "Enabled"
        ],
    )


async def _get_session_user(session: DatabaseSession, session_token: str | None) -> User:
    return await AuthService(session).get_session_user(session_token)


def _set_session_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        settings.SESSION_COOKIE_NAME,
        value=token,
        max_age=settings.SESSION_MAX_AGE,
        httponly=True,
        path="/",
        samesite=settings.SESSION_COOKIE_SAMESITE,
        secure=settings.SESSION_COOKIE_SECURE or not settings.DEBUG,
    )


async def get_token_from_request(
    authorization: str | None = Header(default=None),
    x_session_token: str | None = Header(default=None, alias="X-Session-Token"),
    yatzar_session: str | None = Cookie(default=None, alias=settings.SESSION_COOKIE_NAME),
) -> str | None:
    if authorization:
        parts = authorization.split()
        if len(parts) == 2 and parts[0].lower() == "bearer":
            return parts[1]
        elif len(parts) == 1:
            return parts[0]
    if x_session_token:
        return x_session_token
    return yatzar_session


async def require_user(
    session: DatabaseSession,
    response: Response,
    request: Request,
    token: str | None = Depends(get_token_from_request),
) -> User:
    user = await _get_session_user(session, token)
    set_audit_actor(user, session)
    claims = decode_session_claims(token)
    issued_at = int(claims.get("iat", 0)) if claims else 0
    if issued_at and int(time.time()) - issued_at > settings.SESSION_MAX_AGE / 2:
        renewed_token = encode_session(str(user.id), user.session_version)
        _set_session_cookie(response, renewed_token)
        response.headers["X-Session-Token"] = renewed_token
    return user


@router.post("/login", response_model=SuccessResponse[AuthUserResponse])
async def login(
    request: LoginRequest, response: Response, session: DatabaseSession, http_request: Request
) -> SuccessResponse[AuthUserResponse]:
    client_ip = http_request.client.host if http_request.client else "unknown"
    if settings.TRUST_PROXY_HEADERS:
        forwarded_for = http_request.headers.get("X-Forwarded-For")
        if forwarded_for:
            client_ip = forwarded_for.split(",", 1)[0].strip() or client_ip
    user = await AuthService(session).authenticate(request, client_ip)
    session_token = encode_session(str(user.id), user.session_version)
    _set_session_cookie(response, session_token)
    return SuccessResponse(message="Signed in successfully", data=await _user_response(user, session, token=session_token))


@router.get("/me", response_model=SuccessResponse[AuthUserResponse])
async def current_user(
    response: Response,
    session: DatabaseSession,
    user: User = Depends(require_user),
    token: str | None = Depends(get_token_from_request),
) -> SuccessResponse[AuthUserResponse]:
    user = await UserRepository(session).get_active(user_id=user.id)
    token = response.headers.get("X-Session-Token", token)
    return SuccessResponse(message="Current user retrieved successfully", data=await _user_response(user, session, token=token))


@router.post("/logout", response_model=SuccessResponse[None])
async def logout(response: Response, session: DatabaseSession, user: User = Depends(require_user)) -> SuccessResponse[None]:
    user.session_version += 1
    await session.flush()
    response.delete_cookie(settings.SESSION_COOKIE_NAME)
    return SuccessResponse(message="Signed out successfully")
