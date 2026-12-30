import asyncio
import logging

from yo.core.database.session import AsyncSessionLocal
from yo.services.attendance import AttendanceService
from yo.services.attendance_mail import send_attendance_mail

logger = logging.getLogger(__name__)


async def run_attendance_worker(stop: asyncio.Event) -> None:
    while not stop.is_set():
        try:
            async with AsyncSessionLocal.begin() as session:
                request_ids = await AttendanceService(session).close_expired_punches()
            for request_id in request_ids:
                if stop.is_set():
                    break
                await send_attendance_mail(request_id, "submitted")
        except Exception:
            logger.exception("Automatic attendance check-out failed")
        try:
            await asyncio.wait_for(stop.wait(), timeout=15)
        except TimeoutError:
            pass
