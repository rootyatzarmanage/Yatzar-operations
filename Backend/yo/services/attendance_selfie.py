from functools import lru_cache
from io import BytesIO
from math import isfinite
from pathlib import Path
from threading import Lock
from uuid import UUID

from yo.core.exceptions import AppException
from yo.core.storage import STORAGE_DIR


MIN_SIMILARITY = 0.40
MODEL_DIR = STORAGE_DIR / "face-models"
_inference_lock = Lock()


@lru_cache(maxsize=1)
def _models():
    import cv2

    detector = cv2.FaceDetectorYN.create(
        str(MODEL_DIR / "face_detection_yunet_2023mar.onnx"), "", (320, 320),
    )
    recognizer = cv2.FaceRecognizerSF.create(
        str(MODEL_DIR / "face_recognition_sface_2021dec.onnx"), "",
    )
    return detector, recognizer


def _feature(image_file, label, detector, recognizer):
    import cv2
    import numpy as np
    from PIL import Image, ImageOps

    try:
        with Image.open(image_file) as source:
            if source.width * source.height > 30_000_000:
                raise ValueError("Image is too large")
            source.thumbnail((1280, 1280))
            rgb = np.asarray(ImageOps.exif_transpose(source).convert("RGB"))
    except (OSError, ValueError, Image.DecompressionBombError) as exc:
        raise AppException(f"{label} could not be read. Use a clear JPG or PNG photo.", 422) from exc
    image = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
    detector.setInputSize((image.shape[1], image.shape[0]))
    _, faces = detector.detect(image)
    if faces is None or len(faces) != 1:
        raise AppException(f"{label} must show exactly one clear face.", 422)
    return recognizer.feature(recognizer.alignCrop(image, faces[0]))


def verify_team_photo(photo: str | None, employee_id: UUID, user_id: UUID, selfie: bytes) -> None:
    parts = Path((photo or "").lstrip("/")).parts
    if (
        len(parts) != 5
        or parts[:2] != ("storage", "teams")
        or parts[2] not in {str(employee_id), str(user_id)}
        or parts[3] != "profile-photo"
    ):
        raise AppException("Ask your admin to upload your profile photo in Teams before checking in.", 422)

    directory = (STORAGE_DIR / "teams" / parts[2] / "profile-photo").resolve()
    reference = (directory / parts[4]).resolve()
    if reference.parent != directory or not reference.is_file():
        raise AppException("Your Teams photo is missing. Ask your admin to upload it again.", 422)

    try:
        import cv2
    except ImportError as exc:
        raise AppException("Selfie verification is unavailable. Contact your admin.", 503) from exc

    # Both OpenCV model instances hold mutable state during inference.
    with _inference_lock:
        try:
            detector, recognizer = _models()
            expected = _feature(reference, "Your Teams photo", detector, recognizer)
            captured = _feature(BytesIO(selfie), "Your selfie", detector, recognizer)
            similarity = recognizer.match(expected, captured, cv2.FaceRecognizerSF_FR_COSINE)
        except (cv2.error, ImportError) as exc:
            raise AppException("Selfie verification is unavailable. Contact your admin.", 503) from exc
    if not isfinite(similarity) or similarity < MIN_SIMILARITY:
        raise AppException("Your selfie did not match your Teams photo. Retake it and try again.", 403)
