from yo.core.config import settings


def ilike_pattern(value: str | None) -> str | None:
    if value is None:
        return None
    term = value.strip()
    if len(term) < settings.SEARCH_MIN_CHARS:
        return None
    escaped = term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"
