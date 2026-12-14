import asyncio
import time
from collections import OrderedDict
from typing import Generic, TypeVar


K = TypeVar("K")
V = TypeVar("V")


class AsyncTTLCache(Generic[K, V]):
    """Small async-safe TTL cache suitable for replacing with a shared backend."""

    def __init__(self, ttl_seconds: float = 60, max_size: int = 1024):
        self.ttl_seconds = ttl_seconds
        self.max_size = max_size
        self._values: OrderedDict[K, tuple[float, V]] = OrderedDict()
        self._lock = asyncio.Lock()

    async def get(self, key: K) -> V | None:
        async with self._lock:
            entry = self._values.get(key)
            if entry is None:
                return None
            expires_at, value = entry
            if expires_at <= time.monotonic():
                self._values.pop(key, None)
                return None
            self._values.move_to_end(key)
            return value

    async def set(self, key: K, value: V, ttl_seconds: float | None = None) -> None:
        async with self._lock:
            ttl = self.ttl_seconds if ttl_seconds is None else ttl_seconds
            self._values[key] = (time.monotonic() + ttl, value)
            self._values.move_to_end(key)
            while len(self._values) > self.max_size:
                self._values.popitem(last=False)

    async def delete(self, key: K) -> None:
        async with self._lock:
            self._values.pop(key, None)

    async def clear(self) -> None:
        async with self._lock:
            self._values.clear()
