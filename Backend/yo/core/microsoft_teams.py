"""Delegated Microsoft Graph OAuth and Teams meeting operations."""

import json
import re
from datetime import datetime, timezone
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from yo.core.config.settings import settings
from yo.core.exceptions import AppException


GRAPH_SCOPES = "openid profile offline_access User.Read OnlineMeetings.ReadWrite"


def _ensure_client_configured() -> None:
    if not settings.TEAMS_TENANT_ID or not settings.TEAMS_CLIENT_ID or not settings.TEAMS_CLIENT_SECRET:
        raise AppException("Microsoft Teams sign-in needs the app registration tenant ID, client ID, and client secret.", 503)


def authorization_url(state: str) -> str:
    _ensure_client_configured()
    query = urlencode({
        "client_id": settings.TEAMS_CLIENT_ID,
        "response_type": "code",
        "redirect_uri": settings.TEAMS_REDIRECT_URI,
        "response_mode": "query",
        "scope": GRAPH_SCOPES,
        "state": state,
        "prompt": "select_account",
    })
    return f"https://login.microsoftonline.com/{settings.TEAMS_TENANT_ID}/oauth2/v2.0/authorize?{query}"


def _request(url: str, data: bytes | None, headers: dict[str, str], method: str = "POST") -> dict:
    request = Request(url, data=data, headers=headers, method=method)
    try:
        with urlopen(request, timeout=25) as response:
            body = response.read().decode("utf-8")
            return json.loads(body) if body else {}
    except (HTTPError, URLError, TimeoutError) as exc:
        message = "Microsoft Teams could not complete the request."
        status_code = 502
        if isinstance(exc, HTTPError):
            if 400 <= exc.code < 500:
                status_code = 400
            try:
                payload = json.loads(exc.read().decode("utf-8"))
                graph_error = payload.get("error", {})
                detail = graph_error.get("message") or payload.get("error_description")
                code = graph_error.get("code")
                nested_code = None
                if detail:
                    nested = re.match(r"^\s*(\d{4,}):\s*(.*)$", detail)
                    if nested:
                        nested_code, detail = nested.groups()
                if detail:
                    display_code = nested_code or code
                    message = f"Microsoft Graph {display_code}: {detail}" if display_code else detail
                    normalized = f"{code or ''} {nested_code or ''} {detail}".lower()
                    if "forbidden" in normalized or "insufficient privileges" in normalized or "authorization_requestdenied" in normalized:
                        message += " Check delegated OnlineMeetings.ReadWrite consent, then disconnect and reconnect the Teams account."
                    if "mailbox" in normalized or "license" in normalized or "not enabled for teams" in normalized:
                        message += " Connect a work or school account that is enabled for Microsoft Teams meetings."
                    if nested_code == "9002" or str(code) == "9002":
                        message += " Microsoft returned a generic meeting-creation failure. Confirm the connected account is a licensed work or school Teams member with online meetings enabled; the connected identity shown in Yatzar is an external guest. Then disconnect and reconnect that licensed account."
            except (ValueError, AttributeError):
                pass
        raise AppException(message, status_code) from exc


def _token_request(form: dict[str, str]) -> dict:
    _ensure_client_configured()
    values = {
        **form,
        "client_id": settings.TEAMS_CLIENT_ID,
        "client_secret": settings.TEAMS_CLIENT_SECRET,
        "redirect_uri": settings.TEAMS_REDIRECT_URI,
    }
    return _request(
        f"https://login.microsoftonline.com/{settings.TEAMS_TENANT_ID}/oauth2/v2.0/token",
        urlencode(values).encode("utf-8"),
        {"Content-Type": "application/x-www-form-urlencoded"},
    )


def exchange_code(code: str) -> dict:
    return _token_request({
        "code": code,
        "scope": GRAPH_SCOPES,
        "grant_type": "authorization_code",
    })


def refresh_access_token(refresh_token: str) -> dict:
    return _token_request({
        "refresh_token": refresh_token,
        "scope": GRAPH_SCOPES,
        "grant_type": "refresh_token",
    })


def _graph_request(access_token: str, path: str, body: dict | None = None, method: str = "GET") -> dict:
    return _request(
        f"https://graph.microsoft.com/v1.0{path}",
        json.dumps(body).encode("utf-8") if body is not None else None,
        {"Authorization": f"Bearer {access_token}", "Content-Type": "application/json"},
        method,
    )


def get_signed_in_profile(access_token: str) -> dict:
    return _graph_request(access_token, "/me?$select=id,displayName,mail,userPrincipalName")


def get_online_meeting(access_token: str, meeting_id: str) -> dict:
    from urllib.parse import quote

    return _graph_request(access_token, f"/me/onlineMeetings/{quote(meeting_id, safe='')}")


def create_online_meeting(access_token: str, title: str, starts_at: datetime, ends_at: datetime) -> tuple[str, str]:
    def iso(value: datetime) -> str:
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")

    response = _graph_request(access_token, "/me/onlineMeetings", {
        "subject": title,
        "startDateTime": iso(starts_at),
        "endDateTime": iso(ends_at),
    }, "POST")
    return response["id"], response["joinWebUrl"]


def update_online_meeting(access_token: str, meeting_id: str, title: str, starts_at: datetime, ends_at: datetime) -> None:
    def iso(value: datetime) -> str:
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")

    _graph_request(access_token, f"/me/onlineMeetings/{meeting_id}", {
        "subject": title,
        "startDateTime": iso(starts_at),
        "endDateTime": iso(ends_at),
    }, "PATCH")
