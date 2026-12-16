from __future__ import annotations

from datetime import date, datetime, timezone
import ipaddress
import json
import urllib.request
from uuid import UUID

from fastapi import Request
from geopy.distance import geodesic
from geopy.exc import GeocoderServiceError, GeocoderTimedOut
from geopy.geocoders import Nominatim
from geopy.point import Point
from sqlalchemy import extract, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from yo.core.exceptions import AppException, ConflictException, NotFoundException
from yo.models.attendance import (
    AttendanceHoliday,
    AttendanceLocation,
    MonthlyLeavePolicy,
    OfficeShiftPolicy,
    YearlyLeavePolicy,
)
from yo.schemas.requests.attendance import (
    AttendanceHolidayRequest,
    AttendanceLocationRequest,
    AttendanceVerifyRequest,
    MonthlyLeavePolicyRequest,
    OfficeShiftPolicyUpdateRequest,
    YearlyLeavePolicyRequest,
    parse_hhmm,
)
from yo.schemas.responses.attendance import (
    AttendanceHolidayResponse,
    AttendanceLocationResponse,
    AttendanceVerifyResponse,
    GeocodeResultResponse,
    MonthlyLeavePolicyResponse,
    OfficeShiftPolicyResponse,
    ShiftAndLocationsResponse,
    YearlyLeavePolicyResponse,
)

DEFAULT_START_MINUTES = 540
DEFAULT_END_MINUTES = 1080
DEFAULT_MORNING_START_MINUTES = 540
DEFAULT_MORNING_END_MINUTES = 810
DEFAULT_AFTERNOON_START_MINUTES = 810
DEFAULT_AFTERNOON_END_MINUTES = 1080
DEFAULT_HALF_DAY_MINUTES = 270
DEFAULT_FULL_DAY_MINUTES = 540
DEFAULT_LATE_GRACE_MINUTES = 15
DEFAULT_AUTO_ABSENT_MINUTES = 1110


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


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


def build_shift_response(policy: OfficeShiftPolicy, office_name: str) -> OfficeShiftPolicyResponse:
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

    async def _list_active_locations(self) -> list[AttendanceLocation]:
        rows = await self.session.scalars(
            select(AttendanceLocation)
            .where(AttendanceLocation.deleted_at.is_(None))
            .order_by(AttendanceLocation.name.asc())
        )
        items = list(rows)
        order = {"office": 0, "site": 1, "client": 2}
        items.sort(key=lambda loc: (order.get(loc.location_type, 9), loc.name.lower()))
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
            shift_responses.append(build_shift_response(policy, office.name))

        return ShiftAndLocationsResponse(
            offices=shift_responses,
            locations=[AttendanceLocationResponse.model_validate(loc) for loc in locations],
        )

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

        location = AttendanceLocation(
            name=payload.name,
            location_type=payload.location_type,
            address=payload.address,
            radius_meters=payload.radius_meters,
            latitude=payload.latitude,
            longitude=payload.longitude,
            allowed_ips=payload.allowed_ips,
            verification_mode=payload.verification_mode,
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
        elif previous_type == "office" and location.location_type != "office":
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

        return AttendanceLocationResponse.model_validate(location)

    async def delete_location(self, location_id: UUID, actor_id: UUID) -> dict[str, str]:
        location = await self._get_active_location(location_id, for_update=True)
        now = _utcnow()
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
        policy.late_grace_minutes = payload.late_grace_minutes
        policy.auto_absent_minutes = parse_hhmm(payload.auto_absent_time)
        policy.updated_by = actor_id
        await self.session.flush()

        return build_shift_response(policy, location.name)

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

    async def list_year_holidays(self, year: int) -> list[AttendanceHolidayResponse]:
        if year < 2000 or year > 2100:
            raise AppException("Year must be between 2000 and 2100.", 400)
        rows = await self.session.scalars(
            select(AttendanceHoliday)
            .where(
                AttendanceHoliday.holiday_date >= date(year, 1, 1),
                AttendanceHoliday.holiday_date <= date(year, 12, 31),
                AttendanceHoliday.deleted_at.is_(None),
            )
            .order_by(AttendanceHoliday.holiday_date.asc())
        )
        return [AttendanceHolidayResponse.model_validate(row) for row in rows]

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
            casual_leave_days=row.casual_leave_days if row else 12.0,
            sick_leave_days=row.sick_leave_days if row else 8.0,
            privilege_leave_days=row.privilege_leave_days if row else 15.0,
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
                **payload.model_dump(),
            )
            self.session.add(row)
        else:
            for field, value in payload.model_dump().items():
                setattr(row, field, value)
            row.updated_by = actor_id
        await self.session.flush()
        listed_count = await self._count_year_holidays(year)
        return YearlyLeavePolicyResponse(
            year=year,
            paid_holidays=row.paid_holidays,
            on_duty_days=row.on_duty_days,
            casual_leave_days=row.casual_leave_days,
            sick_leave_days=row.sick_leave_days,
            privilege_leave_days=row.privilege_leave_days,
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
            max_casual_leave_days=row.max_casual_leave_days if row else 2.0,
            max_sick_leave_days=row.max_sick_leave_days if row else 2.0,
            max_privilege_leave_days=row.max_privilege_leave_days if row else 3.0,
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
                **payload.model_dump(),
            )
            self.session.add(row)
        else:
            for field, value in payload.model_dump().items():
                setattr(row, field, value)
            row.updated_by = actor_id
        await self.session.flush()
        holidays = await self._list_month_holidays(year, month)
        return MonthlyLeavePolicyResponse(
            year=year,
            month=month,
            max_on_duty_days=row.max_on_duty_days,
            max_casual_leave_days=row.max_casual_leave_days,
            max_sick_leave_days=row.max_sick_leave_days,
            max_privilege_leave_days=row.max_privilege_leave_days,
            holidays=holidays,
            is_saved=True,
            updated_at=row.updated_at,
        )

    async def create_holiday(
        self,
        payload: AttendanceHolidayRequest,
        actor_id: UUID,
    ) -> AttendanceHolidayResponse:
        existing = await self.session.scalar(
            select(AttendanceHoliday.id).where(
                AttendanceHoliday.holiday_date == payload.holiday_date,
                AttendanceHoliday.deleted_at.is_(None),
            )
        )
        if existing is not None:
            raise ConflictException("That date is already a paid holiday.")
        holiday = AttendanceHoliday(
            holiday_date=payload.holiday_date,
            name=payload.name,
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
