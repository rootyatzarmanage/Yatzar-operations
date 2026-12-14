import asyncio
import time
from collections import defaultdict, deque

from yo.core.config import settings
from yo.core.exceptions import AppException


class LoginRateLimiter:
    def __init__(self):
        self._identifier_failures: dict[str, deque[float]] = defaultdict(deque)
        self._ip_failures: dict[str, deque[float]] = defaultdict(deque)
        self._lock = asyncio.Lock()

    def _prune(self, attempts: deque[float], now: float) -> None:
        cutoff = now - settings.LOGIN_WINDOW_SECONDS
        while attempts and attempts[0] <= cutoff:
            attempts.popleft()

    async def check(self, identifier: str, client_ip: str) -> None:
        async with self._lock:
            now = time.monotonic()
            identifier_key = identifier.strip().lower()
            attempts = (
                (self._identifier_failures.get(identifier_key, deque()), settings.LOGIN_MAX_FAILS_PER_IDENTIFIER),
                (self._ip_failures.get(client_ip, deque()), settings.LOGIN_MAX_FAILS_PER_IP),
            )
            retry_after = 0
            for failures, limit in attempts:
                self._prune(failures, now)
                if len(failures) >= limit:
                    retry_after = max(retry_after, int(failures[0] + settings.LOGIN_WINDOW_SECONDS - now + 0.999))
            if retry_after:
                raise AppException(
                    "Too many failed login attempts. Please try again later.",
                    429,
                    headers={"Retry-After": str(retry_after)},
                )

    async def failed(self, identifier: str, client_ip: str) -> None:
        async with self._lock:
            now = time.monotonic()
            identifier_key = identifier.strip().lower()
            for failures in (self._identifier_failures[identifier_key], self._ip_failures[client_ip]):
                self._prune(failures, now)
                failures.append(now)

    async def succeeded(self, identifier: str) -> None:
        async with self._lock:
            self._identifier_failures.pop(identifier.strip().lower(), None)


login_rate_limiter = LoginRateLimiter()
