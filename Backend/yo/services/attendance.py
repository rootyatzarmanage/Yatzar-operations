from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
import ipaddress
import json
import urllib.request
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import Request
from geopy.distance import geodesic
from geopy.exc import GeocoderServiceError, GeocoderTimedOut
from geopy.geocoders import Nominatim
from geopy.point import Point
from sqlalchemy import extract, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from yo.core.attendance_windows import PunchSlot, PunchWindows
from yo.core.config import settings
from yo.core.exceptions import AppException, ConflictException, NotFoundException
from yo.core.leave_types import (
    CASUAL_DAYS_PER_MONTH, CASUAL_DAYS_PER_YEAR, LEAVE_LABELS, LEAVE_TYPES_REQUIRING_ONE_YEAR,
    MEDICAL_DAYS_PER_MONTH, MEDICAL_DAYS_PER_YEAR, eligible_leave_types, one_year_eligibility_date,
)
from yo.models.attendance import (
    AttendanceHoliday,
    AttendanceLocation,
    AttendanceRecord,
    AttendanceRequest,
    MonthlyLeavePolicy,
    OfficeShiftPolicy,
    YearlyLeavePolicy,
)
from yo.models.employee import Employee
from yo.schemas.requests.attendance import (
    AdminAttendanceRequest,
    AttendanceHolidayRequest,
    AttendanceHolidayPolicyRequest,
    AttendanceLocationRequest,
    AttendanceVerifyRequest,
    EmployeeAttendanceRequestCreate,
    EmployeeCheckInRequest,
    EmployeeCheckInVerifyRequest,
    EmployeeCheckOutRequest,
    MonthlyLeavePolicyRequest,
    OfficeShiftPolicyUpdateRequest,
    YearlyLeavePolicyRequest,
    parse_hhmm,
)
from yo.schemas.responses.attendance import (
    AttendanceAlertResponse,
    AttendanceApprovalListResponse,
    AttendanceDaySummaryResponse,
    AttendanceEmployeeOptionResponse,
    AttendanceHolidayResponse,
    AttendanceHolidayCalendarResponse,
    AttendanceLiveCheckinResponse,
    AttendanceLocationResponse,
    AttendanceMonthlySummaryResponse,
    AttendanceRequestItemResponse,
    AttendanceShiftScaleResponse,
    AttendanceSlotResponse,
    AttendanceVerifyResponse,
    AttendanceWeeklySummaryResponse,
    AttendanceWeekTotalsResponse,
    GeocodeResultResponse,
    LeaveUsageBucketResponse,
    MonthlyLeavePolicyResponse,
    OfficeShiftPolicyResponse,
    ShiftAndLocationsResponse,
    YearlyLeavePolicyResponse,
)
from yo.services.attendance_selfie import verify_team_photo
from yo.services.sick_leave import medical_available_days, sick_leave_outcomes
from yo.services.unpaid_leave import unpaid_leave_outcomes

DEFAULT_START_MINUTES = 540
DEFAULT_END_MINUTES = 1020
DEFAULT_MORNING_START_MINUTES = 540
DEFAULT_MORNING_END_MINUTES = 780
DEFAULT_AFTERNOON_START_MINUTES = 780
DEFAULT_AFTERNOON_END_MINUTES = 1020
DEFAULT_HALF_DAY_MINUTES = 240
DEFAULT_FULL_DAY_MINUTES = 480
DEFAULT_LATE_GRACE_MINUTES = 15
DEFAULT_AUTO_ABSENT_MINUTES = 1110


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _saturday_ordinal(day: date) -> int | None:
    if day.weekday() != 5:
        return None
    return (day.day - 1) // 7 + 1


def format_hhmm(minutes: int) -> str:
    m = minutes % 1440
    return f"{m // 60:02d}:{m % 60:02d}"


def format_clock(minutes: int) -> str:
    m = minutes % 1440
    h24, mm = divmod(m, 60)
    suffix = "PM" if h24 >= 12 else "AM"
    h12 = h24 % 12 or 12
    return f"{h12}:{mm:02d} {suffix}"


def format_duration(minutes: int) -> str:
    m = max(0, int(minutes))
    hours, mins = divmod(m, 60)
    return f"{hours}h {mins:02d}m"


def build_shift_response(
    policy: OfficeShiftPolicy,
    office_name: str,
    is_default: bool = False,
) -> OfficeShiftPolicyResponse:
    start_m = policy.start_minutes
    end_m = policy.end_minutes
    total_m = (end_m - start_m) if end_m > start_m else (1440 - start_m + end_m)
    ms_m = policy.morning_start_minutes
    me_m = policy.morning_end_minutes
    as_m = policy.afternoon_start_minutes
    ae_m = policy.afternoon_end_minutes
    morning_m = (me_m - ms_m) if me_m > ms_m else (1440 - ms_m + me_m)
    afternoon_m = (ae_m - as_m) if ae_m > as_m else (1440 - as_m + ae_m)
    full_day_m = morning_m + afternoon_m
    half_day_m = full_day_m // 2
    late_after_m = (start_m + policy.late_grace_minutes) % 1440
    break_m = max(0, total_m - full_day_m)
    cutoff_delta_m = (policy.auto_absent_minutes - end_m) % 1440

    if cutoff_delta_m == 0:
        cutoff_display = "At shift end"
    elif cutoff_delta_m < 60:
        cutoff_display = f"{cutoff_delta_m} mins after shift end"
    else:
        cutoff_display = f"{format_duration(cutoff_delta_m)} after shift end"

    return OfficeShiftPolicyResponse(
        id=policy.id,
        location_id=policy.location_id,
        office_name=office_name,
        is_default=is_default,
        start_time=format_hhmm(start_m),
        end_time=format_hhmm(end_m),
        start_display=format_clock(start_m),
        end_display=format_clock(end_m),
        total_working_minutes=total_m,
        total_working_hours=round(total_m / 60, 2),
        total_working_display=format_duration(total_m),
        morning_start_time=format_hhmm(ms_m),
        morning_end_time=format_hhmm(me_m),
        morning_display=f"{format_clock(ms_m)} – {format_clock(me_m)}",
        morning_total_minutes=morning_m,
        morning_total_hours=round(morning_m / 60, 2),
        morning_total_display=format_duration(morning_m),
        afternoon_start_time=format_hhmm(as_m),
        afternoon_end_time=format_hhmm(ae_m),
        afternoon_display=f"{format_clock(as_m)} – {format_clock(ae_m)}",
        afternoon_total_minutes=afternoon_m,
        afternoon_total_hours=round(afternoon_m / 60, 2),
        afternoon_total_display=format_duration(afternoon_m),
        half_day_minutes=half_day_m,
        half_day_hours=round(half_day_m / 60, 2),
        half_day_display=format_duration(half_day_m),
        half_day_percentage=round((half_day_m / full_day_m) * 100, 1) if full_day_m else 0.0,
        full_day_minutes=full_day_m,
        full_day_hours=round(full_day_m / 60, 2),
        full_day_display=format_duration(full_day_m),
        break_allowance_minutes=break_m,
        break_allowance_hours=round(break_m / 60, 2),
        break_allowance_display=format_duration(break_m),
        late_grace_minutes=policy.late_grace_minutes,
        late_after_time=format_hhmm(late_after_m),
        late_after_display=format_clock(late_after_m),
        auto_absent_time=format_hhmm(policy.auto_absent_minutes),
        auto_absent_display=format_clock(policy.auto_absent_minutes),
        cutoff_after_end_minutes=cutoff_delta_m,
        cutoff_after_end_display=cutoff_display,
        punch_windows=policy.punch_windows,
        updated_at=policy.updated_at,
    )


def ip_matches_allowed(ip_str: str, allowed_ips: list[str]) -> bool:
    try:
        addr = ipaddress.IPv4Address(ip_str)
    except ValueError:
        return False
    for entry in allowed_ips:
        try:
            network = ipaddress.IPv4Network(entry, strict=False)
        except ValueError:
            continue
        if addr in network:
            return True
    return False


def _normalize_ip(raw: str | None) -> str | None:
    if not raw:
        return None
    cleaned = raw.strip()
    if not cleaned:
        return None
    try:
        parsed = ipaddress.ip_address(cleaned)
    except ValueError:
        return None
    if isinstance(parsed, ipaddress.IPv6Address) and parsed.ipv4_mapped:
        return str(parsed.ipv4_mapped)
    return str(parsed)


def _fetch_public_ipv4() -> str | None:
    try:
        req = urllib.request.Request(
            "https://api.ipify.org?format=json",
            headers={"User-Agent": "yatzar-operations-attendance/1.0"},
        )
        with urllib.request.urlopen(req, timeout=2.0) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        ip_str = _normalize_ip(payload.get("ip"))
        if ip_str:
            addr = ipaddress.ip_address(ip_str)
            if isinstance(addr, ipaddress.IPv4Address):
                return ip_str
    except Exception:
        return None
    return None


async def resolve_client_ip(request: Request) -> tuple[str | None, str]:
    header_candidates: list[str] = []
    for header in ("cf-connecting-ip", "x-forwarded-for", "x-real-ip"):
        val = request.headers.get(header)
        if not val:
            continue
        for part in val.split(","):
            normalized = _normalize_ip(part)
            if normalized:
                header_candidates.append(normalized)

    for candidate in header_candidates:
        addr = ipaddress.ip_address(candidate)
        if not (addr.is_loopback or addr.is_private):
            return candidate, "proxy_header"

    socket_ip = _normalize_ip(request.client.host if request.client else None)
    best_local = header_candidates[0] if header_candidates else socket_ip

    if best_local:
        addr = ipaddress.ip_address(best_local)
        if not (addr.is_loopback or addr.is_private):
            return best_local, "request"

    public_ip = await run_in_threadpool(_fetch_public_ipv4)
    if public_ip:
        return public_ip, "public_egress"

    return best_local, "request"


def _nominatim_geocode(query: str) -> list[GeocodeResultResponse]:
    geolocator = Nominatim(user_agent="yatzar-operations-attendance/1.0", timeout=8)
    locations = geolocator.geocode(query, exactly_one=False, limit=5) or []
    return [
        GeocodeResultResponse(
            display_name=loc.address,
            latitude=round(float(loc.latitude), 6),
            longitude=round(float(loc.longitude), 6),
        )
        for loc in locations
    ]


def _nominatim_reverse(latitude: float, longitude: float) -> GeocodeResultResponse | None:
    geolocator = Nominatim(user_agent="yatzar-operations-attendance/1.0", timeout=8)
    loc = geolocator.reverse(Point(latitude=latitude, longitude=longitude), exactly_one=True)
    if loc is None:
        return None
    return GeocodeResultResponse(
        display_name=loc.address,
        latitude=round(float(loc.latitude), 6),
        longitude=round(float(loc.longitude), 6),
    )


class AttendanceService:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def _resolve_employee_office_id(self, employee: Employee) -> UUID | None:
        offices = list(await self.session.scalars(select(AttendanceLocation).where(
            AttendanceLocation.location_type == "office",
            AttendanceLocation.deleted_at.is_(None),
        ).order_by(AttendanceLocation.is_default.desc(), AttendanceLocation.name.asc())))
        if employee.default_attendance_location_id and any(o.id == employee.default_attendance_location_id for o in offices):
            return employee.default_attendance_location_id
        work_loc = (employee.work_location or "").strip().lower()
        matched = next((o for o in offices if o.name.strip().lower() == work_loc), None) if work_loc else None
        if matched is None and work_loc:
            matched = next((o for o in offices if work_loc in o.name.strip().lower()), None)
        matched = matched or next((o for o in offices if o.is_default), None) or (offices[0] if offices else None)
        return matched.id if matched else None

    async def _list_active_locations(self) -> list[AttendanceLocation]:
        rows = await self.session.scalars(
            select(AttendanceLocation)
            .where(AttendanceLocation.deleted_at.is_(None))
            .order_by(AttendanceLocation.name.asc())
        )
        items = list(rows)
        order = {"office": 0, "site": 1, "client": 2}
        items.sort(key=lambda loc: (order.get(loc.location_type, 9), not loc.is_default, loc.name.lower()))
        return items

    async def _get_active_location(self, location_id: UUID, for_update: bool = False) -> AttendanceLocation:
        stmt = select(AttendanceLocation).where(
            AttendanceLocation.id == location_id,
            AttendanceLocation.deleted_at.is_(None),
        )
        if for_update:
            stmt = stmt.with_for_update()
        location = await self.session.scalar(stmt)
        if location is None:
            raise NotFoundException("Attendance location", str(location_id))
        return location

    async def _ensure_default_shift_policy(
        self,
        location: AttendanceLocation,
        actor_id: UUID | None = None,
    ) -> OfficeShiftPolicy:
        policy = await self.session.scalar(
            select(OfficeShiftPolicy).where(
                OfficeShiftPolicy.location_id == location.id,
                OfficeShiftPolicy.deleted_at.is_(None),
            )
        )
        if policy is not None:
            return policy
        policy = OfficeShiftPolicy(
            location_id=location.id,
            start_minutes=DEFAULT_START_MINUTES,
            end_minutes=DEFAULT_END_MINUTES,
            morning_start_minutes=DEFAULT_MORNING_START_MINUTES,
            morning_end_minutes=DEFAULT_MORNING_END_MINUTES,
            afternoon_start_minutes=DEFAULT_AFTERNOON_START_MINUTES,
            afternoon_end_minutes=DEFAULT_AFTERNOON_END_MINUTES,
            half_day_minutes=DEFAULT_HALF_DAY_MINUTES,
            full_day_minutes=DEFAULT_FULL_DAY_MINUTES,
            late_grace_minutes=DEFAULT_LATE_GRACE_MINUTES,
            auto_absent_minutes=DEFAULT_AUTO_ABSENT_MINUTES,
            punch_windows=PunchWindows().model_dump(),
            created_by=actor_id,
            updated_by=actor_id,
        )
        self.session.add(policy)
        await self.session.flush()
        return policy

    async def get_shift_and_locations(self, actor_id: UUID | None = None) -> ShiftAndLocationsResponse:
        locations = await self._list_active_locations()
        offices = [loc for loc in locations if loc.location_type == "office"]
        office_ids = [loc.id for loc in offices]
        policies_by_loc: dict[UUID, OfficeShiftPolicy] = {}
        if office_ids:
            policy_rows = await self.session.scalars(
                select(OfficeShiftPolicy).where(
                    OfficeShiftPolicy.location_id.in_(office_ids),
                    OfficeShiftPolicy.deleted_at.is_(None),
                )
            )
            policies_by_loc = {row.location_id: row for row in policy_rows}

        shift_responses: list[OfficeShiftPolicyResponse] = []
        for office in offices:
            policy = policies_by_loc.get(office.id)
            if policy is None:
                policy = await self._ensure_default_shift_policy(office, actor_id=actor_id)
            shift_responses.append(build_shift_response(policy, office.name, is_default=office.is_default))

        return ShiftAndLocationsResponse(
            offices=shift_responses,
            locations=[AttendanceLocationResponse.model_validate(loc) for loc in locations],
        )

    async def set_default_location(
        self,
        location_id: UUID,
        actor_id: UUID,
    ) -> AttendanceLocationResponse:
        location = await self._get_active_location(location_id, for_update=True)
        if location.location_type != "office":
            raise AppException("Only an Office location can be set as the default office.", 400)

        other_defaults = list(
            await self.session.scalars(
                select(AttendanceLocation).where(
                    AttendanceLocation.id != location_id,
                    AttendanceLocation.is_default.is_(True),
                    AttendanceLocation.deleted_at.is_(None),
                )
            )
        )
        for other in other_defaults:
            other.is_default = False
            other.updated_by = actor_id
        if other_defaults:
            await self.session.flush()

        location.is_default = True
        location.updated_by = actor_id
        await self.session.flush()
        return AttendanceLocationResponse.model_validate(location)

    async def _ensure_fallback_default_office(self, actor_id: UUID) -> None:
        has_default = await self.session.scalar(
            select(AttendanceLocation.id).where(
                AttendanceLocation.location_type == "office",
                AttendanceLocation.is_default.is_(True),
                AttendanceLocation.deleted_at.is_(None),
            )
        )
        if has_default is not None:
            return
        first_office = await self.session.scalar(
            select(AttendanceLocation)
            .where(
                AttendanceLocation.location_type == "office",
                AttendanceLocation.deleted_at.is_(None),
            )
            .order_by(AttendanceLocation.name.asc())
            .limit(1)
        )
        if first_office is not None:
            first_office.is_default = True
            first_office.updated_by = actor_id
            await self.session.flush()

    async def create_location(
        self,
        payload: AttendanceLocationRequest,
        actor_id: UUID,
    ) -> AttendanceLocationResponse:
        existing = await self.session.scalar(
            select(AttendanceLocation.id).where(
                func.lower(AttendanceLocation.name) == payload.name.lower(),
                AttendanceLocation.deleted_at.is_(None),
            )
        )
        if existing is not None:
            raise ConflictException(f"A location named '{payload.name}' already exists.")

        is_first_default_office = False
        if payload.location_type == "office":
            existing_default = await self.session.scalar(
                select(AttendanceLocation.id).where(
                    AttendanceLocation.location_type == "office",
                    AttendanceLocation.is_default.is_(True),
                    AttendanceLocation.deleted_at.is_(None),
                )
            )
            is_first_default_office = existing_default is None

        location = AttendanceLocation(
            name=payload.name,
            location_type=payload.location_type,
            address=payload.address,
            radius_meters=payload.radius_meters,
            latitude=payload.latitude,
            longitude=payload.longitude,
            allowed_ips=payload.allowed_ips,
            verification_mode=payload.verification_mode,
            is_default=is_first_default_office,
            created_by=actor_id,
            updated_by=actor_id,
        )
        self.session.add(location)
        await self.session.flush()

        if location.location_type == "office":
            await self._ensure_default_shift_policy(location, actor_id=actor_id)

        return AttendanceLocationResponse.model_validate(location)

    async def update_location(
        self,
        location_id: UUID,
        payload: AttendanceLocationRequest,
        actor_id: UUID,
    ) -> AttendanceLocationResponse:
        location = await self._get_active_location(location_id, for_update=True)
        duplicate = await self.session.scalar(
            select(AttendanceLocation.id).where(
                func.lower(AttendanceLocation.name) == payload.name.lower(),
                AttendanceLocation.id != location_id,
                AttendanceLocation.deleted_at.is_(None),
            )
        )
        if duplicate is not None:
            raise ConflictException(f"A location named '{payload.name}' already exists.")

        previous_type = location.location_type
        location.name = payload.name
        location.location_type = payload.location_type
        location.address = payload.address
        location.radius_meters = payload.radius_meters
        location.latitude = payload.latitude
        location.longitude = payload.longitude
        location.allowed_ips = payload.allowed_ips
        location.verification_mode = payload.verification_mode
        location.updated_by = actor_id
        await self.session.flush()

        if location.location_type == "office":
            await self._ensure_default_shift_policy(location, actor_id=actor_id)
            await self._ensure_fallback_default_office(actor_id)
        elif previous_type == "office" and location.location_type != "office":
            location.is_default = False
            await self.session.flush()
            existing_policy = await self.session.scalar(
                select(OfficeShiftPolicy).where(
                    OfficeShiftPolicy.location_id == location.id,
                    OfficeShiftPolicy.deleted_at.is_(None),
                )
            )
            if existing_policy is not None:
                existing_policy.deleted_at = _utcnow()
                existing_policy.deleted_by = actor_id
                existing_policy.updated_by = actor_id
                await self.session.flush()
            await self._ensure_fallback_default_office(actor_id)

        return AttendanceLocationResponse.model_validate(location)

    async def delete_location(self, location_id: UUID, actor_id: UUID) -> dict[str, str]:
        location = await self._get_active_location(location_id, for_update=True)
        now = _utcnow()
        was_default = location.is_default
        location.is_default = False
        location.deleted_at = now
        location.deleted_by = actor_id
        location.updated_by = actor_id

        policy = await self.session.scalar(
            select(OfficeShiftPolicy).where(
                OfficeShiftPolicy.location_id == location.id,
                OfficeShiftPolicy.deleted_at.is_(None),
            )
        )
        if policy is not None:
            policy.deleted_at = now
            policy.deleted_by = actor_id
            policy.updated_by = actor_id

        await self.session.flush()
        if was_default:
            await self._ensure_fallback_default_office(actor_id)
        return {"deleted_id": str(location_id)}

    async def update_office_shift(
        self,
        location_id: UUID,
        payload: OfficeShiftPolicyUpdateRequest,
        actor_id: UUID,
    ) -> OfficeShiftPolicyResponse:
        location = await self._get_active_location(location_id)
        if location.location_type != "office":
            raise AppException("General shift policies can only be configured for Office locations.", 400)

        policy = await self.session.scalar(
            select(OfficeShiftPolicy)
            .where(
                OfficeShiftPolicy.location_id == location.id,
                OfficeShiftPolicy.deleted_at.is_(None),
            )
            .with_for_update()
        )
        if policy is None:
            policy = await self._ensure_default_shift_policy(location, actor_id=actor_id)

        ms_m = parse_hhmm(payload.morning_start_time)
        me_m = parse_hhmm(payload.morning_end_time)
        as_m = parse_hhmm(payload.afternoon_start_time)
        ae_m = parse_hhmm(payload.afternoon_end_time)
        morning_dur = (me_m - ms_m) if me_m > ms_m else (1440 - ms_m + me_m)
        afternoon_dur = (ae_m - as_m) if ae_m > as_m else (1440 - as_m + ae_m)
        full_day_m = morning_dur + afternoon_dur
        half_day_m = full_day_m // 2

        policy.start_minutes = parse_hhmm(payload.start_time)
        policy.end_minutes = parse_hhmm(payload.end_time)
        policy.morning_start_minutes = ms_m
        policy.morning_end_minutes = me_m
        policy.afternoon_start_minutes = as_m
        policy.afternoon_end_minutes = ae_m
        policy.half_day_minutes = half_day_m
        policy.full_day_minutes = full_day_m
        if payload.late_grace_minutes is not None:
            policy.late_grace_minutes = payload.late_grace_minutes
        if payload.auto_absent_time is not None:
            policy.auto_absent_minutes = parse_hhmm(payload.auto_absent_time)
        if "punch_windows" in payload.model_fields_set:
            policy.punch_windows = payload.punch_windows.model_dump() if payload.punch_windows else None
        elif policy.punch_windows:
            try:
                PunchWindows.model_validate(policy.punch_windows).validate_schedule(
                    policy.start_minutes, policy.end_minutes, me_m, as_m, half_day_m, full_day_m,
                )
            except ValueError as exc:
                raise AppException(str(exc), 400) from exc
        policy.updated_by = actor_id
        await self.session.flush()

        return build_shift_response(policy, location.name, is_default=location.is_default)

    async def verify_location_punch(
        self,
        location_id: UUID,
        payload: AttendanceVerifyRequest,
        client_ip: str | None = None,
    ) -> AttendanceVerifyResponse:
        location = await self._get_active_location(location_id)

        if location.location_type == "client":
            return AttendanceVerifyResponse(
                location_id=location.id,
                location_name=location.name,
                location_type=location.location_type,
                verification_mode=location.verification_mode,
                detected_ip=client_ip,
                distance_meters=None,
                radius_meters=0,
                gps_matched=None,
                ip_matched=None,
                is_valid=True,
                message="Client visits have no geofence; On Duty request applies.",
            )

        distance_meters: float | None = None
        gps_matched: bool | None = None
        if payload.latitude is not None and payload.longitude is not None:
            if location.latitude is not None and location.longitude is not None:
                office_point = Point(latitude=location.latitude, longitude=location.longitude)
                punch_point = Point(latitude=payload.latitude, longitude=payload.longitude)
                distance_meters = round(float(geodesic(office_point, punch_point).meters), 2)
                gps_matched = distance_meters <= location.radius_meters
            else:
                gps_matched = False

        ip_matched: bool | None = None
        if client_ip:
            ip_matched = ip_matches_allowed(client_ip, location.allowed_ips or [])

        mode = location.verification_mode
        if mode == "both":
            is_valid = bool(gps_matched is True and ip_matched is True)
        elif mode == "either":
            is_valid = bool(gps_matched is True or ip_matched is True)
        elif mode == "gps":
            is_valid = bool(gps_matched is True)
        else:
            is_valid = bool(ip_matched is True)

        if is_valid:
            msg = f"Verified within {location.name}."
        else:
            msg = f"Outside {location.name} verification boundary; punch would be flagged for approval."

        return AttendanceVerifyResponse(
            location_id=location.id,
            location_name=location.name,
            location_type=location.location_type,
            verification_mode=mode,
            detected_ip=client_ip,
            distance_meters=distance_meters,
            radius_meters=location.radius_meters,
            gps_matched=gps_matched,
            ip_matched=ip_matched,
            is_valid=is_valid,
            message=msg,
        )

    async def geocode(self, query: str) -> list[GeocodeResultResponse]:
        cleaned = query.strip()
        if len(cleaned) < 2:
            raise AppException("Enter at least 2 characters to search a location.", 400)
        try:
            return await run_in_threadpool(_nominatim_geocode, cleaned)
        except (GeocoderTimedOut, GeocoderServiceError) as exc:
            raise AppException("Geocoding service is currently unavailable. Enter coordinates manually.", 503) from exc

    async def reverse_geocode(self, latitude: float, longitude: float) -> GeocodeResultResponse | None:
        try:
            Point(latitude=latitude, longitude=longitude)
        except ValueError as exc:
            raise AppException("Invalid latitude or longitude coordinates.", 400) from exc
        try:
            return await run_in_threadpool(_nominatim_reverse, latitude, longitude)
        except (GeocoderTimedOut, GeocoderServiceError) as exc:
            raise AppException("Reverse geocoding service is currently unavailable.", 503) from exc

    async def _count_year_holidays(self, year: int) -> int:
        count = await self.session.scalar(
            select(func.count(AttendanceHoliday.id)).where(
                extract("year", AttendanceHoliday.holiday_date) == year,
                AttendanceHoliday.deleted_at.is_(None),
            )
        )
        return int(count or 0)

    async def _list_month_holidays(self, year: int, month: int) -> list[AttendanceHolidayResponse]:
        rows = await self.session.scalars(
            select(AttendanceHoliday)
            .where(
                extract("year", AttendanceHoliday.holiday_date) == year,
                extract("month", AttendanceHoliday.holiday_date) == month,
                AttendanceHoliday.deleted_at.is_(None),
            )
            .order_by(AttendanceHoliday.holiday_date.asc())
        )
        return [AttendanceHolidayResponse.model_validate(row) for row in rows]

    async def list_year_holidays(self, year: int, location_id: UUID | None = None) -> list[AttendanceHolidayResponse]:
        if year < 2000 or year > 2100:
            raise AppException("Year must be between 2000 and 2100.", 400)
        rows = await self.session.scalars(
            select(AttendanceHoliday)
            .where(
                AttendanceHoliday.holiday_date >= date(year, 1, 1),
                AttendanceHoliday.holiday_date <= date(year, 12, 31),
                AttendanceHoliday.deleted_at.is_(None),
                (
                    or_(AttendanceHoliday.location_id.is_(None), AttendanceHoliday.location_id == location_id)
                    if location_id is not None else AttendanceHoliday.location_id.is_(None)
                ),
            )
            .order_by(AttendanceHoliday.holiday_date.asc())
        )
        return [AttendanceHolidayResponse.model_validate(row) for row in rows]

    async def get_holiday_calendar(self, year: int, location_id: UUID) -> AttendanceHolidayCalendarResponse:
        office = await self._get_active_location(location_id)
        if office.location_type != "office":
            raise AppException("Choose an office to manage its holiday calendar.", 400)
        rows = await self.session.scalars(
            select(AttendanceHoliday).where(
                AttendanceHoliday.holiday_date.between(date(year, 1, 1), date(year, 12, 31)),
                AttendanceHoliday.deleted_at.is_(None),
                or_(AttendanceHoliday.location_id.is_(None), AttendanceHoliday.location_id == location_id),
            ).order_by(AttendanceHoliday.holiday_date.asc())
        )
        return AttendanceHolidayCalendarResponse(
            year=year,
            location_id=location_id,
            saturday_holiday_weeks=office.saturday_holiday_weeks or [],
            holidays=[AttendanceHolidayResponse.model_validate(row) for row in rows],
        )

    async def save_saturday_holiday_policy(
        self, location_id: UUID, payload: AttendanceHolidayPolicyRequest, actor_id: UUID,
    ) -> AttendanceHolidayCalendarResponse:
        office = await self._get_active_location(location_id, for_update=True)
        if office.location_type != "office":
            raise AppException("Choose an office to manage its holiday calendar.", 400)
        office.saturday_holiday_weeks = payload.saturday_holiday_weeks
        office.updated_by = actor_id
        await self.session.flush()
        return await self.get_holiday_calendar(self.now_local().year, location_id)

    async def get_yearly_leave_policy(self, year: int) -> YearlyLeavePolicyResponse:
        if year < 2000 or year > 2100:
            raise AppException("Year must be between 2000 and 2100.", 400)
        row = await self.session.scalar(
            select(YearlyLeavePolicy).where(
                YearlyLeavePolicy.year == year,
                YearlyLeavePolicy.deleted_at.is_(None),
            )
        )
        is_saved = row is not None
        if row is None:
            row = await self.session.scalar(
                select(YearlyLeavePolicy)
                .where(
                    YearlyLeavePolicy.year < year,
                    YearlyLeavePolicy.deleted_at.is_(None),
                )
                .order_by(YearlyLeavePolicy.year.desc())
                .limit(1)
            )
        listed_count = await self._count_year_holidays(year)
        return YearlyLeavePolicyResponse(
            year=year,
            paid_holidays=row.paid_holidays if row else 12.0,
            on_duty_days=row.on_duty_days if row else 20.0,
            casual_leave_days=CASUAL_DAYS_PER_YEAR,
            sick_leave_days=MEDICAL_DAYS_PER_YEAR,
            privilege_leave_days=row.privilege_leave_days if row else 15.0,
            paternity_leave_days=row.paternity_leave_days if row else 0.0,
            maternity_leave_days=row.maternity_leave_days if row else 0.0,
            sabbatical_leave_days=row.sabbatical_leave_days if row else 0.0,
            carry_forward_days=row.carry_forward_days if row else 5.0,
            planned_leave_notice_days=row.planned_leave_notice_days if row else 3.0,
            listed_holiday_count=listed_count,
            is_saved=is_saved,
            updated_at=row.updated_at if is_saved and row else None,
        )

    async def upsert_yearly_leave_policy(
        self,
        year: int,
        payload: YearlyLeavePolicyRequest,
        actor_id: UUID,
    ) -> YearlyLeavePolicyResponse:
        if year < 2000 or year > 2100:
            raise AppException("Year must be between 2000 and 2100.", 400)
        row = await self.session.scalar(
            select(YearlyLeavePolicy)
            .where(
                YearlyLeavePolicy.year == year,
                YearlyLeavePolicy.deleted_at.is_(None),
            )
            .with_for_update()
        )
        if row is None:
            row = YearlyLeavePolicy(
                year=year,
                created_by=actor_id,
                updated_by=actor_id,
                **payload.model_dump(exclude_none=True),
            )
            self.session.add(row)
        else:
            for field, value in payload.model_dump(exclude_none=True).items():
                setattr(row, field, value)
            row.updated_by = actor_id
        await self.session.flush()
        listed_count = await self._count_year_holidays(year)
        return YearlyLeavePolicyResponse(
            year=year,
            paid_holidays=row.paid_holidays,
            on_duty_days=row.on_duty_days,
            casual_leave_days=CASUAL_DAYS_PER_YEAR,
            sick_leave_days=MEDICAL_DAYS_PER_YEAR,
            privilege_leave_days=row.privilege_leave_days,
            paternity_leave_days=row.paternity_leave_days,
            maternity_leave_days=row.maternity_leave_days,
            sabbatical_leave_days=row.sabbatical_leave_days,
            carry_forward_days=row.carry_forward_days,
            planned_leave_notice_days=row.planned_leave_notice_days,
            listed_holiday_count=listed_count,
            is_saved=True,
            updated_at=row.updated_at,
        )

    async def get_monthly_leave_policy(self, year: int, month: int) -> MonthlyLeavePolicyResponse:
        if year < 2000 or year > 2100:
            raise AppException("Year must be between 2000 and 2100.", 400)
        if month < 1 or month > 12:
            raise AppException("Month must be between 1 and 12.", 400)
        row = await self.session.scalar(
            select(MonthlyLeavePolicy).where(
                MonthlyLeavePolicy.year == year,
                MonthlyLeavePolicy.month == month,
                MonthlyLeavePolicy.deleted_at.is_(None),
            )
        )
        holidays = await self._list_month_holidays(year, month)
        return MonthlyLeavePolicyResponse(
            year=year,
            month=month,
            max_on_duty_days=row.max_on_duty_days if row else 4.0,
            max_casual_leave_days=CASUAL_DAYS_PER_MONTH,
            max_sick_leave_days=MEDICAL_DAYS_PER_MONTH,
            max_privilege_leave_days=row.max_privilege_leave_days if row else 3.0,
            max_paternity_leave_days=row.max_paternity_leave_days if row else 31.0,
            max_maternity_leave_days=row.max_maternity_leave_days if row else 31.0,
            max_sabbatical_leave_days=row.max_sabbatical_leave_days if row else 31.0,
            holidays=holidays,
            is_saved=row is not None,
            updated_at=row.updated_at if row else None,
        )

    async def upsert_monthly_leave_policy(
        self,
        year: int,
        month: int,
        payload: MonthlyLeavePolicyRequest,
        actor_id: UUID,
    ) -> MonthlyLeavePolicyResponse:
        if year < 2000 or year > 2100:
            raise AppException("Year must be between 2000 and 2100.", 400)
        if month < 1 or month > 12:
            raise AppException("Month must be between 1 and 12.", 400)
        row = await self.session.scalar(
            select(MonthlyLeavePolicy)
            .where(
                MonthlyLeavePolicy.year == year,
                MonthlyLeavePolicy.month == month,
                MonthlyLeavePolicy.deleted_at.is_(None),
            )
            .with_for_update()
        )
        if row is None:
            row = MonthlyLeavePolicy(
                year=year,
                month=month,
                created_by=actor_id,
                updated_by=actor_id,
                **payload.model_dump(exclude_none=True),
            )
            self.session.add(row)
        else:
            for field, value in payload.model_dump(exclude_none=True).items():
                setattr(row, field, value)
            row.updated_by = actor_id
        await self.session.flush()
        holidays = await self._list_month_holidays(year, month)
        return MonthlyLeavePolicyResponse(
            year=year,
            month=month,
            max_on_duty_days=row.max_on_duty_days,
            max_casual_leave_days=CASUAL_DAYS_PER_MONTH,
            max_sick_leave_days=MEDICAL_DAYS_PER_MONTH,
            max_privilege_leave_days=row.max_privilege_leave_days,
            max_paternity_leave_days=row.max_paternity_leave_days,
            max_maternity_leave_days=row.max_maternity_leave_days,
            max_sabbatical_leave_days=row.max_sabbatical_leave_days,
            holidays=holidays,
            is_saved=True,
            updated_at=row.updated_at,
        )

    async def create_holiday(
        self,
        payload: AttendanceHolidayRequest,
        actor_id: UUID,
    ) -> AttendanceHolidayResponse:
        if payload.location_id is not None:
            office = await self._get_active_location(payload.location_id)
            if office.location_type != "office":
                raise AppException("Choose an office for this holiday.", 400)
        existing = await self.session.scalar(
            select(AttendanceHoliday.id).where(
                AttendanceHoliday.holiday_date == payload.holiday_date,
                AttendanceHoliday.location_id == payload.location_id,
                AttendanceHoliday.deleted_at.is_(None),
            )
        )
        if existing is not None:
            raise ConflictException("That date is already a paid holiday.")
        holiday = AttendanceHoliday(
            holiday_date=payload.holiday_date,
            name=payload.name,
            location_id=payload.location_id,
            created_by=actor_id,
            updated_by=actor_id,
        )
        self.session.add(holiday)
        await self.session.flush()
        return AttendanceHolidayResponse.model_validate(holiday)

    async def delete_holiday(self, holiday_id: UUID, actor_id: UUID) -> dict[str, str]:
        holiday = await self.session.scalar(
            select(AttendanceHoliday)
            .where(
                AttendanceHoliday.id == holiday_id,
                AttendanceHoliday.deleted_at.is_(None),
            )
            .with_for_update()
        )
        if holiday is None:
            raise NotFoundException("Attendance holiday", str(holiday_id))
        holiday.deleted_at = _utcnow()
        holiday.deleted_by = actor_id
        holiday.updated_by = actor_id
        await self.session.flush()
        return {"deleted_id": str(holiday_id)}

    @staticmethod
    def get_app_tz():
        try:
            return ZoneInfo(settings.MAIL_TIMEZONE)
        except Exception:
            return timezone(timedelta(hours=5, minutes=30))

    @classmethod
    def now_local(cls) -> datetime:
        return datetime.now(cls.get_app_tz())

    @classmethod
    def dt_to_local_minutes(cls, dt: datetime) -> int:
        local = dt.astimezone(cls.get_app_tz())
        return local.hour * 60 + local.minute

    @classmethod
    def local_date_minutes_to_utc(cls, d: date, minutes: int) -> datetime:
        tz = cls.get_app_tz()
        local_dt = datetime(d.year, d.month, d.day, (minutes % 1440) // 60, minutes % 60, tzinfo=tz)
        return local_dt.astimezone(timezone.utc)

    @staticmethod
    def _sunday_of_week(anchor: date) -> date:
        # Python weekday(): Mon=0 .. Sun=6 -> Sunday offset = (weekday + 1) % 7
        return anchor - timedelta(days=(anchor.weekday() + 1) % 7)

    @staticmethod
    def _slot_display(slot: str) -> str:
        return {"full": "Full day", "morning": "Morning", "afternoon": "Afternoon"}.get(slot, slot)

    @staticmethod
    def _leave_label(key: str) -> str:
        return LEAVE_LABELS.get(key, key)

    @staticmethod
    def _build_shift_scale(
        office_name: str,
        policy: OfficeShiftPolicy | None,
    ) -> AttendanceShiftScaleResponse:
        start_m = policy.start_minutes if policy else DEFAULT_START_MINUTES
        end_m = policy.end_minutes if policy else DEFAULT_END_MINUTES
        ms_m = policy.morning_start_minutes if policy else DEFAULT_MORNING_START_MINUTES
        me_m = policy.morning_end_minutes if policy else DEFAULT_MORNING_END_MINUTES
        as_m = policy.afternoon_start_minutes if policy else DEFAULT_AFTERNOON_START_MINUTES
        ae_m = policy.afternoon_end_minutes if policy else DEFAULT_AFTERNOON_END_MINUTES
        half_m = policy.half_day_minutes if policy else DEFAULT_HALF_DAY_MINUTES
        full_m = policy.full_day_minutes if policy else DEFAULT_FULL_DAY_MINUTES
        grace_m = policy.late_grace_minutes if policy else DEFAULT_LATE_GRACE_MINUTES
        cutoff_m = policy.auto_absent_minutes if policy else DEFAULT_AUTO_ABSENT_MINUTES

        return AttendanceShiftScaleResponse(
            office_name=office_name,
            start_minutes=start_m,
            end_minutes=end_m,
            start_display=format_clock(start_m),
            end_display=format_clock(end_m),
            morning_start_minutes=ms_m,
            morning_end_minutes=me_m,
            afternoon_start_minutes=as_m,
            afternoon_end_minutes=ae_m,
            half_day_minutes=half_m,
            full_day_minutes=full_m,
            late_grace_minutes=grace_m,
            auto_absent_minutes=cutoff_m,
            punch_windows=policy.punch_windows if policy else None,
        )

    async def set_employee_default_location(
        self,
        employee: Employee,
        location_id: UUID | None,
        actor_id: UUID,
    ) -> None:
        if location_id is not None:
            loc = await self._get_active_location(location_id)
            if loc.location_type == "client":
                raise AppException(
                    "Client visits cannot be saved as default check-in location.",
                    400,
                )
        employee.default_attendance_location_id = location_id
        employee.updated_by = actor_id
        await self.session.flush()

    async def _resolve_employee_shift(self, employee: Employee) -> AttendanceShiftScaleResponse:
        offices = list(
            await self.session.scalars(
                select(AttendanceLocation)
                .where(
                    AttendanceLocation.location_type == "office",
                    AttendanceLocation.deleted_at.is_(None),
                )
                .order_by(AttendanceLocation.is_default.desc(), AttendanceLocation.name.asc())
            )
        )
        matched_office: AttendanceLocation | None = None
        if employee.default_attendance_location_id and offices:
            matched_office = next(
                (o for o in offices if o.id == employee.default_attendance_location_id),
                None,
            )
        work_loc = (employee.work_location or "").strip().lower()
        if matched_office is None and work_loc and offices:
            matched_office = (
                next((o for o in offices if o.name.strip().lower() == work_loc), None)
                or next((o for o in offices if o.name.strip().lower().startswith(work_loc)), None)
                or next((o for o in offices if work_loc in o.name.strip().lower()), None)
            )
        if matched_office is None and offices:
            matched_office = next((o for o in offices if o.is_default), None) or offices[0]

        policy: OfficeShiftPolicy | None = None
        if matched_office is not None:
            policy = await self.session.scalar(
                select(OfficeShiftPolicy).where(
                    OfficeShiftPolicy.location_id == matched_office.id,
                    OfficeShiftPolicy.deleted_at.is_(None),
                )
            )

        return self._build_shift_scale(
            matched_office.name if matched_office else "General",
            policy,
        )

    async def _resolve_shift_for_location(
        self,
        location_id: UUID | None,
        employee: Employee,
    ) -> AttendanceShiftScaleResponse:
        if location_id is not None:
            loc = await self.session.scalar(
                select(AttendanceLocation).where(
                    AttendanceLocation.id == location_id,
                    AttendanceLocation.deleted_at.is_(None),
                )
            )
            if loc is not None and loc.location_type == "office":
                policy = await self.session.scalar(
                    select(OfficeShiftPolicy).where(
                        OfficeShiftPolicy.location_id == loc.id,
                        OfficeShiftPolicy.deleted_at.is_(None),
                    )
                )
                return self._build_shift_scale(loc.name, policy)
        return await self._resolve_employee_shift(employee)

    @staticmethod
    def classify_punch_slots(
        in_minutes: int | None,
        worked_minutes: int,
        shift: AttendanceShiftScaleResponse,
        current_morning: tuple[str, str | None, bool],
        current_afternoon: tuple[str, str | None, bool],
        is_flagged: bool = False,
        out_minutes: int | None = None,
    ) -> tuple[tuple[str, str | None, bool], tuple[str, str | None, bool]]:
        def is_protected(slot_state: tuple[str, str | None, bool]) -> bool:
            return slot_state[0] in {"duty", "leave"}

        def overlap(a_start: int, a_end: int, b_start: int, b_end: int) -> int:
            return max(0, min(a_end, b_end) - max(a_start, b_start))

        morning = current_morning
        afternoon = current_afternoon

        if worked_minutes >= shift.full_day_minutes:
            if not is_protected(morning):
                morning = ("present", None, is_flagged)
            if not is_protected(afternoon):
                afternoon = ("present", None, is_flagged)
        elif worked_minutes >= shift.half_day_minutes:
            if in_minutes is not None and out_minutes is not None:
                eff_out = out_minutes if out_minutes > in_minutes else out_minutes + 1440
                ms, me = shift.morning_start_minutes, shift.morning_end_minutes
                as_, ae = shift.afternoon_start_minutes, shift.afternoon_end_minutes
                if me <= ms:
                    me += 1440
                if ae <= as_:
                    ae += 1440
                if as_ < shift.start_minutes:
                    as_ += 1440
                    ae += 1440
                morning_ov = overlap(in_minutes, eff_out, ms, me)
                afternoon_ov = overlap(in_minutes, eff_out, as_, ae)
                prefer_afternoon = afternoon_ov > morning_ov
            else:
                prefer_afternoon = in_minutes is not None and in_minutes >= shift.morning_end_minutes

            if prefer_afternoon:
                if not is_protected(morning):
                    morning = ("absent", None, False)
                if not is_protected(afternoon):
                    afternoon = ("present", None, is_flagged)
            else:
                if not is_protected(morning):
                    morning = ("present", None, is_flagged)
                if not is_protected(afternoon):
                    afternoon = ("absent", None, False)
        else:
            if not is_protected(morning):
                morning = ("absent", None, False)
            if not is_protected(afternoon):
                afternoon = ("absent", None, False)

        return morning, afternoon

    @staticmethod
    def classify_pre_cutoff_slots(
        in_minutes: int,
        out_minutes: int | None,
        worked_minutes: int,
        shift: AttendanceShiftScaleResponse,
        current_morning: tuple[str, str | None, bool],
        current_afternoon: tuple[str, str | None, bool],
        is_flagged: bool = False,
    ) -> tuple[tuple[str, str | None, bool], tuple[str, str | None, bool]]:
        def is_protected(slot_state: tuple[str, str | None, bool]) -> bool:
            return slot_state[0] in {"duty", "leave"}

        morning = current_morning
        afternoon = current_afternoon

        if out_minutes is None:
            if not is_protected(morning):
                morning = ("none", None, False)
            if not is_protected(afternoon):
                afternoon = ("none", None, False)
            return morning, afternoon

        morning_covered = (
            in_minutes <= shift.morning_start_minutes + shift.late_grace_minutes
            and out_minutes >= shift.morning_end_minutes
        )
        afternoon_covered = (
            in_minutes <= shift.afternoon_start_minutes + shift.late_grace_minutes
            and out_minutes >= shift.afternoon_end_minutes
        )
        if worked_minutes >= shift.full_day_minutes:
            morning_covered = True
            afternoon_covered = True

        if not is_protected(morning):
            morning = ("present", None, is_flagged) if morning_covered else ("none", None, False)
        if not is_protected(afternoon):
            afternoon = ("present", None, is_flagged) if afternoon_covered else ("none", None, False)

        return morning, afternoon

    @staticmethod
    def detect_punch_flags(
        in_minutes: int,
        out_minutes: int | None,
        shift: AttendanceShiftScaleResponse,
        morning_protected: bool = False,
        afternoon_protected: bool = False,
    ) -> list[tuple[str, str, str]]:
        """Detect per-session Late check-in and Early check-out flag requests."""
        flags: list[tuple[str, str, str]] = []

        if in_minutes < shift.morning_end_minutes:
            if not morning_protected and in_minutes > shift.morning_start_minutes + shift.late_grace_minutes:
                late_by = in_minutes - shift.morning_start_minutes
                flags.append(
                    (
                        "morning",
                        "Late check-in",
                        (
                            f"Late check-in at {format_clock(in_minutes)} "
                            f"({format_duration(late_by)} after {format_clock(shift.morning_start_minutes)}; grace {shift.late_grace_minutes} mins)"
                        ),
                    )
                )
        elif in_minutes >= shift.afternoon_start_minutes:
            if not afternoon_protected and in_minutes > shift.afternoon_start_minutes + shift.late_grace_minutes:
                late_by = in_minutes - shift.afternoon_start_minutes
                flags.append(
                    (
                        "afternoon",
                        "Late check-in",
                        (
                            f"Late check-in at {format_clock(in_minutes)} "
                            f"({format_duration(late_by)} after {format_clock(shift.afternoon_start_minutes)}; grace {shift.late_grace_minutes} mins)"
                        ),
                    )
                )

        if out_minutes is not None:
            if (
                not morning_protected
                and in_minutes < shift.morning_end_minutes
                and out_minutes < shift.morning_end_minutes
            ):
                early_by = shift.morning_end_minutes - out_minutes
                flags.append(
                    (
                        "morning",
                        "Early check-out",
                        (
                            f"Early check-out at {format_clock(out_minutes)} "
                            f"({format_duration(early_by)} before {format_clock(shift.morning_end_minutes)})"
                        ),
                    )
                )
            elif (
                not afternoon_protected
                and shift.afternoon_start_minutes < out_minutes < shift.afternoon_end_minutes
            ):
                early_by = shift.afternoon_end_minutes - out_minutes
                flags.append(
                    (
                        "afternoon",
                        "Early check-out",
                        (
                            f"Early check-out at {format_clock(out_minutes)} "
                            f"({format_duration(early_by)} before {format_clock(shift.afternoon_end_minutes)})"
                        ),
                    )
                )

        return flags

    @staticmethod
    def evaluate_slots_with_flags(
        in_minutes: int | None,
        out_minutes: int | None,
        worked_minutes: int,
        shift: AttendanceShiftScaleResponse,
        current_morning: tuple[str, str | None, bool],
        current_afternoon: tuple[str, str | None, bool],
        morning_flags: list[str],
        afternoon_flags: list[str],
        pre_cutoff: bool = False,
        is_past_day: bool = False,
        legacy_is_flagged: bool = False,
    ) -> tuple[tuple[str, str | None, bool], tuple[str, str | None, bool]]:
        def is_protected(slot_state: tuple[str, str | None, bool]) -> bool:
            return slot_state[0] in {"duty", "leave"}

        morning = current_morning
        afternoon = current_afternoon

        if in_minutes is not None and out_minutes is not None:
            if pre_cutoff:
                base_m, base_a = AttendanceService.classify_pre_cutoff_slots(
                    in_minutes=in_minutes,
                    out_minutes=out_minutes,
                    worked_minutes=worked_minutes,
                    shift=shift,
                    current_morning=current_morning,
                    current_afternoon=current_afternoon,
                    is_flagged=False,
                )
            else:
                base_m, base_a = AttendanceService.classify_punch_slots(
                    in_minutes=in_minutes,
                    worked_minutes=worked_minutes,
                    shift=shift,
                    current_morning=current_morning,
                    current_afternoon=current_afternoon,
                    is_flagged=False,
                    out_minutes=out_minutes,
                )

            morning_clean = (
                in_minutes <= shift.morning_start_minutes + shift.late_grace_minutes
                and out_minutes >= shift.morning_end_minutes
            ) or worked_minutes >= shift.full_day_minutes
            afternoon_clean = (
                in_minutes <= shift.afternoon_start_minutes + shift.late_grace_minutes
                and out_minutes >= shift.afternoon_end_minutes
            ) or worked_minutes >= shift.full_day_minutes
            no_flag_requests = not morning_flags and not afternoon_flags

            if not is_protected(morning):
                if "rejected" in morning_flags:
                    morning = ("absent", None, False)
                elif "pending" in morning_flags:
                    morning = ("present", None, True)
                elif "approved" in morning_flags:
                    morning = ("present", None, False)
                elif morning_clean:
                    morning = ("present", None, bool(legacy_is_flagged and no_flag_requests))
                elif base_m[0] == "present" and legacy_is_flagged and no_flag_requests:
                    morning = ("present", None, True)
                else:
                    morning = base_m

            if not is_protected(afternoon):
                if "rejected" in afternoon_flags:
                    afternoon = ("absent", None, False)
                elif "pending" in afternoon_flags:
                    afternoon = ("present", None, True)
                elif "approved" in afternoon_flags:
                    afternoon = ("present", None, False)
                elif afternoon_clean:
                    afternoon = ("present", None, bool(legacy_is_flagged and no_flag_requests))
                elif base_a[0] == "present" and legacy_is_flagged and no_flag_requests:
                    afternoon = ("present", None, True)
                else:
                    afternoon = base_a

            return morning, afternoon

        if not is_past_day:
            if not is_protected(morning):
                morning = ("absent", None, False) if "rejected" in morning_flags else ("none", None, False)
            if not is_protected(afternoon):
                afternoon = ("absent", None, False) if "rejected" in afternoon_flags else ("none", None, False)
            return morning, afternoon

        # Past day with check-in only (missed check-out)
        if not is_protected(morning):
            if "rejected" in morning_flags:
                morning = ("absent", None, False)
            elif "pending" in morning_flags:
                morning = ("present", None, True)
            elif "approved" in morning_flags:
                morning = ("present", None, False)
            elif morning[0] == "none":
                morning = ("present", None, legacy_is_flagged)
        if not is_protected(afternoon):
            if "rejected" in afternoon_flags:
                afternoon = ("absent", None, False)
            elif "pending" in afternoon_flags:
                afternoon = ("present", None, True)
            elif "approved" in afternoon_flags:
                afternoon = ("present", None, False)
            elif afternoon[0] == "none":
                afternoon = ("absent", None, False)
        return morning, afternoon

    async def list_attendance_employees(self) -> list[AttendanceEmployeeOptionResponse]:
        rows = await self.session.scalars(
            select(Employee)
            .where(Employee.status == 1, Employee.deleted_at.is_(None))
            .order_by(Employee.employee_name.asc(), Employee.employee_code.asc())
        )
        return [
            AttendanceEmployeeOptionResponse(
                id=emp.id,
                employee_code=emp.employee_code,
                employee_name=emp.employee_name or emp.display_name or emp.employee_code,
                work_location=emp.work_location,
                department=emp.department,
            )
            for emp in rows
        ]

    async def get_employee_or_404(self, employee_id: UUID) -> Employee:
        emp = await self.session.scalar(
            select(Employee).where(
                Employee.id == employee_id,
                Employee.status == 1,
                Employee.deleted_at.is_(None),
            )
        )
        if emp is None:
            raise NotFoundException("Employee", str(employee_id))
        return emp

    async def _get_or_create_record(
        self,
        employee_id: UUID,
        attendance_date: date,
        actor_id: UUID,
        for_update: bool = False,
    ) -> AttendanceRecord:
        stmt = select(AttendanceRecord).where(
            AttendanceRecord.employee_id == employee_id,
            AttendanceRecord.attendance_date == attendance_date,
            AttendanceRecord.deleted_at.is_(None),
        )
        if for_update:
            stmt = stmt.with_for_update()
        record = await self.session.scalar(stmt)
        if record is None:
            record = AttendanceRecord(
                employee_id=employee_id,
                attendance_date=attendance_date,
                morning_status="none",
                afternoon_status="none",
                created_by=actor_id,
                updated_by=actor_id,
            )
            self.session.add(record)
            await self.session.flush()
        return record

    @staticmethod
    def validate_checkin_before_shift_end(shift: AttendanceShiftScaleResponse, now: datetime) -> None:
        minute = now.hour * 60 + now.minute
        if shift.start_minutes < shift.end_minutes <= minute:
            raise AppException(f"Check-in closes at {format_clock(shift.end_minutes)}.", 400)

    @staticmethod
    def check_punch_window(
        windows: PunchWindows, record: AttendanceRecord | None, now: datetime,
    ) -> tuple[PunchSlot, bool]:
        minute = now.hour * 60 + now.minute
        if minute >= windows.auto_checkout:
            raise AppException(f"Check-in is closed for today after {format_clock(windows.auto_checkout)}.", 400)
        morning_leave = bool(record and record.morning_status == "leave" and not record.morning_pending)
        afternoon_leave = bool(record and record.afternoon_status == "leave" and not record.afternoon_pending)
        if morning_leave and afternoon_leave:
            raise AppException("A full day of leave is already approved for today.", 400)

        slot: PunchSlot
        if afternoon_leave:
            slot = "morning"
        elif morning_leave or minute >= windows.afternoon_checkin_from:
            slot = "afternoon"
        else:
            slot = "full"
        first, last = windows.checkin_window(slot)
        if minute < first:
            raise AppException(f"Check-in opens at {format_clock(first)}.", 400)
        return slot, minute > last

    def effective_checkout_opens_at(
        self, record: AttendanceRecord, shift: AttendanceShiftScaleResponse,
    ) -> datetime | None:
        opens_at = record.checkout_opens_at
        windows = shift.punch_windows
        if (
            opens_at and windows and record.punch_slot == "afternoon" and record.check_in_at
            and self.dt_to_local_minutes(record.check_in_at) > windows.afternoon_checkin_until
            and shift.end_minutes + 60 < windows.auto_checkout
        ):
            late_opens_at = self.local_date_minutes_to_utc(record.attendance_date, shift.end_minutes + 60)
            return max(record.check_in_at, min(opens_at, late_opens_at))
        return opens_at

    @staticmethod
    def set_window_slot_statuses(record: AttendanceRecord, status: str, pending: bool = False) -> None:
        for half in ("morning", "afternoon"):
            if getattr(record, f"{half}_status") in {"leave", "duty"}:
                continue
            worked_slot = record.punch_slot in {"full", half}
            setattr(record, f"{half}_status", status if worked_slot else "absent")
            setattr(record, f"{half}_label", None)
            setattr(record, f"{half}_pending", pending and worked_slot)

    async def window_flag_statuses(self, record: AttendanceRecord) -> list[str]:
        return list(await self.session.scalars(select(AttendanceRequest.status).where(
            AttendanceRequest.attendance_record_id == record.id,
            AttendanceRequest.request_type == "flag",
            AttendanceRequest.deleted_at.is_(None),
        )))

    def update_window_attendance(self, record: AttendanceRecord, flags: list[str]) -> None:
        late_pending = "pending" in flags
        late_rejected = "rejected" in flags
        if late_rejected and record.check_out_at is None:
            record.checkout_opens_at = record.checkout_closes_at = record.auto_checkout_at = None
        auto_closed = record.auto_checkout_at is not None and record.check_out_at == record.auto_checkout_at
        record.is_flagged = late_pending
        if late_pending or late_rejected or (auto_closed and not record.reg_pending):
            status = "absent"
        else:
            status = "present" if record.check_out_at else "none"
        self.set_window_slot_statuses(record, status, pending=late_pending or record.reg_pending)

    async def verify_employee_checkin(
        self,
        employee: Employee,
        payload: EmployeeCheckInVerifyRequest,
        client_ip: str | None,
    ) -> AttendanceVerifyResponse:
        location = await self._get_active_location(payload.location_id)
        if location.location_type == "client":
            raise AppException(
                "Client visits do not support direct geofence check-in; submit an On Duty request.",
                400,
            )
        now = self.now_local()
        shift = await self._resolve_shift_for_location(location.id, employee)
        result = await self.verify_location_punch(
            location.id,
            AttendanceVerifyRequest(latitude=payload.latitude, longitude=payload.longitude),
            client_ip=client_ip,
        )
        windows = shift.punch_windows
        if windows:
            result.morning_checkin_window = f"{format_clock(windows.morning_checkin_from)} – {format_clock(windows.morning_checkin_until)}"
            result.afternoon_checkin_window = f"{format_clock(windows.afternoon_checkin_from)} – {format_clock(windows.afternoon_checkin_until)}"
            record = await self.session.scalar(select(AttendanceRecord).where(
                AttendanceRecord.employee_id == employee.id,
                AttendanceRecord.attendance_date == now.date(),
                AttendanceRecord.deleted_at.is_(None),
            ))
        try:
            self.validate_checkin_before_shift_end(shift, now)
            if windows:
                _, result.late_reason_required = self.check_punch_window(windows, record, now)
        except AppException as exc:
            result.checkin_blocked_reason = exc.message
        return result

    async def check_in(
        self,
        employee: Employee,
        payload: EmployeeCheckInRequest,
        client_ip: str | None,
        actor_id: UUID,
        *,
        selfie: bytes,
    ) -> tuple[AttendanceWeeklySummaryResponse, list[UUID]]:
        now = self.now_local()
        today = now.date()
        now_min = now.hour * 60 + now.minute

        location = await self._get_active_location(payload.location_id)
        if location.location_type == "client":
            raise AppException(
                "Client visits do not support direct geofence check-in; submit an On Duty request.",
                400,
            )
        shift = await self._resolve_shift_for_location(location.id, employee)
        self.validate_checkin_before_shift_end(shift, now)
        verify_res = await self.verify_location_punch(
            location.id,
            AttendanceVerifyRequest(latitude=payload.latitude, longitude=payload.longitude),
            client_ip=client_ip,
        )
        if not verify_res.is_valid:
            reasons: list[str] = []
            if location.verification_mode in {"both", "either", "gps"} and not verify_res.gps_matched:
                if verify_res.distance_meters is not None:
                    reasons.append(f"GPS is {verify_res.distance_meters} m away (limit {location.radius_meters} m)")
                else:
                    reasons.append("GPS location is unavailable")
            if location.verification_mode in {"both", "either", "ip"} and not verify_res.ip_matched:
                reasons.append(f"IP {client_ip or 'unknown'} does not match office IP policy")
            detail = "; ".join(reasons) if reasons else "Location/IP verification failed"
            raise AppException(f"Check-in blocked: {detail}.", 403)

        profile_photo = employee.user.profile_image if employee.user else None
        await run_in_threadpool(
            verify_team_photo, profile_photo or employee.photo, employee.id, actor_id, selfie,
        )
        await self.session.scalar(select(Employee.id).where(Employee.id == employee.id).with_for_update())
        record = await self._get_or_create_record(employee.id, today, actor_id, for_update=True)
        windows = shift.punch_windows
        if record.check_in_at is not None:
            if (
                windows and record.check_out_at is None and not record.reg_pending
                and record.punch_slot in {"full", "morning", "afternoon"}
                and "rejected" in await self.window_flag_statuses(record)
            ):
                self.check_punch_window(windows, record, now)
                previous = record
                previous.deleted_at = now.astimezone(timezone.utc)
                previous.deleted_by = actor_id
                await self.session.flush()
                record = await self._get_or_create_record(employee.id, today, actor_id, for_update=True)
                for half in ("morning", "afternoon"):
                    if getattr(previous, f"{half}_status") in {"duty", "leave"}:
                        for field in ("status", "label", "pending"):
                            setattr(record, f"{half}_{field}", getattr(previous, f"{half}_{field}"))
            elif record.check_out_at is None:
                raise ConflictException("You are already checked in for today.")
            else:
                raise ConflictException(
                    "Attendance for today is already completed. Submit a Regularization request if you need changes."
                )

        late = False
        if windows:
            slot, late = self.check_punch_window(windows, record, now)
            if late and not payload.late_reason:
                raise AppException("Enter a reason for checking in after the allowed hours.", 400)
            opens, closes = windows.checkout_window(
                slot, now_min, shift.start_minutes, shift.end_minutes, shift.morning_end_minutes,
                shift.afternoon_start_minutes, shift.half_day_minutes, shift.full_day_minutes,
            )
            record.punch_slot = slot
            record.checkout_opens_at = self.local_date_minutes_to_utc(today, opens)
            # Preserve the exact check-in time for the promised worked duration.
            if (slot == "full" and now_min >= shift.start_minutes and opens == now_min + shift.full_day_minutes
                or slot == "afternoon" and now_min >= shift.afternoon_start_minutes):
                record.checkout_opens_at += timedelta(seconds=now.second, microseconds=now.microsecond)
            record.checkout_closes_at = self.local_date_minutes_to_utc(today, closes)
            record.auto_checkout_at = self.local_date_minutes_to_utc(today, windows.auto_checkout)
            if late and (record.checkout_opens_at >= record.auto_checkout_at or now_min >= closes):
                # A late arrival without enough time left can record an actual
                # check-out before the cutoff. The late punch still needs approval.
                record.checkout_opens_at = now.astimezone(timezone.utc)
                record.checkout_closes_at = record.auto_checkout_at
            elif record.checkout_opens_at < now:
                record.checkout_opens_at = now.astimezone(timezone.utc)
            record.check_in_at = now.astimezone(timezone.utc)
            record.checkout_opens_at = self.effective_checkout_opens_at(record, shift)
            self.set_window_slot_statuses(record, "absent" if late else "none", pending=late)

        morning_covered_by_approved = (
            record.morning_status in {"duty", "leave"} and not record.morning_pending
        )
        afternoon_covered_by_approved = (
            record.afternoon_status in {"duty", "leave"} and not record.afternoon_pending
        )
        detected_flags = [] if windows else self.detect_punch_flags(
            in_minutes=now_min,
            out_minutes=None,
            shift=shift,
            morning_protected=morning_covered_by_approved,
            afternoon_protected=afternoon_covered_by_approved,
        )
        if windows and late:
            _, last = windows.checkin_window(slot)
            detected_flags.append((
                slot, "Late check-in",
                f"Checked in at {format_clock(now_min)} after the {format_clock(last)} check-in deadline.",
            ))
        is_flagged = bool(detected_flags)
        flag_reason = " · ".join(reason for _, _, reason in detected_flags) if detected_flags else None

        record.location_id = location.id
        record.location_name = location.name
        record.check_in_at = now.astimezone(timezone.utc)
        record.check_in_note = payload.note
        record.check_in_latitude = payload.latitude
        record.check_in_longitude = payload.longitude
        record.check_in_ip = client_ip
        record.check_in_distance_meters = verify_res.distance_meters
        record.is_flagged = is_flagged
        record.flag_reason = flag_reason
        record.updated_by = actor_id
        await self.session.flush()

        new_flags = [
            AttendanceRequest(
                employee_id=employee.id,
                request_type="flag",
                request_date=today,
                slot=slot,
                leave_key=None,
                location_id=location.id,
                detail_label=detail_label,
                reason=payload.late_reason if late else payload.note,
                detail_summary=reason,
                attendance_record_id=record.id,
                status="pending",
                created_by=actor_id,
                updated_by=actor_id,
            )
            for slot, detail_label, reason in detected_flags
        ]
        if new_flags:
            self.session.add_all(new_flags)
            await self.session.flush()

        return await self.get_weekly_summary(employee, today), [flag.id for flag in new_flags]

    async def check_out(
        self,
        employee: Employee,
        payload: EmployeeCheckOutRequest,
        actor_id: UUID,
        *,
        selfie: bytes,
    ) -> tuple[AttendanceWeeklySummaryResponse, list[UUID]]:
        now = self.now_local()
        today = now.date()
        now_min = now.hour * 60 + now.minute

        record = await self.session.scalar(
            select(AttendanceRecord)
            .where(
                AttendanceRecord.employee_id == employee.id,
                AttendanceRecord.attendance_date == today,
                AttendanceRecord.deleted_at.is_(None),
            )
            .with_for_update()
        )
        if record is None or record.check_in_at is None or record.check_out_at is not None:
            raise AppException("No active check-in found for today.", 400)
        if record.punch_slot in {"full", "morning", "afternoon"} and "rejected" in await self.window_flag_statuses(record):
            raise AppException("The late check-in was rejected. No check-out is required.", 400)
        out_utc = now.astimezone(timezone.utc)
        shift = await self._resolve_shift_for_location(record.location_id, employee)
        opens_at = self.effective_checkout_opens_at(record, shift)
        if opens_at and out_utc < opens_at:
            raise AppException(f"Check-out opens at {format_clock(self.dt_to_local_minutes(opens_at))}.", 400)
        if (record.auto_checkout_at and out_utc >= record.auto_checkout_at) or (
            record.checkout_closes_at and out_utc >= record.checkout_closes_at + timedelta(minutes=1)
        ):
            raise AppException("The manual check-out window has closed.", 400)

        profile_photo = employee.user.profile_image if employee.user else None
        await run_in_threadpool(
            verify_team_photo, profile_photo or employee.photo, employee.id, actor_id, selfie,
        )
        if record.punch_slot:
            record.check_out_at = out_utc
            record.check_out_note = payload.note
            record.worked_minutes = round((out_utc - record.check_in_at).total_seconds() / 60)
            record.updated_by = actor_id
            self.update_window_attendance(record, await self.window_flag_statuses(record))
            await self.session.flush()
            return await self.get_weekly_summary(employee, today), []

        worked_minutes = max(0, round((out_utc - record.check_in_at).total_seconds() / 60))
        in_minutes = self.dt_to_local_minutes(record.check_in_at)
        out_minutes = self.dt_to_local_minutes(out_utc)

        morning_protected = record.morning_status in {"duty", "leave"} and not record.morning_pending
        afternoon_protected = record.afternoon_status in {"duty", "leave"} and not record.afternoon_pending

        existing_flags = list(
            await self.session.scalars(
                select(AttendanceRequest).where(
                    AttendanceRequest.attendance_record_id == record.id,
                    AttendanceRequest.request_type == "flag",
                    AttendanceRequest.deleted_at.is_(None),
                )
            )
        )
        existing_keys = {(fl.slot, fl.detail_label) for fl in existing_flags}
        new_flags: list[AttendanceRequest] = []
        detected_flags = self.detect_punch_flags(
            in_minutes=in_minutes,
            out_minutes=out_minutes,
            shift=shift,
            morning_protected=morning_protected,
            afternoon_protected=afternoon_protected,
        )
        for slot, detail_label, reason in detected_flags:
            if (slot, detail_label) in existing_keys:
                continue
            new_flag = AttendanceRequest(
                employee_id=employee.id,
                request_type="flag",
                request_date=today,
                slot=slot,
                leave_key=None,
                location_id=record.location_id,
                detail_label=detail_label,
                reason=payload.note,
                detail_summary=reason,
                attendance_record_id=record.id,
                status="pending",
                created_by=actor_id,
                updated_by=actor_id,
            )
            self.session.add(new_flag)
            existing_flags.append(new_flag)
            new_flags.append(new_flag)
            existing_keys.add((slot, detail_label))

        if existing_flags:
            await self.session.flush()

        morning_flags = [fl.status for fl in existing_flags if fl.slot in {"morning", "full"}]
        afternoon_flags = [fl.status for fl in existing_flags if fl.slot in {"afternoon", "full"}]
        still_flagged = any(fl.status == "pending" for fl in existing_flags)
        summaries = [fl.detail_summary for fl in existing_flags if fl.detail_summary]

        morning, afternoon = self.evaluate_slots_with_flags(
            in_minutes=in_minutes,
            out_minutes=out_minutes,
            worked_minutes=worked_minutes,
            shift=shift,
            current_morning=(record.morning_status, record.morning_label, record.morning_pending),
            current_afternoon=(record.afternoon_status, record.afternoon_label, record.afternoon_pending),
            morning_flags=morning_flags,
            afternoon_flags=afternoon_flags,
            pre_cutoff=now_min < shift.auto_absent_minutes,
            is_past_day=False,
            legacy_is_flagged=record.is_flagged,
        )

        record.check_out_at = out_utc
        record.check_out_note = payload.note
        record.worked_minutes = worked_minutes
        record.morning_status, record.morning_label, record.morning_pending = morning
        record.afternoon_status, record.afternoon_label, record.afternoon_pending = afternoon
        record.is_flagged = still_flagged
        record.flag_reason = " · ".join(summaries) if summaries else record.flag_reason
        record.updated_by = actor_id
        await self.session.flush()

        return await self.get_weekly_summary(employee, today), [flag.id for flag in new_flags]

    async def close_expired_punches(self) -> list[UUID]:
        records = await self.session.scalars(
            select(AttendanceRecord).where(
                AttendanceRecord.check_in_at.is_not(None),
                AttendanceRecord.check_out_at.is_(None),
                AttendanceRecord.auto_checkout_at <= _utcnow(),
                AttendanceRecord.deleted_at.is_(None),
                ~select(AttendanceRequest.id).where(
                    AttendanceRequest.attendance_record_id == AttendanceRecord.id,
                    AttendanceRequest.request_type == "flag",
                    AttendanceRequest.detail_label == "Late check-in",
                    AttendanceRequest.status == "rejected",
                    AttendanceRequest.deleted_at.is_(None),
                ).exists(),
            ).order_by(AttendanceRecord.auto_checkout_at, AttendanceRecord.id)
            .limit(100).with_for_update(skip_locked=True)
        )
        created = []
        for record in records:
            record.check_out_at = record.auto_checkout_at
            record.check_out_note = "Automatically checked out"
            record.reg_pending = True
            self.update_window_attendance(record, await self.window_flag_statuses(record))
            pending_request = await self.session.scalar(select(AttendanceRequest.id).where(
                AttendanceRequest.attendance_record_id == record.id,
                AttendanceRequest.request_type == "reg",
                AttendanceRequest.status == "pending",
                AttendanceRequest.deleted_at.is_(None),
            ).limit(1))
            if pending_request:
                continue
            request = AttendanceRequest(
                employee_id=record.employee_id, request_type="reg",
                request_date=record.attendance_date, slot=record.punch_slot or "full",
                location_id=record.location_id, attendance_record_id=record.id,
                detail_label="Missed manual check-out",
                detail_summary=(
                    f"Automatically checked out at {format_clock(self.dt_to_local_minutes(record.check_out_at))}."
                    " Review the suggested punch times."
                ),
                requested_in_minutes=self.dt_to_local_minutes(record.check_in_at),
                requested_out_minutes=self.dt_to_local_minutes(min(
                    max(record.checkout_opens_at, record.check_in_at + timedelta(minutes=1)),
                    record.check_out_at,
                )),
                status="pending",
            )
            self.session.add(request)
            created.append(request)
        await self.session.flush()
        return [request.id for request in created]

    async def record_admin_attendance(self, payload: AdminAttendanceRequest, actor_id: UUID) -> None:
        employee = await self.get_employee_or_404(payload.employee_id)
        if payload.attendance_date > self.now_local().date():
            raise AppException("Attendance can only be recorded for today or a past date.", 400)
        if employee.date_of_joining and payload.attendance_date < employee.date_of_joining:
            raise AppException("Attendance cannot be recorded before the joining date.", 400)
        await self.session.scalar(select(Employee.id).where(Employee.id == employee.id).with_for_update())
        record = await self._get_or_create_record(employee.id, payload.attendance_date, actor_id, for_update=True)
        pending = await self.session.scalars(select(AttendanceRequest).where(
            AttendanceRequest.employee_id == employee.id,
            AttendanceRequest.request_date == payload.attendance_date,
            AttendanceRequest.request_type.in_(("reg", "flag")),
            AttendanceRequest.status == "pending",
            AttendanceRequest.deleted_at.is_(None),
        ).order_by(AttendanceRequest.id).with_for_update())
        shift = await self._resolve_shift_for_location(record.location_id, employee)
        in_m, out_m = parse_hhmm(payload.check_in_time), parse_hhmm(payload.check_out_time)
        record.check_in_at = self.local_date_minutes_to_utc(payload.attendance_date, in_m)
        record.check_out_at = self.local_date_minutes_to_utc(payload.attendance_date, out_m)
        record.check_out_note = payload.note
        record.worked_minutes = out_m - in_m
        record.reg_pending = False
        record.is_flagged = False
        record.flag_reason = None
        record.punch_slot = "manual"
        record.checkout_opens_at = record.checkout_closes_at = record.auto_checkout_at = None
        record.updated_by = actor_id
        morning, afternoon = self.classify_punch_slots(
            in_minutes=in_m, out_minutes=out_m, worked_minutes=record.worked_minutes, shift=shift,
            current_morning=(record.morning_status, record.morning_label, record.morning_pending),
            current_afternoon=(record.afternoon_status, record.afternoon_label, record.afternoon_pending),
        )
        record.morning_status, record.morning_label, record.morning_pending = morning
        record.afternoon_status, record.afternoon_label, record.afternoon_pending = afternoon
        for request in pending:
            request.status = "rejected"
            request.reviewed_by = request.updated_by = actor_id
            request.reviewed_at = _utcnow()
            request.review_note = "Superseded by attendance recorded by Super Admin."
        await self.session.flush()

    async def get_employee_leave_usage(
        self,
        employee_id: UUID,
        year: int,
        month: int,
        *,
        through_month: int = 12,
    ) -> tuple[
        LeaveUsageBucketResponse,
        LeaveUsageBucketResponse,
        LeaveUsageBucketResponse,
        LeaveUsageBucketResponse,
    ]:
        year_end = date(year, 12, 31) if through_month == 12 else date(year, through_month + 1, 1) - timedelta(days=1)
        rows = list(
            await self.session.scalars(
                select(AttendanceRequest).where(
                    AttendanceRequest.employee_id == employee_id,
                    AttendanceRequest.request_type.in_(["duty", "leave"]),
                    AttendanceRequest.status.in_(["approved", "pending"]),
                    AttendanceRequest.request_date >= date(year, 1, 1),
                    AttendanceRequest.request_date <= year_end,
                    AttendanceRequest.deleted_at.is_(None),
                )
            )
        )
        y_used = dict.fromkeys(LEAVE_LABELS, 0.0)
        y_pend = y_used.copy()
        m_used = y_used.copy()
        m_pend = y_used.copy()

        for req in rows:
            key = req.leave_key
            if key not in y_used:
                continue
            amt = 1.0 if req.slot == "full" else 0.5
            if req.status == "approved":
                y_used[key] += amt
                if req.request_date.month == month:
                    m_used[key] += amt
            else:
                y_pend[key] += amt
                if req.request_date.month == month:
                    m_pend[key] += amt

        for outcome in await unpaid_leave_outcomes(self, employee_id, year, include_pending=True):
            if outcome.day > year_end:
                continue
            amount = len(outcome.slots) / 2
            request = outcome.request
            if request is None:
                y_used["lwp"] += amount
                if outcome.day.month == month:
                    m_used["lwp"] += amount
            elif request.leave_key == "casual":
                annual, monthly = (y_used, m_used) if request.status == "approved" else (y_pend, m_pend)
                annual["casual"] -= amount
                annual["lwp"] += amount
                if outcome.day.month == month:
                    monthly["casual"] -= amount
                    monthly["lwp"] += amount

        for outcome in await sick_leave_outcomes(self, employee_id, year):
            if outcome.awaiting_document or outcome.request.request_date > year_end:
                continue
            days = len(outcome.loss_slots) / 2
            y_used["sick"] -= days
            y_used["lwp"] += days
            if outcome.request.request_date.month == month:
                m_used["sick"] -= days
                m_used["lwp"] += days

        return (
            LeaveUsageBucketResponse(**y_used),
            LeaveUsageBucketResponse(**y_pend),
            LeaveUsageBucketResponse(**m_used),
            LeaveUsageBucketResponse(**m_pend),
        )

    async def get_earned_leave_credit(self, employee: Employee, year: int) -> float:
        previous_year = year - 1
        joined = employee.date_of_joining
        if joined is None or joined.year > previous_year:
            return 0
        today = self.now_local().date()
        completed_months = 12 if previous_year < today.year else today.month - 1 if previous_year == today.year else 0
        first_month = joined.month if joined.year == previous_year else 1
        if completed_months < first_month:
            return 0
        used, pending, _, _ = await self.get_employee_leave_usage(
            employee.id, previous_year, completed_months, through_month=completed_months,
        )
        allowance = (completed_months - first_month + 1) * CASUAL_DAYS_PER_MONTH
        return max(0, allowance - used.casual - pending.casual)

    async def create_employee_requests(
        self,
        employee: Employee,
        payload: EmployeeAttendanceRequestCreate,
        actor_id: UUID,
    ) -> list[AttendanceRequestItemResponse]:
        start = payload.request_date
        end = payload.request_end_date or start
        if start == end:
            return [await self.create_employee_request(employee, payload, actor_id)]

        today = self.now_local().date()
        if payload.request_type == "reg" and end > today:
            raise AppException("Regularization can only be requested for today or past dates.", 400)
        if payload.request_type != "reg" and start < today:
            raise AppException("On Duty and Leave requests can only be submitted for today or upcoming dates.", 400)
        if employee.date_of_joining and start < employee.date_of_joining:
            raise AppException("Cannot submit an attendance request before your joining date.", 400)

        employee_office_id = await self._resolve_employee_office_id(employee)
        holidays = set(await self.session.scalars(
            select(AttendanceHoliday.holiday_date).where(
                AttendanceHoliday.holiday_date.between(start, end),
                AttendanceHoliday.deleted_at.is_(None),
                or_(AttendanceHoliday.location_id.is_(None), AttendanceHoliday.location_id == employee_office_id),
            )
        ))
        office = await self.session.get(AttendanceLocation, employee_office_id) if employee_office_id else None

        # All dates share one transaction so a failed date rolls back the whole range.
        requests: list[AttendanceRequestItemResponse] = []
        for offset in range((end - start).days + 1):
            day = start + timedelta(days=offset)
            ordinal = _saturday_ordinal(day)
            recurring = bool(office and ordinal in (office.saturday_holiday_weeks or []))
            if day.weekday() == 6 or recurring or day in holidays:
                continue
            single_day = payload.model_copy(update={"request_date": day, "request_end_date": None})
            requests.append(await self.create_employee_request(employee, single_day, actor_id))

        if not requests:
            raise AppException("Select a date range with at least one working day.", 400)
        return requests

    async def create_employee_request(
        self,
        employee: Employee,
        payload: EmployeeAttendanceRequestCreate,
        actor_id: UUID,
    ) -> AttendanceRequestItemResponse:
        now = self.now_local()
        today = now.date()
        req_date = payload.request_date

        if employee.date_of_joining and req_date < employee.date_of_joining:
            raise AppException("Cannot submit an attendance request before your joining date.", 400)

        office_id = await self._resolve_employee_office_id(employee)
        office = await self.session.get(AttendanceLocation, office_id) if office_id else None
        holiday = await self.session.scalar(
            select(AttendanceHoliday).where(
                AttendanceHoliday.holiday_date == req_date,
                AttendanceHoliday.deleted_at.is_(None),
                or_(AttendanceHoliday.location_id.is_(None), AttendanceHoliday.location_id == office_id),
            )
        )
        ordinal = _saturday_ordinal(req_date)
        if req_date.weekday() == 6 or (office and ordinal in (office.saturday_holiday_weeks or [])):
            raise AppException("Attendance requests are not available on a weekly off or holiday.", 400)
        is_weekend = req_date.weekday() == 6

        # Keep this lock until commit so requests from other submissions cannot
        # change balances or overlap records while this range is being validated.
        await self.session.scalar(select(Employee.id).where(Employee.id == employee.id).with_for_update())

        if payload.request_type in {"duty", "leave"}:
            if req_date < today:
                raise AppException(
                    "On Duty and Leave requests can only be submitted for today or upcoming dates. Use Regularization for past days.",
                    400,
                )
            if holiday is not None:
                raise AppException(f"{req_date.isoformat()} is already a paid holiday ({holiday.name}).", 400)
            if is_weekend:
                raise AppException(f"{req_date.isoformat()} is a weekly off.", 400)

            leave_key = "duty" if payload.request_type == "duty" else payload.leave_key
            assert leave_key is not None
            amt = 1.0 if payload.slot == "full" else 0.5

            if leave_key == "casual" and req_date == today:
                raise AppException("Request Casual Leave at least one day in advance.", 400)
            label_title = self._leave_label(leave_key)
            if leave_key not in eligible_leave_types(employee.gender, employee.date_of_joining, today):
                eligibility_date = one_year_eligibility_date(employee.date_of_joining)
                if leave_key in LEAVE_TYPES_REQUIRING_ONE_YEAR and (eligibility_date is None or today < eligibility_date):
                    raise AppException(f"{label_title} is available after one year of employment.", 400)
                raise AppException("This leave type is unavailable for your employee profile.", 400)

            if leave_key in {"casual", "sick"}:
                other_type = "sick" if leave_key == "casual" else "casual"
                adjacent = await self.session.scalar(
                    select(AttendanceRequest.id).where(
                        AttendanceRequest.employee_id == employee.id,
                        AttendanceRequest.request_type == "leave",
                        AttendanceRequest.leave_key == other_type,
                        AttendanceRequest.status.in_(("pending", "approved")),
                        AttendanceRequest.deleted_at.is_(None),
                        AttendanceRequest.request_date.between(
                            req_date - timedelta(days=1), req_date + timedelta(days=1),
                        ),
                    ).limit(1)
                )
                if adjacent is not None:
                    raise ConflictException("Casual Leave and Medical Leave cannot be taken on the same or consecutive dates.")

            if leave_key == "lwp":
                _, _, used, pending = await self.get_employee_leave_usage(employee.id, req_date.year, req_date.month)
                if used.casual + pending.casual < CASUAL_DAYS_PER_MONTH:
                    raise AppException("Leave Without Pay is available once the month's Casual Leave balance is exhausted.", 400)
            if leave_key == "sick":
                available = await medical_available_days(
                    self, employee.id, one_year_eligibility_date(employee.date_of_joining), req_date,
                )
                if amt > available:
                    raise AppException(f"Insufficient Medical Leave balance ({available:g} day(s) available).", 400)
            if leave_key not in {"casual", "lwp", "sick"}:
                yearly_pol = await self.get_yearly_leave_policy(req_date.year)
                monthly_pol = await self.get_monthly_leave_policy(req_date.year, req_date.month)
                y_used, y_pend, m_used, m_pend = await self.get_employee_leave_usage(
                    employee.id, req_date.year, req_date.month,
                )
                policy_key = {"duty": "on_duty_days", "priv": "privilege_leave_days"}.get(
                    leave_key, f"{leave_key}_leave_days",
                )
                y_cap = getattr(yearly_pol, policy_key)
                if leave_key == "priv":
                    y_cap = min(y_cap, await self.get_earned_leave_credit(employee, req_date.year))
                m_cap = getattr(monthly_pol, f"max_{policy_key}")
                y_taken = getattr(y_used, leave_key) + getattr(y_pend, leave_key)
                m_taken = getattr(m_used, leave_key) + getattr(m_pend, leave_key)
                if y_taken + amt > y_cap:
                    remaining = max(0.0, y_cap - y_taken)
                    raise AppException(
                        f"Insufficient {label_title} balance for {req_date.year} ({remaining:g} day(s) left).",
                        400,
                    )
                if m_taken + amt > m_cap:
                    raise AppException(
                        f"{label_title} is limited to {m_cap:g} day(s) in {req_date.strftime('%b %Y')}.",
                        400,
                    )

            existing_reqs = list(
                await self.session.scalars(
                    select(AttendanceRequest).where(
                        AttendanceRequest.employee_id == employee.id,
                        AttendanceRequest.request_date == req_date,
                        AttendanceRequest.request_type.in_(["duty", "leave"]),
                        AttendanceRequest.status.in_(["pending", "approved"]),
                        AttendanceRequest.deleted_at.is_(None),
                    )
                )
            )
            requested_slots = {"morning", "afternoon"} if payload.slot == "full" else {payload.slot}
            for existing in existing_reqs:
                covered = {"morning", "afternoon"} if existing.slot == "full" else {existing.slot}
                if requested_slots & covered:
                    raise ConflictException(
                        f"Selected slot on {req_date.isoformat()} already has a {existing.status} {existing.detail_label} request."
                    )

            detail_label = label_title
            if payload.request_type == "duty":
                if payload.location_id is not None:
                    loc = await self._get_active_location(payload.location_id)
                    detail_label = loc.name
                else:
                    detail_label = payload.site_name or "Client visit"
                detail_summary = f"On Duty · {detail_label}" + (f" · {payload.reason}" if payload.reason else "")
            else:
                detail_summary = f"{label_title} · {self._slot_display(payload.slot)}" + (
                    f" · {payload.reason}" if payload.reason else ""
                )

            record = await self._get_or_create_record(employee.id, req_date, actor_id, for_update=True)
            if "morning" in requested_slots:
                record.morning_status = payload.request_type
                record.morning_label = detail_label
                record.morning_pending = True
            if "afternoon" in requested_slots:
                record.afternoon_status = payload.request_type
                record.afternoon_label = detail_label
                record.afternoon_pending = True
            record.updated_by = actor_id

            req = AttendanceRequest(
                employee_id=employee.id,
                request_type=payload.request_type,
                request_date=req_date,
                slot=payload.slot,
                leave_key=leave_key,
                sick_document_required=leave_key == "sick",
                location_id=payload.location_id,
                detail_label=detail_label,
                reason=payload.reason,
                detail_summary=detail_summary,
                attendance_record_id=record.id,
                status="pending",
                created_by=actor_id,
                updated_by=actor_id,
            )
            self.session.add(req)
            await self.session.flush()
            return self._serialize_request(req, employee)

        # Regularization
        if req_date > today:
            raise AppException("Regularization can only be requested for today or past dates.", 400)
        if holiday is not None or is_weekend:
            raise AppException("Cannot regularize a weekend or paid holiday.", 400)

        existing_reg = await self.session.scalar(
            select(AttendanceRequest.id).where(
                AttendanceRequest.employee_id == employee.id,
                AttendanceRequest.request_date == req_date,
                AttendanceRequest.request_type == "reg",
                AttendanceRequest.status == "pending",
                AttendanceRequest.deleted_at.is_(None),
            )
        )
        if existing_reg is not None:
            raise ConflictException("A regularization request is already pending for this date.")

        in_m = parse_hhmm(payload.check_in_time or "09:00")
        out_m = parse_hhmm(payload.check_out_time or "18:00")
        detail_summary = f"Regularization · {format_clock(in_m)} to {format_clock(out_m)}" + (
            f" · {payload.reason}" if payload.reason else ""
        )

        record = await self._get_or_create_record(employee.id, req_date, actor_id, for_update=True)
        record.reg_pending = True
        record.updated_by = actor_id

        req = AttendanceRequest(
            employee_id=employee.id,
            request_type="reg",
            request_date=req_date,
            slot="full",
            leave_key=None,
            location_id=None,
            detail_label="Regularization",
            reason=payload.reason,
            detail_summary=detail_summary,
            requested_in_minutes=in_m,
            requested_out_minutes=out_m,
            attendance_record_id=record.id,
            status="pending",
            created_by=actor_id,
            updated_by=actor_id,
        )
        self.session.add(req)
        await self.session.flush()
        return self._serialize_request(req, employee, record)

    def _serialize_request(
        self,
        req: AttendanceRequest,
        emp: Employee,
        record: AttendanceRecord | None = None,
    ) -> AttendanceRequestItemResponse:
        return AttendanceRequestItemResponse(
            id=req.id,
            employee_id=emp.id,
            employee_name=emp.employee_name or emp.display_name or emp.employee_code,
            employee_code=emp.employee_code,
            department=emp.department,
            request_type=req.request_type,
            request_date=req.request_date,
            slot=req.slot,
            slot_display=self._slot_display(req.slot),
            leave_key=req.leave_key,
            detail_label=self._leave_label(req.leave_key) if req.leave_key in {"priv", "sick"} else req.detail_label,
            reason=req.reason,
            detail_summary=req.detail_summary,
            location_name=record.location_name if record is not None else None,
            check_in_note=record.check_in_note if record is not None else None,
            check_out_note=record.check_out_note if record is not None else None,
            requested_in_minutes=req.requested_in_minutes,
            requested_out_minutes=req.requested_out_minutes,
            status=req.status,
            review_note=req.review_note,
            reviewed_at=req.reviewed_at,
            created_at=req.created_at,
        )

    async def list_approvals(
        self,
        *,
        reviewer_id: UUID,
        search: str | None = None,
        request_type: str = "all",
        status: str = "pending",
        sort_by: str = "date",
        sort_dir: str = "asc",
        page: int = 1,
        per_page: int = 10,
    ) -> AttendanceApprovalListResponse:
        base_stmt = (
            select(AttendanceRequest, Employee)
            .join(Employee, AttendanceRequest.employee_id == Employee.id)
            .where(
                AttendanceRequest.deleted_at.is_(None),
                Employee.deleted_at.is_(None),
                Employee.user_id.is_distinct_from(reviewer_id),
            )
        )
        if status != "all":
            base_stmt = base_stmt.where(AttendanceRequest.status == status)
        if request_type != "all":
            base_stmt = base_stmt.where(AttendanceRequest.request_type == request_type)
        if search and search.strip():
            pat = f"%{search.strip()}%"
            base_stmt = base_stmt.where(
                or_(
                    Employee.employee_name.ilike(pat),
                    Employee.employee_code.ilike(pat),
                    AttendanceRequest.detail_summary.ilike(pat),
                    AttendanceRequest.detail_label.ilike(pat),
                    AttendanceRequest.reason.ilike(pat),
                )
            )

        sort_col_map = {
            "who": Employee.employee_name,
            "type": AttendanceRequest.request_type,
            "date": AttendanceRequest.request_date,
            "slot": AttendanceRequest.slot,
            "created": AttendanceRequest.created_at,
        }
        sort_col = sort_col_map.get(sort_by, AttendanceRequest.request_date)
        order_expr = sort_col.desc() if sort_dir == "desc" else sort_col.asc()

        total = int(
            await self.session.scalar(
                select(func.count()).select_from(base_stmt.subquery())
            )
            or 0
        )
        pending_count = int(
            await self.session.scalar(
                select(func.count(AttendanceRequest.id))
                .join(Employee, AttendanceRequest.employee_id == Employee.id)
                .where(
                    AttendanceRequest.status == "pending",
                    AttendanceRequest.deleted_at.is_(None),
                    Employee.deleted_at.is_(None),
                    Employee.user_id.is_distinct_from(reviewer_id),
                )
            )
            or 0
        )

        rows = (
            await self.session.execute(
                base_stmt.order_by(order_expr, AttendanceRequest.created_at.desc())
                .offset((page - 1) * per_page)
                .limit(per_page)
            )
        ).all()

        rec_ids = [req.attendance_record_id for req, _ in rows if req.attendance_record_id is not None]
        rec_map: dict[UUID, AttendanceRecord] = {}
        if rec_ids:
            rec_rows = await self.session.scalars(
                select(AttendanceRecord).where(
                    AttendanceRecord.id.in_(rec_ids),
                    AttendanceRecord.deleted_at.is_(None),
                )
            )
            rec_map = {rec.id: rec for rec in rec_rows}

        return AttendanceApprovalListResponse(
            items=[
                self._serialize_request(
                    req,
                    emp,
                    rec_map.get(req.attendance_record_id) if req.attendance_record_id else None,
                )
                for req, emp in rows
            ],
            total=total,
            page=page,
            per_page=per_page,
            pending_count=pending_count,
        )

    async def decide_request(
        self,
        request_id: UUID,
        decision: str,
        review_note: str | None,
        actor_id: UUID,
        *,
        punch_times: tuple[int, int] | None = None,
    ) -> AttendanceRequestItemResponse:
        request_query = select(AttendanceRequest).where(
            AttendanceRequest.id == request_id,
            AttendanceRequest.deleted_at.is_(None),
        )
        req = await self.session.scalar(request_query)
        if req is None:
            raise NotFoundException("Attendance request", str(request_id))
        if req.status != "pending":
            raise ConflictException(f"Request has already been {req.status}.")

        employee = await self.get_employee_or_404(req.employee_id)
        if employee.user_id == actor_id:
            raise AppException("You cannot review your own attendance request.", 403)
        today = self.now_local().date()
        approved = decision == "approved"

        record = await self._get_or_create_record(employee.id, req.request_date, actor_id, for_update=True)
        # Lock the attendance record before locking its request. Manual edits
        # and automatic check-outs use the same order.
        req = await self.session.scalar(request_query.with_for_update().execution_options(populate_existing=True))
        if req is None:
            raise NotFoundException("Attendance request", str(request_id))
        if req.status != "pending":
            raise ConflictException(f"Request has already been {req.status}.")
        if punch_times and (req.request_type != "reg" or not approved):
            raise AppException("Punch times can only be corrected when approving regularization.", 400)
        times_changed = bool(punch_times and punch_times != (req.requested_in_minutes, req.requested_out_minutes))
        if punch_times:
            req.requested_in_minutes, req.requested_out_minutes = punch_times
        shift = await self._resolve_shift_for_location(record.location_id, employee)

        if req.request_type in {"duty", "leave"}:
            covered = {"morning", "afternoon"} if req.slot == "full" else {req.slot}
            if approved:
                if "morning" in covered:
                    record.morning_status = req.request_type
                    record.morning_label = req.detail_label
                    record.morning_pending = False
                if "afternoon" in covered:
                    record.afternoon_status = req.request_type
                    record.afternoon_label = req.detail_label
                    record.afternoon_pending = False
            else:
                has_punch = record.check_in_at is not None and record.check_out_at is not None
                if has_punch and record.punch_slot in {"full", "morning", "afternoon"}:
                    for half in covered:
                        setattr(record, f"{half}_status", "none")
                        setattr(record, f"{half}_label", None)
                        setattr(record, f"{half}_pending", False)
                    self.update_window_attendance(record, await self.window_flag_statuses(record))
                elif has_punch:
                    in_m = self.dt_to_local_minutes(record.check_in_at)  # type: ignore[arg-type]
                    out_m = self.dt_to_local_minutes(record.check_out_at)  # type: ignore[arg-type]
                    m_restored, a_restored = self.classify_punch_slots(
                        in_minutes=in_m,
                        worked_minutes=record.worked_minutes,
                        shift=shift,
                        current_morning=(
                            ("none", None, False) if "morning" in covered else (record.morning_status, record.morning_label, record.morning_pending)
                        ),
                        current_afternoon=(
                            ("none", None, False) if "afternoon" in covered else (record.afternoon_status, record.afternoon_label, record.afternoon_pending)
                        ),
                        is_flagged=record.is_flagged,
                        out_minutes=out_m,
                    )
                    record.morning_status, record.morning_label, record.morning_pending = m_restored
                    record.afternoon_status, record.afternoon_label, record.afternoon_pending = a_restored
                else:
                    fallback = "absent" if req.request_date < today else "none"
                    if "morning" in covered:
                        record.morning_status = fallback
                        record.morning_label = None
                        record.morning_pending = False
                    if "afternoon" in covered:
                        record.afternoon_status = fallback
                        record.afternoon_label = None
                        record.afternoon_pending = False

        elif req.request_type == "reg":
            record.reg_pending = False
            was_auto_checkout = record.auto_checkout_at is not None and record.check_out_at == record.auto_checkout_at
            if approved and req.requested_in_minutes is not None and req.requested_out_minutes is not None:
                in_m = req.requested_in_minutes
                out_m = req.requested_out_minutes
                worked_m = max(0, out_m - in_m)
                record.check_in_at = self.local_date_minutes_to_utc(req.request_date, in_m)
                record.check_out_at = self.local_date_minutes_to_utc(req.request_date, out_m)
                record.worked_minutes = worked_m
                record.is_flagged = False
                m_new, a_new = self.classify_punch_slots(
                    in_minutes=in_m,
                    worked_minutes=worked_m,
                    shift=shift,
                    current_morning=(record.morning_status, record.morning_label, record.morning_pending),
                    current_afternoon=(record.afternoon_status, record.afternoon_label, record.afternoon_pending),
                    is_flagged=False,
                    out_minutes=out_m,
                )
                record.morning_status, record.morning_label, record.morning_pending = m_new
                record.afternoon_status, record.afternoon_label, record.afternoon_pending = a_new
                record.checkout_opens_at = record.checkout_closes_at = record.auto_checkout_at = None
                window_punch = record.punch_slot in {"full", "morning", "afternoon"}
                flags = await self.window_flag_statuses(record) if window_punch else []
                if window_punch and (flags or (was_auto_checkout and not times_changed)):
                    self.update_window_attendance(record, flags)
                else:
                    record.punch_slot = "manual" if times_changed else None
            elif was_auto_checkout:
                self.update_window_attendance(record, await self.window_flag_statuses(record))

        elif req.request_type == "flag":
            req.status = decision
            await self.session.flush()
            if record.punch_slot in {"full", "morning", "afternoon"}:
                self.update_window_attendance(record, await self.window_flag_statuses(record))
            else:
                all_flags = list(
                    await self.session.scalars(
                        select(AttendanceRequest).where(
                            AttendanceRequest.attendance_record_id == record.id,
                            AttendanceRequest.request_type == "flag",
                            AttendanceRequest.deleted_at.is_(None),
                        )
                    )
                )
                if all(fl.id != req.id for fl in all_flags):
                    all_flags.append(req)
                morning_flags = [fl.status for fl in all_flags if fl.slot in {"morning", "full"}]
                afternoon_flags = [fl.status for fl in all_flags if fl.slot in {"afternoon", "full"}]
                record.is_flagged = any(fl.status == "pending" for fl in all_flags)
                now_min_local = self.now_local().hour * 60 + self.now_local().minute
                is_past = req.request_date < today
                pre_cutoff = req.request_date == today and now_min_local < shift.auto_absent_minutes

                if record.check_in_at is not None:
                    in_m = self.dt_to_local_minutes(record.check_in_at)
                    out_m = self.dt_to_local_minutes(record.check_out_at) if record.check_out_at is not None else None
                    m_new, a_new = self.evaluate_slots_with_flags(
                        in_minutes=in_m,
                        out_minutes=out_m,
                        worked_minutes=record.worked_minutes,
                        shift=shift,
                        current_morning=(record.morning_status, record.morning_label, record.morning_pending),
                        current_afternoon=(record.afternoon_status, record.afternoon_label, record.afternoon_pending),
                        morning_flags=morning_flags,
                        afternoon_flags=afternoon_flags,
                        pre_cutoff=pre_cutoff,
                        is_past_day=is_past,
                        legacy_is_flagged=record.is_flagged,
                    )
                    record.morning_status, record.morning_label, record.morning_pending = m_new
                    record.afternoon_status, record.afternoon_label, record.afternoon_pending = a_new
                else:
                    if "rejected" in morning_flags and not (record.morning_status in {"duty", "leave"} and not record.morning_pending):
                        record.morning_status, record.morning_label, record.morning_pending = "absent", None, False
                    if "rejected" in afternoon_flags and not (record.afternoon_status in {"duty", "leave"} and not record.afternoon_pending):
                        record.afternoon_status, record.afternoon_label, record.afternoon_pending = "absent", None, False

        record.updated_by = actor_id
        req.status = decision
        req.review_note = review_note
        req.reviewed_by = actor_id
        req.reviewed_at = _utcnow()
        req.updated_by = actor_id
        await self.session.flush()
        return self._serialize_request(req, employee, record)

    async def bulk_decide_requests(
        self,
        request_ids: list[UUID],
        decision: str,
        review_note: str | None,
        actor_id: UUID,
    ) -> list[AttendanceRequestItemResponse]:
        results: list[AttendanceRequestItemResponse] = []
        seen: set[UUID] = set()
        for req_id in request_ids:
            if req_id in seen:
                continue
            seen.add(req_id)
            results.append(await self.decide_request(req_id, decision, review_note, actor_id))
        return results

    async def get_weekly_summary(
        self,
        employee: Employee,
        week_date: date | None = None,
        test_now_minutes: int | None = None,
    ) -> AttendanceWeeklySummaryResponse:
        now = self.now_local()
        today = now.date()
        week_start = self._sunday_of_week(week_date or today)
        week_end = week_start + timedelta(days=6)
        payload = await self._build_period_summary(
            employee=employee,
            start_date=week_start,
            end_date=week_end,
            test_now_minutes=test_now_minutes,
        )
        return AttendanceWeeklySummaryResponse(
            **payload,
            week_start=week_start,
            week_end=week_end,
        )

    async def get_monthly_summary(
        self,
        employee: Employee,
        year: int | None = None,
        month: int | None = None,
        test_now_minutes: int | None = None,
    ) -> AttendanceMonthlySummaryResponse:
        now = self.now_local()
        today = now.date()
        target_year = year or today.year
        target_month = month or today.month
        days_in_month = (
            date(target_year + (target_month == 12), 1 if target_month == 12 else target_month + 1, 1)
            - timedelta(days=1)
        ).day
        month_start = date(target_year, target_month, 1)
        month_end = date(target_year, target_month, days_in_month)
        payload = await self._build_period_summary(
            employee=employee,
            start_date=month_start,
            end_date=month_end,
            test_now_minutes=test_now_minutes,
        )
        return AttendanceMonthlySummaryResponse(
            **payload,
            month=f"{target_year:04d}-{target_month:02d}",
            month_start=month_start,
            month_end=month_end,
        )

    async def _build_period_summary(
        self,
        employee: Employee,
        start_date: date,
        end_date: date,
        test_now_minutes: int | None = None,
    ) -> dict:
        now = self.now_local()
        today = now.date()
        now_min = (
            test_now_minutes
            if (test_now_minutes is not None and settings.DEBUG)
            else (now.hour * 60 + now.minute)
        )
        default_shift = await self._resolve_employee_shift(employee)

        office_locations = list(
            await self.session.scalars(
                select(AttendanceLocation).where(
                    AttendanceLocation.location_type == "office",
                    AttendanceLocation.deleted_at.is_(None),
                )
            )
        )
        office_shift_map: dict[UUID, AttendanceShiftScaleResponse] = {}
        if office_locations:
            office_pols = {
                p.location_id: p
                for p in await self.session.scalars(
                    select(OfficeShiftPolicy).where(
                        OfficeShiftPolicy.location_id.in_([o.id for o in office_locations]),
                        OfficeShiftPolicy.deleted_at.is_(None),
                    )
                )
            }
            for o in office_locations:
                office_shift_map[o.id] = self._build_shift_scale(o.name, office_pols.get(o.id))

        employee_office_id = await self._resolve_employee_office_id(employee)
        holidays = list(
            await self.session.scalars(
                select(AttendanceHoliday).where(
                    AttendanceHoliday.holiday_date >= start_date,
                    AttendanceHoliday.holiday_date <= end_date,
                    AttendanceHoliday.deleted_at.is_(None),
                    or_(AttendanceHoliday.location_id.is_(None), AttendanceHoliday.location_id == employee_office_id),
                )
            )
        )
        holiday_map = {h.holiday_date: h.name for h in holidays}
        employee_office = next((o for o in office_locations if o.id == employee_office_id), None)

        records = list(
            await self.session.scalars(
                select(AttendanceRecord).where(
                    AttendanceRecord.employee_id == employee.id,
                    AttendanceRecord.attendance_date >= start_date,
                    AttendanceRecord.attendance_date <= end_date,
                    AttendanceRecord.deleted_at.is_(None),
                )
            )
        )
        record_map = {r.attendance_date: r for r in records}
        sick_adjustments: dict[date, dict[str, AttendanceSlotResponse]] = {}
        if start_date < today.replace(day=1):
            for year in range(start_date.year, end_date.year + 1):
                for outcome in await sick_leave_outcomes(self, employee.id, year):
                    day = outcome.request.request_date
                    if outcome.awaiting_document or not start_date <= day <= end_date:
                        continue
                    slots = sick_adjustments.setdefault(day, {})
                    for slot in outcome.loss_slots:
                        slots[slot] = AttendanceSlotResponse(status="absent", label="Leave Without Pay · missing Medical Leave proof", pending=False)
        unpaid_slots: dict[date, set[str]] = {}
        sandwich_days: set[date] = set()
        for year in range(start_date.year, end_date.year + 1):
            for outcome in await unpaid_leave_outcomes(self, employee.id, year):
                if start_date <= outcome.day <= end_date:
                    unpaid_slots.setdefault(outcome.day, set()).update(outcome.slots)
                    if outcome.spans_holidays:
                        sandwich_days.add(outcome.day)
        today_rec = record_map.get(today)
        shift = (
            office_shift_map.get(today_rec.location_id, default_shift)
            if (today_rec and today_rec.location_id)
            else default_shift
        )
        record_ids = [r.id for r in records]
        pending_slot_reqs = list(
            await self.session.scalars(
                select(AttendanceRequest).where(
                    AttendanceRequest.employee_id == employee.id,
                    AttendanceRequest.request_type.in_(["duty", "leave"]),
                    AttendanceRequest.status == "pending",
                    AttendanceRequest.request_date >= start_date,
                    AttendanceRequest.request_date <= end_date,
                    AttendanceRequest.deleted_at.is_(None),
                )
            )
        )
        pending_slot_map: dict[date, dict[str, tuple[str, str]]] = {}
        for pr in pending_slot_reqs:
            day_reqs = pending_slot_map.setdefault(pr.request_date, {})
            lbl = pr.detail_label or ("On Duty" if pr.request_type == "duty" else "Leave")
            if pr.slot in {"morning", "full"}:
                day_reqs["morning"] = (pr.request_type, lbl)
            if pr.slot in {"afternoon", "full"}:
                day_reqs["afternoon"] = (pr.request_type, lbl)

        flag_status_map: dict[UUID, dict[str, list[str]]] = {}
        rejected_checkin_ids: set[UUID] = set()
        if record_ids:
            flag_rows = await self.session.scalars(
                select(AttendanceRequest).where(
                    AttendanceRequest.attendance_record_id.in_(record_ids),
                    AttendanceRequest.request_type == "flag",
                    AttendanceRequest.deleted_at.is_(None),
                )
            )
            for fl in flag_rows:
                if fl.attendance_record_id is None:
                    continue
                if fl.detail_label == "Late check-in" and fl.status == "rejected":
                    rejected_checkin_ids.add(fl.attendance_record_id)
                bucket = flag_status_map.setdefault(fl.attendance_record_id, {"morning": [], "afternoon": []})
                if fl.slot in {"morning", "full"}:
                    bucket["morning"].append(fl.status)
                if fl.slot in {"afternoon", "full"}:
                    bucket["afternoon"].append(fl.status)

        pending_approvals_count = int(
            await self.session.scalar(
                select(func.count(AttendanceRequest.id))
                .join(Employee, AttendanceRequest.employee_id == Employee.id)
                .where(
                    AttendanceRequest.status == "pending",
                    AttendanceRequest.deleted_at.is_(None),
                    Employee.deleted_at.is_(None),
                )
            )
            or 0
        )

        days: list[AttendanceDaySummaryResponse] = []
        live_checkin: AttendanceLiveCheckinResponse | None = None
        alert: AttendanceAlertResponse | None = None
        next_checkin_status_at: datetime | None = None

        c_present = c_duty = c_leave = c_hol = c_wk = c_absent = c_pend = c_sick_loss = c_unpaid_leave = 0.0
        total_worked = total_duty_credit = total_expected = 0
        dow_names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

        total_days = (end_date - start_date).days + 1
        for offset in range(total_days):
            d = start_date + timedelta(days=offset)
            is_today = d == today
            saturday_ordinal = _saturday_ordinal(d)
            recurring_saturday_holiday = bool(
                employee_office and saturday_ordinal in (employee_office.saturday_holiday_weeks or [])
            )
            is_weekend = d.weekday() == 6 or recurring_saturday_holiday
            holiday_name = holiday_map.get(d)
            if recurring_saturday_holiday and not holiday_name:
                holiday_name = f"{saturday_ordinal}{'nd' if saturday_ordinal == 2 else 'th'} Saturday"
            is_holiday = holiday_name is not None
            before_joining = employee.date_of_joining is not None and d < employee.date_of_joining
            rec = record_map.get(d)
            day_shift = (
                office_shift_map.get(rec.location_id, shift)
                if (rec and rec.location_id)
                else shift
            )
            slot_credit_m = day_shift.full_day_minutes // 2
            windows = day_shift.punch_windows
            morning_cutoff = windows.morning_checkin_until + 1 if windows else day_shift.auto_absent_minutes
            afternoon_cutoff = windows.afternoon_checkin_until + 1 if windows else day_shift.auto_absent_minutes

            in_min: int | None = None
            out_min: int | None = None
            worked_min = 0
            is_live = False
            is_late = False
            is_early = False
            in_status_text: str | None = None
            out_status_text: str | None = None
            reg_pending = rec.reg_pending if rec else False
            is_flagged = rec.is_flagged if rec else False
            flag_reason = rec.flag_reason if rec else None
            location_name = rec.location_name if rec else None
            checkin_rejected = bool(
                rec and rec.punch_slot in {"full", "morning", "afternoon"}
                and rec.id in rejected_checkin_ids
            )

            if rec and rec.check_in_at is not None:
                in_min = self.dt_to_local_minutes(rec.check_in_at)
                late_diff = 0 if rec.punch_slot else in_min - day_shift.start_minutes
                if checkin_rejected:
                    is_late = True
                    in_status_text = "Late check-in rejected"
                elif late_diff > day_shift.late_grace_minutes:
                    is_late = True
                    in_status_text = f"Late by {format_duration(late_diff)}"
                else:
                    in_status_text = "On time"

                if rec.check_out_at is not None:
                    out_min = self.dt_to_local_minutes(rec.check_out_at)
                    worked_min = rec.worked_minutes
                    early_diff = 0 if rec.punch_slot else day_shift.end_minutes - out_min
                    if rec.auto_checkout_at == rec.check_out_at:
                        out_status_text = "Automatically checked out"
                    elif early_diff > 0:
                        is_early = True
                        out_status_text = f"Early by {format_duration(early_diff)}"
                    else:
                        out_status_text = "Left on time"
                elif checkin_rejected:
                    out_status_text = "No check-out required"
                elif is_today:
                    is_live = True
                    worked_min = (
                        max(0, now_min - in_min)
                        if (test_now_minutes is not None and settings.DEBUG)
                        else max(0, int((now.astimezone(timezone.utc) - rec.check_in_at).total_seconds() // 60))
                    )
                    out_status_text = "Checked in"
                    checkout_opens_at = self.effective_checkout_opens_at(rec, day_shift)
                    live_checkin = AttendanceLiveCheckinResponse(
                        record_id=rec.id,
                        check_in_at=rec.check_in_at,
                        check_in_minutes=in_min,
                        check_in_display=format_clock(in_min),
                        place_name=rec.location_name or day_shift.office_name,
                        is_flagged=rec.is_flagged,
                        note=rec.check_in_note,
                        checkout_opens_display=(
                            format_clock(self.dt_to_local_minutes(checkout_opens_at)) if checkout_opens_at else None
                        ),
                        checkout_opens_at=checkout_opens_at,
                        checkout_closes_at=rec.checkout_closes_at,
                        auto_checkout_at=rec.auto_checkout_at,
                    )
                else:
                    # Missed check-out on a past day
                    out_status_text = "Missed check-out"

            # Determine slot statuses
            if is_holiday and not (rec and (rec.check_in_at is not None or rec.morning_status != "none" or rec.afternoon_status != "none")):
                m_slot = AttendanceSlotResponse(status="holiday", label=holiday_name or "Holiday", pending=False)
                a_slot = AttendanceSlotResponse(status="holiday", label=holiday_name or "Holiday", pending=False)
            elif is_weekend and not (rec and (rec.check_in_at is not None or rec.morning_status != "none" or rec.afternoon_status != "none")):
                m_slot = AttendanceSlotResponse(status="weekend", label="Weekend", pending=False)
                a_slot = AttendanceSlotResponse(status="weekend", label="Weekend", pending=False)
            elif before_joining:
                m_slot = AttendanceSlotResponse(status="none", label="", pending=False)
                a_slot = AttendanceSlotResponse(status="none", label="", pending=False)
            elif rec is not None:
                m_st, m_lb, m_pd = rec.morning_status, rec.morning_label or "", rec.morning_pending
                a_st, a_lb, a_pd = rec.afternoon_status, rec.afternoon_label or "", rec.afternoon_pending

                # Past day missed check-out: morning present (if none), afternoon absent (if none)
                if d < today and rec.check_in_at is not None and rec.check_out_at is None and not checkin_rejected:
                    if m_st == "none":
                        m_st, m_pd = "present", rec.is_flagged
                    if a_st == "none":
                        a_st, a_pd = "absent", False
                elif d < today:
                    if m_st == "none":
                        m_st = "absent"
                    if a_st == "none":
                        a_st = "absent"
                elif is_today and not rec.punch_slot:
                    rec_flags = flag_status_map.get(rec.id, {"morning": [], "afternoon": []})
                    if rec.check_in_at is not None:
                        (m_st, m_lb_opt, m_pd), (a_st, a_lb_opt, a_pd) = self.evaluate_slots_with_flags(
                            in_minutes=in_min,
                            out_minutes=out_min,
                            worked_minutes=worked_min,
                            shift=day_shift,
                            current_morning=(m_st, m_lb or None, m_pd),
                            current_afternoon=(a_st, a_lb or None, a_pd),
                            morning_flags=rec_flags["morning"],
                            afternoon_flags=rec_flags["afternoon"],
                            pre_cutoff=now_min < day_shift.auto_absent_minutes,
                            is_past_day=False,
                            legacy_is_flagged=rec.is_flagged,
                        )
                        m_lb = m_lb_opt or ""
                        a_lb = a_lb_opt or ""
                    else:
                        if "rejected" in rec_flags["morning"] and not (m_st in {"duty", "leave"} and not m_pd):
                            m_st, m_lb, m_pd = "absent", "", False
                        elif now_min >= morning_cutoff and m_st == "none":
                            m_st = "absent"
                        elif now_min < morning_cutoff and m_st == "absent":
                            m_st = "none"

                        if "rejected" in rec_flags["afternoon"] and not (a_st in {"duty", "leave"} and not a_pd):
                            a_st, a_lb, a_pd = "absent", "", False
                        elif now_min >= afternoon_cutoff and a_st == "none":
                            a_st = "absent"
                        elif now_min < afternoon_cutoff and a_st == "absent":
                            a_st = "none"

                day_pend = pending_slot_map.get(d, {})
                if m_st in {"none", "absent"} and "morning" in day_pend:
                    m_st, m_lb = day_pend["morning"]
                    m_pd = True
                if a_st in {"none", "absent"} and "afternoon" in day_pend:
                    a_st, a_lb = day_pend["afternoon"]
                    a_pd = True

                m_slot = AttendanceSlotResponse(status=m_st, label=m_lb, pending=m_pd)
                a_slot = AttendanceSlotResponse(status=a_st, label=a_lb, pending=a_pd)
            else:
                day_pend = pending_slot_map.get(d, {})
                if "morning" in day_pend:
                    m_slot = AttendanceSlotResponse(status=day_pend["morning"][0], label=day_pend["morning"][1], pending=True)
                else:
                    m_slot = AttendanceSlotResponse(
                        status="absent" if d < today or (is_today and now_min >= morning_cutoff) else "none",
                        label="", pending=False,
                    )
                if "afternoon" in day_pend:
                    a_slot = AttendanceSlotResponse(status=day_pend["afternoon"][0], label=day_pend["afternoon"][1], pending=True)
                else:
                    a_slot = AttendanceSlotResponse(
                        status="absent" if d < today or (is_today and now_min >= afternoon_cutoff) else "none",
                        label="", pending=False,
                    )

            if windows and is_today and in_min is None and not (before_joining or is_weekend or is_holiday):
                for slot, cutoff in ((m_slot, morning_cutoff), (a_slot, afternoon_cutoff)):
                    if slot.status == "none" and now_min < cutoff < 1440:
                        next_checkin_status_at = self.local_date_minutes_to_utc(today, cutoff)
                        break

            sick_slots = sick_adjustments.get(d, {})
            original_slots = {"morning": m_slot, "afternoon": a_slot}
            for name, original in original_slots.items():
                is_unpaid_leave = name in unpaid_slots.get(d, ())
                if not is_unpaid_leave and (original.status != "leave" or original.pending):
                    continue
                replacement = sick_slots.get(name)
                if is_unpaid_leave:
                    label = "Leave Without Pay · leave on both sides of holidays" if d in sandwich_days else "Leave Without Pay"
                    replacement = AttendanceSlotResponse(status="absent", label=label, pending=False)
                if replacement is None:
                    continue
                if name == "morning":
                    m_slot = replacement
                else:
                    a_slot = replacement
                if is_unpaid_leave:
                    c_unpaid_leave += 0.5
                elif replacement.status == "absent":
                    c_sick_loss += 0.5

            payable_slots = 0
            # Totals accumulation
            for sl, cutoff in ((m_slot, morning_cutoff), (a_slot, afternoon_cutoff)):
                if sl.pending:
                    c_pend += 0.5
                elif sl.status == "present":
                    c_present += 0.5
                elif sl.status == "duty":
                    c_duty += 0.5
                    total_duty_credit += slot_credit_m
                elif sl.status == "leave":
                    c_leave += 0.5
                elif sl.status == "holiday":
                    c_hol += 0.5
                elif sl.status == "weekend":
                    c_wk += 0.5
                elif sl.status == "absent":
                    c_absent += 0.5

                if not sl.pending and sl.status in {"present", "duty", "leave", "holiday"}:
                    payable_slots += 1


            required_minutes = 0
            if not before_joining and not is_weekend and not is_holiday:
                for slot in (m_slot, a_slot):
                    if slot.status != "leave" or slot.pending:
                        required_minutes += slot_credit_m
            total_expected += required_minutes

            total_worked += worked_min

            can_regularize = (
                d <= today
                and not is_live
                and not before_joining
                and not reg_pending
                and any(
                    slot.status == "absent"
                    for slot in (original_slots["morning"], original_slots["afternoon"])
                )
            )

            def slot_word(sl: AttendanceSlotResponse) -> str:
                if sl.status == "present":
                    return "Present"
                if sl.status == "duty":
                    return "On Duty"
                if sl.status == "leave":
                    return sl.label or "Leave"
                if sl.status == "absent":
                    return sl.label or "Absent"
                if sl.status == "holiday":
                    return sl.label or "Holiday"
                if sl.status == "weekend":
                    return "Weekend"
                return "Regular work"

            wait_txt = " · waiting for approval" if (m_slot.pending or a_slot.pending or reg_pending) else ""
            if before_joining:
                caption = "Before joining date"
            elif m_slot.status == "weekend" and a_slot.status == "weekend":
                caption = "Weekly off"
            elif m_slot.status == "holiday" and a_slot.status == "holiday":
                caption = f"{m_slot.label} · paid holiday"
            elif is_live and in_min is not None:
                caption = f"Working now · checked in at {format_clock(in_min)}" + (
                    " · flagged for approval" if is_flagged else ""
                )
            elif m_slot.status == "none" and a_slot.status == "none":
                caption = "Not checked in yet" if is_today else "Upcoming day"
            elif m_slot.status == a_slot.status and m_slot.label == a_slot.label:
                if m_slot.status == "absent" and not m_slot.label:
                    caption = "Absent for the full day" + wait_txt
                elif m_slot.status == "duty" and m_slot.label:
                    caption = f"Full day · On Duty at {m_slot.label}{wait_txt}"
                else:
                    caption = f"Full day · {slot_word(m_slot)}{wait_txt}"
            else:
                caption = f"Morning: {slot_word(m_slot)} · Afternoon: {slot_word(a_slot)}{wait_txt}"

            can_request = (not is_weekend) and (not is_holiday) and (d >= today)

            days.append(
                AttendanceDaySummaryResponse(
                    attendance_date=d,
                    day_name=dow_names[d.weekday()],
                    day_number=d.day,
                    is_today=is_today,
                    is_weekend=is_weekend,
                    is_holiday=is_holiday,
                    holiday_name=holiday_name,
                    is_live=is_live,
                    can_request=can_request,
                    can_regularize=can_regularize,
                    in_minutes=in_min,
                    in_display=format_clock(in_min) if in_min is not None else None,
                    in_status_text=in_status_text,
                    is_late=is_late,
                    checkin_rejected=checkin_rejected,
                    out_minutes=out_min,
                    out_display=format_clock(out_min) if out_min is not None else None,
                    out_status_text=out_status_text,
                    is_early=is_early,
                    morning=m_slot,
                    afternoon=a_slot,
                    worked_minutes=worked_min,
                    worked_display=format_hhmm(worked_min),
                    expected_minutes=required_minutes,
                    payable_minutes=0 if before_joining else day_shift.full_day_minutes * payable_slots // 2,
                    shift_name=day_shift.office_name,
                    reg_pending=reg_pending,
                    is_flagged=is_flagged,
                    flag_reason=flag_reason,
                    location_name=location_name,
                    check_in_note=rec.check_in_note if rec else None,
                    check_out_note=rec.check_out_note if rec else None,
                    caption=caption,
                )
            )

        payable = round(c_present + c_duty + c_leave + c_hol, 1)
        totals = AttendanceWeekTotalsResponse(
            payable_days=payable,
            present_days=round(c_present, 1),
            duty_days=round(c_duty, 1),
            leave_days=round(c_leave, 1),
            holiday_days=round(c_hol, 1),
            weekend_days=round(c_wk, 1),
            absent_days=round(c_absent, 1),
            sick_document_loss_days=c_sick_loss,
            leave_without_pay_days=c_unpaid_leave,
            pending_days=round(c_pend, 1),
            worked_minutes=total_worked,
            on_duty_credit_minutes=total_duty_credit,
            expected_minutes=total_expected,
            deviation_minutes=(total_worked + total_duty_credit) - total_expected,
        )

        return {
            "employee_id": employee.id,
            "employee_name": employee.employee_name or employee.display_name or employee.employee_code,
            "employee_code": employee.employee_code,
            "work_location": employee.work_location,
            "date_of_joining": employee.date_of_joining,
            "today": today,
            "now_minutes": now_min,
            "checkin_closes_at": (
                self.local_date_minutes_to_utc(today, shift.end_minutes) if shift.start_minutes < shift.end_minutes else None
            ),
            "next_checkin_status_at": next_checkin_status_at,
            "shift": shift,
            "live_checkin": live_checkin,
            "alert": alert,
            "days": days,
            "totals": totals,
            "pending_approvals_count": pending_approvals_count,
        }
