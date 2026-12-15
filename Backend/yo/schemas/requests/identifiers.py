from typing import Any


_STATUTORY_IDENTIFIER_LENGTHS = {
    "aadhar_number": 12,
    "pan_number": 10,
    "uan_number": 12,
    "ifsc_code": 11,
}
_DIGIT_ONLY_IDENTIFIERS = {"aadhar_number", "uan_number"}
_STATUTORY_IDENTIFIER_LABELS = {
    "aadhar_number": "Aadhaar number",
    "pan_number": "PAN number",
    "uan_number": "UAN number",
    "ifsc_code": "IFSC code",
}


def normalize_statutory_identifier(field_name: str, value: Any) -> Any:
    if value is None or not isinstance(value, str):
        return value

    normalized = value.strip()
    if not normalized:
        return None

    label = _STATUTORY_IDENTIFIER_LABELS[field_name]
    required_length = _STATUTORY_IDENTIFIER_LENGTHS[field_name]
    if field_name in _DIGIT_ONLY_IDENTIFIERS:
        is_valid_characters = normalized.isascii() and normalized.isdigit()
        unit = "digits"
    else:
        normalized = normalized.upper()
        is_valid_characters = normalized.isascii() and normalized.isalnum()
        unit = "letters or numbers"

    if not is_valid_characters or len(normalized) != required_length:
        raise ValueError(f"{label} must contain exactly {required_length} {unit}.")

    return normalized
