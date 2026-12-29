from calendar import monthrange
from datetime import date, timedelta
from uuid import UUID

from fastapi import UploadFile
from sqlalchemy import case, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import undefer
from sqlalchemy.sql import Select

from yo.core.exceptions import AppException, NotFoundException
from yo.core.leave_types import LEAVE_LABELS, LeaveType
from yo.core.storage import MAX_FILE_SIZE
from yo.models.attendance import AttendanceLeaveAttachment, AttendanceRequest
from yo.schemas.responses.attendance import (
    AttendanceLeaveAttachmentResponse,
    AttendanceLeaveDocumentResponse,
    AttendanceLeaveDocumentsResponse,
)
from yo.services.attendance import AttendanceService
from yo.services.sick_leave import SickLeaveOutcome, sick_document_due_date, sick_leave_outcomes
from yo.services.unpaid_leave import unpaid_leave_outcomes


DOCUMENT_LEAVE_TYPES = {"duty", "sick"}
MAX_ATTACHMENTS = 10
FILE_SIGNATURES = {
    "application/pdf": (b"%PDF-",),
    "image/jpeg": (b"\xff\xd8\xff",),
    "image/png": (b"\x89PNG\r\n\x1a\n",),
    "image/gif": (b"GIF87a", b"GIF89a"),
    "image/webp": (b"RIFF",),
}
LEAVE_TYPE = case(
    (AttendanceRequest.request_type == "duty", "duty"),
    else_=AttendanceRequest.leave_key,
)


class AttendanceDocumentsService:
    def __init__(self, session: AsyncSession):
        self.session = session

    @staticmethod
    def _document_requests(employee_id: UUID) -> Select[tuple[AttendanceRequest, LeaveType]]:
        return select(AttendanceRequest, LEAVE_TYPE.label("leave_type")).where(
            AttendanceRequest.employee_id == employee_id,
            AttendanceRequest.deleted_at.is_(None),
            or_(
                (LEAVE_TYPE == "sick") & AttendanceRequest.status.in_(("pending", "approved")),
                (AttendanceRequest.status == "approved")
                & (AttendanceRequest.request_date <= AttendanceService.now_local().date()),
            ),
            AttendanceRequest.request_type.in_(("duty", "leave")),
            LEAVE_TYPE.in_(tuple(LEAVE_LABELS)),
        )

    async def list_documents(
        self, employee_id: UUID, leave_type: LeaveType | None, month: str | None, page: int, per_page: int,
    ) -> AttendanceLeaveDocumentsResponse:
        query = self._document_requests(employee_id)
        if leave_type:
            query = query.where(LEAVE_TYPE == leave_type)
        if month:
            year, month_number = map(int, month.split("-"))
            query = query.where(
                AttendanceRequest.request_date.between(
                    date(year, month_number, 1),
                    date(year, month_number, monthrange(year, month_number)[1]),
                )
            )
        total = await self.session.scalar(
            select(func.count()).select_from(query.with_only_columns(AttendanceRequest.id).subquery())
        )
        rows = (
            await self.session.execute(
                query.order_by(AttendanceRequest.request_date.desc(), AttendanceRequest.id.desc())
                .offset((page - 1) * per_page)
                .limit(per_page)
            )
        ).all()
        attachments = await self._attachments([row.id for row, _ in rows])
        closed_years = {
            row.request_date.year for row, _ in rows
            if row.sick_document_required and row.status == "approved"
            and sick_document_due_date(row.request_date) < AttendanceService.now_local().date()
        }
        attendance = AttendanceService(self.session)
        outcomes = {
            outcome.request.id: outcome
            for year in closed_years
            for outcome in await sick_leave_outcomes(attendance, employee_id, year)
        }
        unpaid_by_request = {
            outcome.request.id: len(outcome.slots) / 2
            for year in {row.request_date.year for row, key in rows if key in {"casual", "lwp"}}
            for outcome in await unpaid_leave_outcomes(attendance, employee_id, year)
        }
        return AttendanceLeaveDocumentsResponse(
            items=[
                self._serialize(row, key, attachments.get(row.id, []), outcomes.get(row.id), unpaid_by_request.get(row.id, 0))
                for row, key in rows
            ],
            total=total or 0,
        )

    async def _attachments(self, request_ids: list[UUID]) -> dict[UUID, list[AttendanceLeaveAttachment]]:
        groups: dict[UUID, list[AttendanceLeaveAttachment]] = {}
        if request_ids:
            rows = await self.session.scalars(
                select(AttendanceLeaveAttachment)
                .where(AttendanceLeaveAttachment.request_id.in_(request_ids))
                .order_by(AttendanceLeaveAttachment.created_at, AttendanceLeaveAttachment.id)
            )
            for row in rows:
                groups.setdefault(row.request_id, []).append(row)
        return groups

    async def _get_request(
        self, employee_id: UUID, request_id: UUID, *, lock: bool = False,
    ) -> tuple[AttendanceRequest, LeaveType]:
        query = self._document_requests(employee_id).where(AttendanceRequest.id == request_id)
        if lock:
            query = query.with_for_update()
        row = (await self.session.execute(query)).one_or_none()
        if row is None:
            raise NotFoundException("Leave request", str(request_id))
        return row._tuple()

    @staticmethod
    def _serialize(
        request: AttendanceRequest,
        leave_type: LeaveType,
        attachments: list[AttendanceLeaveAttachment],
        outcome: SickLeaveOutcome | None = None,
        unpaid_days: float = 0,
    ) -> AttendanceLeaveDocumentResponse:
        due = sick_document_due_date(request.request_date) if request.sick_document_required else None
        cutoff = AttendanceService.local_date_minutes_to_utc(due + timedelta(days=1), 0) if due else None
        return AttendanceLeaveDocumentResponse(
            id=request.id,
            request_date=request.request_date,
            leave_type=leave_type,
            slot_display=AttendanceService._slot_display(request.slot),
            can_upload=leave_type in DOCUMENT_LEAVE_TYPES,
            request_status=request.status,
            document_due_date=due,
            proof_received_by_deadline=cutoff is not None and any(file.created_at < cutoff for file in attachments),
            casual_days_charged=len(outcome.casual_slots) / 2 if outcome else 0,
            loss_of_pay_days=unpaid_days + (len(outcome.loss_slots) / 2 if outcome else 0),
            note=request.document_note,
            attachments=[
                AttendanceLeaveAttachmentResponse(id=row.id, name=row.name, content_type=row.content_type)
                for row in attachments
            ],
        )

    async def save_documents(
        self,
        employee_id: UUID,
        request_id: UUID,
        note: str,
        files: list[UploadFile],
    ) -> AttendanceLeaveDocumentResponse:
        request, leave_type = await self._get_request(employee_id, request_id, lock=True)
        if leave_type not in DOCUMENT_LEAVE_TYPES:
            raise AppException("Documents and notes are only available for On Duty and Sick Leave.", 400)
        attachments = (await self._attachments([request_id])).get(request_id, [])
        if len(attachments) + len(files) > MAX_ATTACHMENTS:
            raise AppException(f"Each leave entry can have up to {MAX_ATTACHMENTS} documents.", 400)

        additions = []
        for file in files:
            content_type = file.content_type or ""
            signatures = FILE_SIGNATURES.get(content_type)
            if signatures is None:
                raise AppException("Upload a PDF, JPG, PNG, GIF, or WEBP file.", 400)
            content = await file.read(MAX_FILE_SIZE + 1)
            if len(content) > MAX_FILE_SIZE:
                raise AppException("Each document must be 5 MB or smaller.", 413)
            if not content.startswith(signatures) or (content_type == "image/webp" and content[8:12] != b"WEBP"):
                raise AppException("The document contents do not match its file type.", 400)
            name = (file.filename or "").replace("\\", "/").rsplit("/", 1)[-1].strip()
            additions.append(
                AttendanceLeaveAttachment(
                    request_id=request_id,
                    name=name[:255] or "Document",
                    content_type=content_type,
                    content=content,
                    created_at=AttendanceService.now_local(),
                )
            )

        request.document_note = note.strip() or None
        self.session.add_all(additions)
        await self.session.flush()
        outcome = None
        if request.sick_document_required and request.status == "approved" and (
            sick_document_due_date(request.request_date) < AttendanceService.now_local().date()
        ):
            outcomes = await sick_leave_outcomes(AttendanceService(self.session), employee_id, request.request_date.year)
            outcome = next((item for item in outcomes if item.request.id == request_id), None)
        return self._serialize(request, leave_type, attachments + additions, outcome)

    async def get_attachment(
        self, employee_id: UUID, request_id: UUID, attachment_id: UUID,
    ) -> AttendanceLeaveAttachment:
        await self._get_request(employee_id, request_id)
        attachment = await self.session.scalar(
            select(AttendanceLeaveAttachment)
            .options(undefer(AttendanceLeaveAttachment.content))
            .where(
                AttendanceLeaveAttachment.id == attachment_id,
                AttendanceLeaveAttachment.request_id == request_id,
            )
        )
        if attachment is None:
            raise NotFoundException("Leave document", str(attachment_id))
        return attachment
