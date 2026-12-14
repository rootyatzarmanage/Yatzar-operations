import re
from pathlib import Path
from uuid import UUID, uuid4

from fastapi import UploadFile
from starlette.concurrency import run_in_threadpool

from yo.core.config import settings
from yo.core.exceptions import AppException
from yo.core.storage import STORAGE_DIR, read_image


EMAIL_IMAGE_EXTENSIONS = {".jpg", ".png", ".gif", ".webp"}


class EmailImageService:
    def __init__(self, workspace_id: UUID):
        self.workspace_id = workspace_id
        self.directory = STORAGE_DIR / "workspaces" / str(workspace_id)

    def _url(self, filename: str) -> str:
        api_root = settings.PUBLIC_API_URL.rstrip("/").removesuffix("/api/v1")
        return f"{api_root}/storage/workspaces/{self.workspace_id}/{filename}"

    async def list_images(self) -> list[dict[str, str]]:
        if not self.directory.is_dir():
            return []
        files = await run_in_threadpool(
            lambda: sorted(
                (path for path in self.directory.iterdir()
                 if path.is_file() and path.suffix.lower() in EMAIL_IMAGE_EXTENSIONS
                 and re.fullmatch(r"image-[0-9a-fA-F-]{36}\.(jpg|png|gif|webp)", path.name)),
                key=lambda path: path.stat().st_mtime,
                reverse=True,
            )
        )
        return [{"filename": path.name, "url": self._url(path.name)} for path in files]

    async def upload(self, file: UploadFile) -> dict[str, str]:
        content, extension = await read_image(file)
        filename = f"image-{uuid4()}{extension}"
        destination = self.directory / filename
        await run_in_threadpool(self.directory.mkdir, parents=True, exist_ok=True)
        await run_in_threadpool(destination.write_bytes, content)
        return {"filename": filename, "url": self._url(filename)}

    async def delete(self, filename: str) -> None:
        match = re.fullmatch(r"image-([0-9a-fA-F-]{36})(\.jpg|\.png|\.gif|\.webp)", filename)
        if not match:
            raise AppException("Invalid image filename.", 400)
        try:
            UUID(match.group(1))
        except ValueError as error:
            raise AppException("Invalid image filename.", 400) from error
        destination = (self.directory / filename).resolve()
        if not destination.is_relative_to(self.directory.resolve()) or not await run_in_threadpool(destination.is_file):
            raise AppException("Image not found.", 404)
        await run_in_threadpool(destination.unlink)
