import base64
import hashlib
import logging

from cryptography.fernet import Fernet, InvalidToken

from yo.core.config import settings

logger = logging.getLogger(__name__)


def _fernet() -> Fernet:
    key_source = settings.SECRET_BOX_KEY or settings.SESSION_SECRET
    key = hashlib.sha256(f"workspace-mail:{key_source}".encode()).digest()
    return Fernet(base64.urlsafe_b64encode(key))


def warn_secret_fallbacks() -> None:
    if not settings.SECRET_BOX_KEY:
        logger.warning("SECRET_BOX_KEY is unset; falling back to SESSION_SECRET")


def encrypt_secret(value: str) -> str:
    return _fernet().encrypt(value.encode()).decode()


def decrypt_secret(value: str | None) -> str:
    if not value:
        return ""
    try:
        return _fernet().decrypt(value.encode()).decode()
    except InvalidToken:
        return ""
