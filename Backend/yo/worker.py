import asyncio
import logging
import signal

from yo.core.database import engine
from yo.core.logging_config import configure_logging
from yo.services.mail_worker import run_mail_worker


async def main() -> None:
    configure_logging()
    logger = logging.getLogger(__name__)
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for signum in (signal.SIGINT, signal.SIGTERM):
        loop.add_signal_handler(signum, stop.set)
    logger.info("Mail worker started")
    try:
        await run_mail_worker(stop)
    finally:
        await engine.dispose()
        logger.info("Mail worker stopped")


if __name__ == "__main__":
    asyncio.run(main())
