from datetime import date
from urllib.parse import quote
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, File, Form, HTTPException, Query, Request, UploadFile, status
from fastapi.responses import Response
from pydantic import ValidationError
from starlette.datastructures import UploadFile as FormUploadFile

from yo.core.auth.dependencies import CurrentUser
from yo.core.email import smtp_configured
from yo.core.secret_box import encrypt_secret
from yo.core.database import DatabaseSession
from yo.core.schemas.responses import SuccessResponse
from yo.core.storage import read_image
from yo.models.attendance import AttendanceLeaveAttachment
from yo.schemas.requests.attendance import (
    AdminAttendanceRequest,
    ApprovalDecisionRequest,
    AttendanceHolidayRequest,
    AttendanceHolidayPolicyRequest,
    AttendanceLocationRequest,
    AttendanceVerifyRequest,
    BulkApprovalDecisionRequest,
    EmployeeAttendanceRequestCreate,
    EmployeeCheckInRequest,
    EmployeeCheckInVerifyRequest,
    EmployeeCheckOutRequest,
    EmployeeDefaultLocationRequest,
    MonthlyLeavePolicyRequest,
    OfficeShiftPolicyUpdateRequest,
    YearlyLeavePolicyRequest,
    parse_hhmm,
)
from yo.schemas.responses.attendance import (
    AttendanceApprovalListResponse,
    AttendanceEmployeeOptionResponse,
    AttendanceHolidayResponse,
    AttendanceHolidayCalendarResponse,
    AttendanceLeaveDocumentResponse,
    AttendanceLeaveDocumentsResponse,
    AttendanceLocationResponse,
    AttendanceMonthlySummaryResponse,
    AttendanceRequestItemResponse,
    AttendanceVerifyResponse,
    AttendanceWeeklySummaryResponse,
    ClientIpResponse,
    EmployeeLeavePolicyResponse,
    EmployeeAttendanceLocationResponse,
    EmployeeAttendanceSettingsResponse,
    GeocodeResultResponse,
    MonthlyLeavePolicyResponse,
    OfficeShiftPolicyResponse,
    ShiftAndLocationsResponse,
    YearlyLeavePolicyResponse,
)
from yo.repositories.employee import EmployeeRepository
from yo.services.attendance import AttendanceService, resolve_client_ip
from yo.core.leave_types import LeaveType, eligible_leave_types, one_year_eligibility_date
from yo.services.attendance_documents import AttendanceDocumentsService, MAX_ATTACHMENTS
from yo.services.sick_leave import medical_available_days, sick_document_due_date
from yo.schemas.requests.attendance_mail import AttendanceSmtpSettings, AttendanceSmtpUpdate
from yo.services.attendance_mail import get_attendance_mail_row, send_attendance_mail
from yo.services.role import RoleService

router = APIRouter(prefix="/attendance", tags=["Attendance"])


def require_super_admin(current_user: CurrentUser) -> None:
    if not current_user.role or current_user.role.name != "Super Admin":
        raise HTTPException(status_code=403, detail="Super Admin role required")


async def require_attendance_reviewer(session: DatabaseSession, user: CurrentUser) -> None:
    service = RoleService(session)
    await service.check_permission(user, "attendance", "view")
    await service.check_permission(user, "attendance", "update")


def smtp_response(row):
    config = row.attendance_smtp if row else None
    return {
        "settings": AttendanceSmtpSettings.model_validate(
            {key: value for key, value in config.items() if key != "password"},
        ) if config else None,
        "has_password": bool(config and config.get("password")),
        "server_default_available": smtp_configured(),
    }


@router.get("/smtp")
async def get_attendance_smtp(session: DatabaseSession, current_user: CurrentUser):
    require_super_admin(current_user)
    return SuccessResponse(data=smtp_response(await get_attendance_mail_row(session)))


@router.put("/smtp")
async def save_attendance_smtp(
    payload: AttendanceSmtpUpdate, session: DatabaseSession, current_user: CurrentUser,
):
    require_super_admin(current_user)
    row = await get_attendance_mail_row(session, lock=True)
    if row is None:
        raise HTTPException(503, "Email notification settings have not been initialized.")
    config = payload.model_dump(exclude={"password"}, mode="json")
    previous = row.attendance_smtp or {}
    password = payload.password.get_secret_value() if payload.password else ""
    same_account = all(previous.get(key) == config[key] for key in ("host", "username"))
    saved_password = previous.get("password") if same_account else None
    if password:
        saved_password = encrypt_secret(password)
    if config["status"] == "Enabled" and config["username"] and not saved_password:
        raise HTTPException(422, "Enter the SMTP password for this account.")
    row.attendance_smtp = {**config, "password": saved_password if config["username"] else None}
    row.updated_by = current_user.id
    await session.flush()
    return SuccessResponse(data=smtp_response(row))


@router.get("/shift-locations", response_model=SuccessResponse[ShiftAndLocationsResponse])
async def get_shift_and_locations(session: DatabaseSession, current_user: CurrentUser):
    require_super_admin(current_user)
    data = await AttendanceService(session).get_shift_and_locations(actor_id=current_user.id)
    return SuccessResponse(data=data)


def serialize_employee_attendance_settings(
    settings: ShiftAndLocationsResponse,
    employee_work_location: str | None,
    default_location_id: UUID | None = None,
) -> EmployeeAttendanceSettingsResponse:
    shift_by_loc = {office.location_id: office for office in settings.offices}
    return EmployeeAttendanceSettingsResponse(
        employee_work_location=employee_work_location,
        default_location_id=default_location_id,
        offices=[
            office.model_copy(update={"is_default": office.location_id == default_location_id})
            for office in settings.offices
        ],
        locations=[
            EmployeeAttendanceLocationResponse(
                id=location.id,
                name=location.name,
                location_type=location.location_type,
                address=location.address,
                radius_meters=location.radius_meters,
                latitude=location.latitude,
                longitude=location.longitude,
                allowed_ip_count=len(location.allowed_ips),
                verification_mode=location.verification_mode,
                is_default=location.id == default_location_id,
                shift_start_display=(
                    shift_by_loc[location.id].start_display
                    if location.id in shift_by_loc
                    else None
                ),
                shift_end_display=(
                    shift_by_loc[location.id].end_display
                    if location.id in shift_by_loc
                    else None
                ),
                late_grace_minutes=(
                    shift_by_loc[location.id].late_grace_minutes
                    if location.id in shift_by_loc
                    else None
                ),
            )
            for location in settings.locations
        ],
    )


@router.get(
    "/employee/shift-locations",
    response_model=SuccessResponse[EmployeeAttendanceSettingsResponse],
)
async def get_employee_shift_and_locations(
    session: DatabaseSession,
    current_user: CurrentUser,
):
    employee = await _require_active_employee(session, current_user)

    settings = await AttendanceService(session).get_shift_and_locations()
    data = serialize_employee_attendance_settings(
        settings,
        employee.work_location,
        default_location_id=employee.default_attendance_location_id,
    )
    return SuccessResponse(data=data)


@router.put(
    "/employee/default-location",
    response_model=SuccessResponse[EmployeeAttendanceSettingsResponse],
)
async def update_employee_default_location(
    payload: EmployeeDefaultLocationRequest,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    employee = await _require_active_employee(session, current_user)
    service = AttendanceService(session)
    await service.set_employee_default_location(
        employee,
        payload.location_id,
        actor_id=current_user.id,
    )
    settings = await service.get_shift_and_locations()
    data = serialize_employee_attendance_settings(
        settings,
        employee.work_location,
        default_location_id=employee.default_attendance_location_id,
    )
    return SuccessResponse(message="Default location updated", data=data)


@router.get(
    "/employee/leave-policy",
    response_model=SuccessResponse[EmployeeLeavePolicyResponse],
)
async def get_employee_leave_policy(
    session: DatabaseSession,
    current_user: CurrentUser,
    year: int = Query(..., ge=2000, le=2100),
    month: int = Query(..., ge=1, le=12),
):
    employee = await _require_active_employee(session, current_user)

    service = AttendanceService(session)
    eligible = eligible_leave_types(employee.gender, employee.date_of_joining, service.now_local().date())
    medical_balance = 0.0
    if "sick" in eligible:
        medical_balance = await medical_available_days(
            service, employee.id, one_year_eligibility_date(employee.date_of_joining),
            sick_document_due_date(date(year, month, 1)),
        )
    y_used, y_pend, m_used, m_pend = await service.get_employee_leave_usage(employee.id, year, month)
    data = EmployeeLeavePolicyResponse(
        eligible_leave_types=eligible,
        medical_available_days=medical_balance,
        earned_leave_credit_days=await service.get_earned_leave_credit(employee, year),
        yearly=await service.get_yearly_leave_policy(year),
        monthly=await service.get_monthly_leave_policy(year, month),
        holidays=await service.list_year_holidays(year, await service._resolve_employee_office_id(employee)),
        yearly_used=y_used,
        yearly_pending=y_pend,
        monthly_used=m_used,
        monthly_pending=m_pend,
    )
    return SuccessResponse(data=data)


async def _require_active_employee(session: DatabaseSession, current_user: CurrentUser):
    await RoleService(session).check_permission(current_user, "attendance", "view")
    if current_user.role and current_user.role.name == "Super Admin":
        raise HTTPException(status_code=403, detail="Employee attendance access is not available.")
    employee = await EmployeeRepository(session).get_active_employee_for_user(current_user.id)
    if employee is None:
        raise HTTPException(status_code=403, detail="An active employee profile is required.")
    return employee


@router.get("/employee/client-ip", response_model=SuccessResponse[ClientIpResponse])
async def get_employee_client_ip(
    request: Request,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    await _require_active_employee(session, current_user)
    ip_address, source = await resolve_client_ip(request)
    return SuccessResponse(data=ClientIpResponse(ip_address=ip_address, source=source))


@router.get("/employee/summary", response_model=SuccessResponse[AttendanceWeeklySummaryResponse])
async def get_employee_attendance_summary(
    session: DatabaseSession,
    current_user: CurrentUser,
    week_start: date | None = Query(default=None),
):
    employee = await _require_active_employee(session, current_user)
    data = await AttendanceService(session).get_weekly_summary(employee, week_start)
    return SuccessResponse(data=data)


@router.get("/employee/monthly-summary", response_model=SuccessResponse[AttendanceMonthlySummaryResponse])
async def get_employee_attendance_monthly_summary(
    session: DatabaseSession,
    current_user: CurrentUser,
    month: str | None = Query(default=None, pattern=r"^(19|20|21)\d{2}-(0[1-9]|1[0-2])$"),
):
    employee = await _require_active_employee(session, current_user)
    year_val, month_val = (int(part) for part in month.split("-")) if month else (None, None)
    data = await AttendanceService(session).get_monthly_summary(employee, year=year_val, month=month_val)
    return SuccessResponse(data=data)


@router.post("/employee/verify-checkin", response_model=SuccessResponse[AttendanceVerifyResponse])
async def verify_employee_checkin(
    payload: EmployeeCheckInVerifyRequest,
    request: Request,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    employee = await _require_active_employee(session, current_user)
    client_ip, _ = await resolve_client_ip(request)
    data = await AttendanceService(session).verify_employee_checkin(employee, payload, client_ip=client_ip)
    return SuccessResponse(data=data)


async def _queue_flag_emails(session: DatabaseSession, background: BackgroundTasks, flag_ids: list[UUID]) -> None:
    if flag_ids:
        await session.commit()
        for flag_id in flag_ids:
            background.add_task(send_attendance_mail, flag_id, "submitted")


@router.post("/employee/check-in", response_model=SuccessResponse[AttendanceWeeklySummaryResponse])
async def employee_check_in(
    request: Request,
    background: BackgroundTasks,
    session: DatabaseSession,
    current_user: CurrentUser,
    location_id: UUID = Form(...),
    latitude: float | None = Form(None),
    longitude: float | None = Form(None),
    note: str | None = Form(None),
    late_reason: str | None = Form(None),
    selfie: UploadFile = File(...),
):
    employee = await _require_active_employee(session, current_user)
    try:
        payload = EmployeeCheckInRequest(
            location_id=location_id, latitude=latitude, longitude=longitude,
            note=note, late_reason=late_reason,
        )
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail=exc.errors()[0]["msg"]) from exc
    selfie_bytes, _ = await read_image(selfie)
    client_ip, _ = await resolve_client_ip(request)
    data, flag_ids = await AttendanceService(session).check_in(
        employee, payload, client_ip=client_ip, actor_id=current_user.id, selfie=selfie_bytes,
    )
    await _queue_flag_emails(session, background, flag_ids)
    msg = (
        "Late check-in sent for approval."
        if data.live_checkin and data.live_checkin.is_flagged
        else "Checked in successfully."
    )
    return SuccessResponse(message=msg, data=data)


@router.post("/employee/check-out", response_model=SuccessResponse[AttendanceWeeklySummaryResponse])
async def employee_check_out(
    background: BackgroundTasks,
    session: DatabaseSession,
    current_user: CurrentUser,
    selfie: UploadFile = File(...),
    note: str | None = Form(None, max_length=500),
):
    employee = await _require_active_employee(session, current_user)
    selfie_bytes, _ = await read_image(selfie)
    data, flag_ids = await AttendanceService(session).check_out(
        employee, EmployeeCheckOutRequest(note=note), actor_id=current_user.id, selfie=selfie_bytes,
    )
    await _queue_flag_emails(session, background, flag_ids)
    return SuccessResponse(message="Checked out successfully.", data=data)


@router.post(
    "/employee/requests",
    status_code=status.HTTP_201_CREATED,
    response_model=SuccessResponse[AttendanceRequestItemResponse],
)
async def create_employee_attendance_request(
    request: Request,
    background: BackgroundTasks,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    employee = await _require_active_employee(session, current_user)
    await RoleService(session).check_permission(current_user, "attendance", "create")
    service = AttendanceService(session)

    async def submit(payload: EmployeeAttendanceRequestCreate, files: list[FormUploadFile]):
        if files and payload.request_type != "leave":
            raise HTTPException(400, "Documents can be attached to Leave requests.")
        requests = await service.create_employee_requests(employee, payload, actor_id=current_user.id)
        if files:
            documents = AttendanceDocumentsService(session)
            for item in requests:
                for file in files:
                    await file.seek(0)
                await documents.save_documents(employee.id, item.id, "", files)
        return requests

    try:
        if request.headers.get("content-type", "").startswith("multipart/form-data"):
            async with request.form(max_files=MAX_ATTACHMENTS, max_fields=1) as form:
                payload = EmployeeAttendanceRequestCreate.model_validate_json(form.get("details"))
                files = form.getlist("files")
                if not all(isinstance(file, FormUploadFile) for file in files):
                    raise HTTPException(422, "Attach valid document files.")
                requests = await submit(payload, files)
        else:
            payload = EmployeeAttendanceRequestCreate.model_validate_json(await request.body())
            requests = await submit(payload, [])
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail=[
            {"loc": ["body", *item["loc"]], "msg": item["msg"]}
            for item in exc.errors(include_input=False)
        ]) from exc
    await session.commit()
    for item in requests:
        background.add_task(send_attendance_mail, item.id, "submitted")
    return SuccessResponse(message="Request sent for approval", data=requests[0])


@router.post("/records", response_model=SuccessResponse[None])
async def record_attendance(
    payload: AdminAttendanceRequest, session: DatabaseSession, current_user: CurrentUser,
):
    require_super_admin(current_user)
    await AttendanceService(session).record_admin_attendance(payload, current_user.id)
    return SuccessResponse(data=None, message="Attendance recorded.")


@router.post(
    "/locations",
    status_code=status.HTTP_201_CREATED,
    response_model=SuccessResponse[AttendanceLocationResponse],
)
async def create_attendance_location(
    payload: AttendanceLocationRequest,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    require_super_admin(current_user)
    data = await AttendanceService(session).create_location(payload, actor_id=current_user.id)
    return SuccessResponse(message="Location added", data=data)


@router.put("/locations/{location_id}", response_model=SuccessResponse[AttendanceLocationResponse])
async def update_attendance_location(
    location_id: UUID,
    payload: AttendanceLocationRequest,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    require_super_admin(current_user)
    data = await AttendanceService(session).update_location(location_id, payload, actor_id=current_user.id)
    return SuccessResponse(message="Location updated", data=data)


@router.delete("/locations/{location_id}", response_model=SuccessResponse[dict[str, str]])
async def delete_attendance_location(
    location_id: UUID,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    require_super_admin(current_user)
    data = await AttendanceService(session).delete_location(location_id, actor_id=current_user.id)
    return SuccessResponse(message="Location removed", data=data)


@router.post("/locations/{location_id}/default", response_model=SuccessResponse[AttendanceLocationResponse])
async def set_default_attendance_location(
    location_id: UUID,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    require_super_admin(current_user)
    data = await AttendanceService(session).set_default_location(location_id, actor_id=current_user.id)
    return SuccessResponse(message=f"{data.name} set as default office", data=data)


@router.put("/shifts/{location_id}", response_model=SuccessResponse[OfficeShiftPolicyResponse])
async def update_office_shift(
    location_id: UUID,
    payload: OfficeShiftPolicyUpdateRequest,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    require_super_admin(current_user)
    data = await AttendanceService(session).update_office_shift(location_id, payload, actor_id=current_user.id)
    return SuccessResponse(message="Office shift policy saved", data=data)


@router.get("/client-ip", response_model=SuccessResponse[ClientIpResponse])
async def get_detected_client_ip(request: Request, current_user: CurrentUser):
    require_super_admin(current_user)
    ip_address, source = await resolve_client_ip(request)
    return SuccessResponse(data=ClientIpResponse(ip_address=ip_address, source=source))


@router.post("/locations/{location_id}/verify", response_model=SuccessResponse[AttendanceVerifyResponse])
async def verify_attendance_location(
    location_id: UUID,
    payload: AttendanceVerifyRequest,
    request: Request,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    require_super_admin(current_user)
    client_ip, _ = await resolve_client_ip(request)
    data = await AttendanceService(session).verify_location_punch(location_id, payload, client_ip=client_ip)
    return SuccessResponse(data=data)


@router.get("/locations/geocode", response_model=SuccessResponse[list[GeocodeResultResponse]])
async def geocode_location(
    current_user: CurrentUser,
    session: DatabaseSession,
    q: str = Query(..., min_length=2, max_length=200),
):
    require_super_admin(current_user)
    data = await AttendanceService(session).geocode(q)
    return SuccessResponse(data=data)


@router.get("/locations/reverse-geocode", response_model=SuccessResponse[GeocodeResultResponse | None])
async def reverse_geocode_location(
    current_user: CurrentUser,
    session: DatabaseSession,
    lat: float = Query(..., ge=-90, le=90),
    lng: float = Query(..., ge=-180, le=180),
):
    require_super_admin(current_user)
    data = await AttendanceService(session).reverse_geocode(lat, lng)
    return SuccessResponse(data=data)


@router.get("/leave-policy/yearly", response_model=SuccessResponse[YearlyLeavePolicyResponse])
async def get_yearly_leave_policy(
    session: DatabaseSession,
    current_user: CurrentUser,
    year: int = Query(..., ge=2000, le=2100),
):
    require_super_admin(current_user)
    data = await AttendanceService(session).get_yearly_leave_policy(year)
    return SuccessResponse(data=data)


@router.put("/leave-policy/yearly/{year}", response_model=SuccessResponse[YearlyLeavePolicyResponse])
async def save_yearly_leave_policy(
    year: int,
    payload: YearlyLeavePolicyRequest,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    require_super_admin(current_user)
    data = await AttendanceService(session).upsert_yearly_leave_policy(year, payload, actor_id=current_user.id)
    return SuccessResponse(message=f"Yearly policy saved for {year}", data=data)


@router.get("/leave-policy/monthly", response_model=SuccessResponse[MonthlyLeavePolicyResponse])
async def get_monthly_leave_policy(
    session: DatabaseSession,
    current_user: CurrentUser,
    year: int = Query(..., ge=2000, le=2100),
    month: int = Query(..., ge=1, le=12),
):
    require_super_admin(current_user)
    data = await AttendanceService(session).get_monthly_leave_policy(year, month)
    return SuccessResponse(data=data)


@router.put("/leave-policy/monthly/{year}/{month}", response_model=SuccessResponse[MonthlyLeavePolicyResponse])
async def save_monthly_leave_policy(
    year: int,
    month: int,
    payload: MonthlyLeavePolicyRequest,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    require_super_admin(current_user)
    data = await AttendanceService(session).upsert_monthly_leave_policy(year, month, payload, actor_id=current_user.id)
    return SuccessResponse(message="Monthly policy saved", data=data)


@router.post(
    "/holidays",
    status_code=status.HTTP_201_CREATED,
    response_model=SuccessResponse[AttendanceHolidayResponse],
)
async def create_attendance_holiday(
    payload: AttendanceHolidayRequest,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    require_super_admin(current_user)
    data = await AttendanceService(session).create_holiday(payload, actor_id=current_user.id)
    return SuccessResponse(message="Holiday added", data=data)


@router.get("/holidays", response_model=SuccessResponse[AttendanceHolidayCalendarResponse])
async def get_attendance_holiday_calendar(
    session: DatabaseSession,
    current_user: CurrentUser,
    year: int = Query(..., ge=2000, le=2100),
    location_id: UUID = Query(...),
):
    require_super_admin(current_user)
    data = await AttendanceService(session).get_holiday_calendar(year, location_id)
    return SuccessResponse(data=data)


@router.put("/holidays/saturday-policy/{location_id}", response_model=SuccessResponse[AttendanceHolidayCalendarResponse])
async def save_attendance_saturday_holiday_policy(
    location_id: UUID,
    payload: AttendanceHolidayPolicyRequest,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    require_super_admin(current_user)
    data = await AttendanceService(session).save_saturday_holiday_policy(location_id, payload, current_user.id)
    return SuccessResponse(message="Saturday holiday policy saved", data=data)


@router.delete("/holidays/{holiday_id}", response_model=SuccessResponse[dict[str, str]])
async def delete_attendance_holiday(
    holiday_id: UUID,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    require_super_admin(current_user)
    data = await AttendanceService(session).delete_holiday(holiday_id, actor_id=current_user.id)
    return SuccessResponse(message="Holiday removed", data=data)


@router.get("/employees", response_model=SuccessResponse[list[AttendanceEmployeeOptionResponse]])
async def list_attendance_employees(
    session: DatabaseSession,
    current_user: CurrentUser,
):
    require_super_admin(current_user)
    data = await AttendanceService(session).list_attendance_employees()
    return SuccessResponse(data=data)


@router.get("/summary", response_model=SuccessResponse[AttendanceWeeklySummaryResponse])
async def get_admin_employee_summary(
    session: DatabaseSession,
    current_user: CurrentUser,
    employee_id: UUID = Query(...),
    week_start: date | None = Query(default=None),
):
    require_super_admin(current_user)
    service = AttendanceService(session)
    employee = await service.get_employee_or_404(employee_id)
    data = await service.get_weekly_summary(employee, week_start)
    return SuccessResponse(data=data)


@router.get("/monthly-summary", response_model=SuccessResponse[AttendanceMonthlySummaryResponse])
async def get_admin_employee_monthly_summary(
    session: DatabaseSession,
    current_user: CurrentUser,
    employee_id: UUID = Query(...),
    month: str | None = Query(default=None, pattern=r"^(19|20|21)\d{2}-(0[1-9]|1[0-2])$"),
):
    require_super_admin(current_user)
    service = AttendanceService(session)
    employee = await service.get_employee_or_404(employee_id)
    year_val, month_val = (int(part) for part in month.split("-")) if month else (None, None)
    data = await service.get_monthly_summary(employee, year=year_val, month=month_val)
    return SuccessResponse(data=data)


@router.get("/approvals", response_model=SuccessResponse[AttendanceApprovalListResponse])
async def list_attendance_approvals(
    session: DatabaseSession,
    current_user: CurrentUser,
    search: str | None = Query(default=None, max_length=150),
    request_type: str = Query(default="all"),
    status: str = Query(default="pending"),
    sort_by: str = Query(default="date"),
    sort_dir: str = Query(default="asc"),
    page: int = Query(default=1, ge=1),
    per_page: int = Query(default=10, ge=1, le=50),
):
    await require_attendance_reviewer(session, current_user)
    if request_type not in {"all", "duty", "leave", "reg", "flag"}:
        raise HTTPException(status_code=400, detail="Invalid request type filter.")
    if status not in {"pending", "approved", "rejected", "all"}:
        raise HTTPException(status_code=400, detail="Invalid status filter.")
    if sort_dir not in {"asc", "desc"}:
        raise HTTPException(status_code=400, detail="Invalid sort direction.")
    data = await AttendanceService(session).list_approvals(
        reviewer_id=current_user.id,
        search=search,
        request_type=request_type,
        status=status,
        sort_by=sort_by,
        sort_dir=sort_dir,
        page=page,
        per_page=per_page,
    )
    return SuccessResponse(data=data)


@router.post(
    "/approvals/{request_id}/decide",
    response_model=SuccessResponse[AttendanceRequestItemResponse],
)
async def decide_attendance_approval(
    request_id: UUID,
    payload: ApprovalDecisionRequest,
    background: BackgroundTasks,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    await require_attendance_reviewer(session, current_user)
    punch_times = None
    if payload.check_in_time is not None and payload.check_out_time is not None:
        require_super_admin(current_user)
        punch_times = parse_hhmm(payload.check_in_time), parse_hhmm(payload.check_out_time)
    data = await AttendanceService(session).decide_request(
        request_id, payload.decision, payload.review_note, actor_id=current_user.id,
        punch_times=punch_times,
    )
    await session.commit()
    background.add_task(send_attendance_mail, data.id, payload.decision)
    return SuccessResponse(
        message=f"Request {payload.decision}",
        data=data,
    )


@router.post(
    "/approvals/bulk-decide",
    response_model=SuccessResponse[list[AttendanceRequestItemResponse]],
)
async def bulk_decide_attendance_approvals(
    payload: BulkApprovalDecisionRequest,
    background: BackgroundTasks,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    await require_attendance_reviewer(session, current_user)
    data = await AttendanceService(session).bulk_decide_requests(
        payload.request_ids, payload.decision, payload.review_note, actor_id=current_user.id
    )
    if data:
        await session.commit()
        for item in data:
            background.add_task(send_attendance_mail, item.id, payload.decision)
    return SuccessResponse(
        message=f"{len(data)} request(s) {payload.decision}",
        data=data,
    )


@router.get("/employee/leave-documents", response_model=SuccessResponse[AttendanceLeaveDocumentsResponse])
async def list_employee_leave_documents(
    session: DatabaseSession,
    current_user: CurrentUser,
    leave_type: LeaveType | None = Query(default=None),
    month: str | None = Query(default=None, pattern=r"^(19|20|21)\d{2}-(0[1-9]|1[0-2])$"),
    page: int = Query(default=1, ge=1),
    per_page: int = Query(default=10, ge=1, le=50),
):
    employee = await _require_active_employee(session, current_user)
    data = await AttendanceDocumentsService(session).list_documents(
        employee.id, leave_type, month, page, per_page,
    )
    data.eligible_leave_types = eligible_leave_types(
        employee.gender, employee.date_of_joining, AttendanceService.now_local().date(),
    )
    return SuccessResponse(data=data)


@router.put("/employee/leave-documents/{request_id}", response_model=SuccessResponse[AttendanceLeaveDocumentResponse])
async def save_employee_leave_documents(
    request_id: UUID,
    session: DatabaseSession,
    current_user: CurrentUser,
    note: str = Form(default="", max_length=2000),
    files: list[UploadFile] | None = File(default=None),
):
    employee = await _require_active_employee(session, current_user)
    data = await AttendanceDocumentsService(session).save_documents(
        employee.id, request_id, note, files or [],
    )
    return SuccessResponse(data=data)


@router.get("/leave-documents", response_model=SuccessResponse[AttendanceLeaveDocumentsResponse])
async def list_admin_leave_documents(
    session: DatabaseSession,
    current_user: CurrentUser,
    employee_id: UUID,
    leave_type: LeaveType | None = Query(default=None),
    month: str | None = Query(default=None, pattern=r"^(19|20|21)\d{2}-(0[1-9]|1[0-2])$"),
    page: int = Query(default=1, ge=1),
    per_page: int = Query(default=10, ge=1, le=50),
):
    require_super_admin(current_user)
    employee = await AttendanceService(session).get_employee_or_404(employee_id)
    data = await AttendanceDocumentsService(session).list_documents(
        employee.id, leave_type, month, page, per_page,
    )
    return SuccessResponse(data=data)


def leave_document_file_response(attachment: AttendanceLeaveAttachment) -> Response:
    return Response(
        content=attachment.content,
        media_type=attachment.content_type,
        headers={
            "Content-Disposition": f"attachment; filename*=UTF-8''{quote(attachment.name, safe='')}",
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/employee/leave-documents/{request_id}/files/{attachment_id}", response_class=Response)
async def get_employee_leave_document(
    request_id: UUID,
    attachment_id: UUID,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    employee = await _require_active_employee(session, current_user)
    attachment = await AttendanceDocumentsService(session).get_attachment(employee.id, request_id, attachment_id)
    return leave_document_file_response(attachment)


@router.get("/leave-documents/{employee_id}/{request_id}/files/{attachment_id}", response_class=Response)
async def get_admin_leave_document(
    employee_id: UUID,
    request_id: UUID,
    attachment_id: UUID,
    session: DatabaseSession,
    current_user: CurrentUser,
):
    require_super_admin(current_user)
    attachment = await AttendanceDocumentsService(session).get_attachment(employee_id, request_id, attachment_id)
    return leave_document_file_response(attachment)
