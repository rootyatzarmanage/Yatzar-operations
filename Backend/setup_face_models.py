"""Install or check the OpenCV models required for attendance check-in."""

import argparse
import hashlib
import shutil
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.request import urlopen

from yo.services.attendance_selfie import DETECTOR_MODEL, MODEL_DIR, RECOGNIZER_MODEL, _models


MODEL_SOURCE = "https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models"
MODELS = (
    (DETECTOR_MODEL, "face_detection_yunet", "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4"),
    (RECOGNIZER_MODEL, "face_recognition_sface", "0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79"),
)


def matches_checksum(path: Path, expected: str) -> bool:
    if not path.is_file():
        return False
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest() == expected


def install_model(path: Path, source: str, checksum: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    staged = None
    try:
        with NamedTemporaryFile(dir=path.parent, delete=False) as file:
            staged = Path(file.name)
            with urlopen(source, timeout=60) as response:
                shutil.copyfileobj(response, file)
        if not matches_checksum(staged, checksum):
            raise ValueError(f"Downloaded model failed checksum verification: {path.name}")
        staged.replace(path)
    finally:
        if staged is not None:
            staged.unlink(missing_ok=True)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Verify existing files without downloading")
    args = parser.parse_args()
    try:
        for filename, folder, checksum in MODELS:
            path = MODEL_DIR / filename
            if matches_checksum(path, checksum):
                continue
            if args.check:
                raise ValueError(f"Model is missing or invalid: {path}")
            print(f"Downloading {filename}...", flush=True)
            install_model(path, f"{MODEL_SOURCE}/{folder}/{filename}", checksum)
        _models()
    except Exception as exc:
        parser.exit(1, f"Attendance face model setup failed: {exc}\n")
    print(f"YuNet and SFace loaded successfully from {MODEL_DIR}")


if __name__ == "__main__":
    main()
