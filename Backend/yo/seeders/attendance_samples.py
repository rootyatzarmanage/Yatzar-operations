"""Idempotent seeder for realistic attendance records and approval requests across employees."""

from __future__ import annotations

import asyncio
from datetime import date, datetime, timezone
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from yo.models.attendance import AttendanceLocation, AttendanceRecord, AttendanceRequest
from yo.models.employee import Employee
from yo.models.user import User
from yo.services.attendance import AttendanceService


async def _ensure_site_and_client_locations(
    session: AsyncSession, actor_id: UUID | None
) -> tuple[AttendanceLocation, AttendanceLocation]:
    site = await session.scalar(
        select(AttendanceLocation)
        .where(
            AttendanceLocation.location_type == "site",
            AttendanceLocation.deleted_at.is_(None),
        )
        .limit(1)
    )
    if site is None:
        site = AttendanceLocation(
            name="Saravanampatti Tower B",
            location_type="site",
            address="Saravanampatti, Coimbatore, Tamil Nadu, India",
            radius_meters=150,
            latitude=11.0768,
            longitude=76.9970,
            allowed_ips=[],
            verification_mode="gps",
            created_by=actor_id,
            updated_by=actor_id,
        )
        session.add(site)
        await session.flush()

    client = await session.scalar(
        select(AttendanceLocation)
        .where(
            AttendanceLocation.location_type == "client",
            AttendanceLocation.deleted_at.is_(None),
        )
        .limit(1)
    )
    if client is None:
        client = AttendanceLocation(
            name="Client visits",
            location_type="client",
            address=None,
            radius_meters=0,
            latitude=None,
            longitude=None,
            allowed_ips=[],
            verification_mode="gps",
            created_by=actor_id,
            updated_by=actor_id,
        )
        session.add(client)
        await session.flush()

    return site, client


async def _upsert_record(
    session: AsyncSession,
    emp_id: UUID,
    d: date,
    actor_id: UUID | None,
    **fields,
) -> AttendanceRecord:
    rec = await session.scalar(
        select(AttendanceRecord).where(
            AttendanceRecord.employee_id == emp_id,
            AttendanceRecord.attendance_date == d,
            AttendanceRecord.deleted_at.is_(None),
        )
    )
    if rec is None:
        rec = AttendanceRecord(
            employee_id=emp_id,
            attendance_date=d,
            created_by=actor_id,
            updated_by=actor_id,
            **fields,
        )
        session.add(rec)
        await session.flush()
    return rec


async def _ensure_request(
    session: AsyncSession,
    emp_id: UUID,
    req_type: str,
    d: date,
    slot: str,
    status: str,
    actor_id: UUID | None,
    **fields,
) -> None:
    existing = await session.scalar(
        select(AttendanceRequest)
        .where(
            AttendanceRequest.employee_id == emp_id,
            AttendanceRequest.request_type == req_type,
            AttendanceRequest.request_date == d,
            AttendanceRequest.slot == slot,
            AttendanceRequest.status == status,
            AttendanceRequest.deleted_at.is_(None),
        )
        .limit(1)
    )
    if existing is not None:
        return
    session.add(
        AttendanceRequest(
            employee_id=emp_id,
            request_type=req_type,
            request_date=d,
            slot=slot,
            status=status,
            created_by=actor_id,
            updated_by=actor_id,
            **fields,
        )
    )
    await session.flush()


async def seed_attendance_samples(session: AsyncSession) -> dict[str, int]:
    svc = AttendanceService(session)
    admin_user = await session.scalar(
        select(User).where(User.deleted_at.is_(None)).order_by(User.created_at.asc()).limit(1)
    )
    actor_id = admin_user.id if admin_user else None

    employees = list(
        await session.scalars(
            select(Employee)
            .where(Employee.status == 1, Employee.deleted_at.is_(None))
            .order_by(Employee.employee_code.asc())
        )
    )
    if not employees:
        return {"employees": 0, "seeded": 0}

    emp_by_id = {e.id: e for e in employees}
    emp_by_code = {e.employee_code: e for e in employees}
    aarav = emp_by_code.get("EMP-2026-0001") or employees[0]
    meera = emp_by_code.get("EMP-2026-0002") or employees[min(1, len(employees) - 1)]
    kabir = emp_by_code.get("EMP-2026-0003") or employees[min(2, len(employees) - 1)]
    anaya = emp_by_code.get("EMP-2026-0004") or employees[min(3, len(employees) - 1)]

    office = await session.scalar(
        select(AttendanceLocation)
        .where(AttendanceLocation.location_type == "office", AttendanceLocation.deleted_at.is_(None))
        .order_by(AttendanceLocation.name.asc())
        .limit(1)
    )
    site, client = await _ensure_site_and_client_locations(session, actor_id)

    def ts(d: date, minutes: int) -> datetime:
        return svc.local_date_minutes_to_utc(d, minutes)

    # Re-classify any existing completed punch records using overlap-based half-day logic
    existing_records = list(
        await session.scalars(
            select(AttendanceRecord).where(
                AttendanceRecord.deleted_at.is_(None),
                AttendanceRecord.check_in_at.is_not(None),
                AttendanceRecord.check_out_at.is_not(None),
            )
        )
    )
    for rec in existing_records:
        emp = emp_by_id.get(rec.employee_id)
        if emp is None:
            continue
        # Skip rejected-flag records that were explicitly marked absent
        rej_flag = await session.scalar(
            select(AttendanceRequest.id).where(
                AttendanceRequest.attendance_record_id == rec.id,
                AttendanceRequest.request_type == "flag",
                AttendanceRequest.status == "rejected",
                AttendanceRequest.deleted_at.is_(None),
            )
        )
        if rej_flag is not None:
            continue
        shift = await svc._resolve_employee_shift(emp)
        in_m = svc.dt_to_local_minutes(rec.check_in_at)  # type: ignore[arg-type]
        out_m = svc.dt_to_local_minutes(rec.check_out_at)  # type: ignore[arg-type]
        m_fix, a_fix = svc.classify_punch_slots(
            in_minutes=in_m,
            worked_minutes=rec.worked_minutes,
            shift=shift,
            current_morning=(rec.morning_status, rec.morning_label, rec.morning_pending),
            current_afternoon=(rec.afternoon_status, rec.afternoon_label, rec.afternoon_pending),
            is_flagged=rec.is_flagged,
            out_minutes=out_m,
        )
        rec.morning_status, rec.morning_label, rec.morning_pending = m_fix
        rec.afternoon_status, rec.afternoon_label, rec.afternoon_pending = a_fix

    # 1. Aarav Mehta (EMP-2026-0001): Full days, Late check-in, Approved Medical Leave, Split On Duty + Present, Approved On Duty, Pending Casual leave
    await _upsert_record(
        session, aarav.id, date(2026, 12, 8), actor_id,
        location_id=office.id if office else None,
        location_name=office.name if office else "Office",
        check_in_at=ts(date(2026, 12, 8), 598),
        check_out_at=ts(date(2026, 12, 8), 1030),
        worked_minutes=432,
        morning_status="present",
        afternoon_status="present",
    )
    await _upsert_record(
        session, aarav.id, date(2026, 12, 9), actor_id,
        location_id=office.id if office else None,
        location_name=office.name if office else "Office",
        check_in_at=ts(date(2026, 12, 9), 630),
        check_out_at=ts(date(2026, 12, 9), 1050),
        worked_minutes=420,
        morning_status="present",
        afternoon_status="present",
    )
    rec_aarav_sick = await _upsert_record(
        session, aarav.id, date(2026, 12, 10), actor_id,
        morning_status="leave",
        morning_label="Medical Leave",
        afternoon_status="leave",
        afternoon_label="Medical Leave",
    )
    await _ensure_request(
        session, aarav.id, "leave", date(2026, 12, 10), "full", "approved", actor_id,
        leave_key="sick", detail_label="Medical Leave", reason="Fever & rest",
        detail_summary="Medical Leave · Full day · Fever & rest",
        attendance_record_id=rec_aarav_sick.id,
        reviewed_by=actor_id, reviewed_at=datetime.now(timezone.utc),
    )
    await _upsert_record(
        session, aarav.id, date(2026, 12, 14), actor_id,
        location_id=office.id if office else None,
        location_name=office.name if office else "Office",
        check_in_at=ts(date(2026, 12, 14), 595),
        check_out_at=ts(date(2026, 12, 14), 1030),
        worked_minutes=435,
        morning_status="present",
        afternoon_status="present",
    )
    await _upsert_record(
        session, aarav.id, date(2026, 12, 15), actor_id,
        location_id=office.id if office else None,
        location_name=office.name if office else "Office",
        check_in_at=ts(date(2026, 12, 15), 625),  # 10:25 AM (late) - 5:35 PM (430m full day)
        check_out_at=ts(date(2026, 12, 15), 1055),
        worked_minutes=430,
        morning_status="present",
        afternoon_status="present",
    )
    rec_aarav_split = await _upsert_record(
        session, aarav.id, date(2026, 12, 16), actor_id,
        location_id=office.id if office else None,
        location_name=office.name if office else "Office",
        check_in_at=ts(date(2026, 12, 16), 815),
        check_out_at=ts(date(2026, 12, 16), 1035),
        worked_minutes=220,
        morning_status="duty",
        morning_label=client.name,
        afternoon_status="present",
    )
    await _ensure_request(
        session, aarav.id, "duty", date(2026, 12, 16), "morning", "approved", actor_id,
        leave_key="duty", location_id=client.id, detail_label=client.name,
        reason="Morning client demo",
        detail_summary=f"On Duty · {client.name} · Morning client demo",
        attendance_record_id=rec_aarav_split.id,
        reviewed_by=actor_id, reviewed_at=datetime.now(timezone.utc),
    )
    rec_aarav_duty = await _upsert_record(
        session, aarav.id, date(2026, 12, 17), actor_id,
        location_id=site.id,
        location_name=site.name,
        morning_status="duty",
        morning_label=site.name,
        afternoon_status="duty",
        afternoon_label=site.name,
    )
    await _ensure_request(
        session, aarav.id, "duty", date(2026, 12, 17), "full", "approved", actor_id,
        leave_key="duty", location_id=site.id, detail_label=site.name,
        reason="Site handover inspection",
        detail_summary=f"On Duty · {site.name} · Site handover inspection",
        attendance_record_id=rec_aarav_duty.id,
        reviewed_by=actor_id, reviewed_at=datetime.now(timezone.utc),
    )
    rec_aarav_cl = await _upsert_record(
        session, aarav.id, date(2026, 12, 18), actor_id,
        morning_status="none",
        afternoon_status="leave",
        afternoon_label="Casual leave",
        afternoon_pending=True,
    )
    await _ensure_request(
        session, aarav.id, "leave", date(2026, 12, 18), "afternoon", "pending", actor_id,
        leave_key="casual", detail_label="Casual leave", reason="Personal errand",
        detail_summary="Casual leave · Afternoon · Personal errand",
        attendance_record_id=rec_aarav_cl.id,
    )

    # 2. Meera Nair (EMP-2026-0002): Missed checkout last week, Half-day morning, Live checked-in today, Pending On Duty, Approved Earned Leave
    await _upsert_record(
        session, meera.id, date(2026, 12, 11), actor_id,
        location_id=office.id if office else None,
        location_name=office.name if office else "Office",
        check_in_at=ts(date(2026, 12, 11), 595),
        check_out_at=None,
        worked_minutes=0,
        morning_status="present",
        afternoon_status="absent",
    )
    await _upsert_record(
        session, meera.id, date(2026, 12, 14), actor_id,
        location_id=office.id if office else None,
        location_name=office.name if office else "Office",
        check_in_at=ts(date(2026, 12, 14), 595),
        check_out_at=ts(date(2026, 12, 14), 1035),
        worked_minutes=440,
        morning_status="present",
        afternoon_status="present",
    )
    await _upsert_record(
        session, meera.id, date(2026, 12, 15), actor_id,
        location_id=office.id if office else None,
        location_name=office.name if office else "Office",
        check_in_at=ts(date(2026, 12, 15), 585),
        check_out_at=ts(date(2026, 12, 15), 810),
        worked_minutes=225,
        morning_status="present",
        afternoon_status="absent",
    )
    await _upsert_record(
        session, meera.id, date(2026, 12, 16), actor_id,
        location_id=office.id if office else None,
        location_name=office.name if office else "Office",
        check_in_at=ts(date(2026, 12, 16), 590),
        check_out_at=None,
        check_in_note="Working from office desk",
        worked_minutes=0,
        morning_status="present",
        afternoon_status="present",
    )
    rec_meera_duty = await _upsert_record(
        session, meera.id, date(2026, 12, 17), actor_id,
        location_id=site.id,
        location_name=site.name,
        morning_status="duty",
        morning_label=site.name,
        morning_pending=True,
        afternoon_status="duty",
        afternoon_label=site.name,
        afternoon_pending=True,
    )
    await _ensure_request(
        session, meera.id, "duty", date(2026, 12, 17), "full", "pending", actor_id,
        leave_key="duty", location_id=site.id, detail_label=site.name,
        reason="Slab inspection with vendor",
        detail_summary=f"On Duty · {site.name} · Slab inspection with vendor",
        attendance_record_id=rec_meera_duty.id,
    )
    rec_meera_priv = await _upsert_record(
        session, meera.id, date(2026, 12, 18), actor_id,
        morning_status="leave",
        morning_label="Earned Leave",
        afternoon_status="leave",
        afternoon_label="Earned Leave",
    )
    await _ensure_request(
        session, meera.id, "leave", date(2026, 12, 18), "full", "approved", actor_id,
        leave_key="priv", detail_label="Earned Leave", reason="Family travel",
        detail_summary="Earned Leave · Full day · Family travel",
        attendance_record_id=rec_meera_priv.id,
        reviewed_by=actor_id, reviewed_at=datetime.now(timezone.utc),
    )

    # 3. Kabir Shah (EMP-2026-0003): Keeps his real Dec 14-16 records (now with Dec 15 11AM-5PM fixed to Afternoon Present!), plus Flagged punch on Dec 11, Approved Medical Leave Dec 17, Pending Casual leave Dec 18
    rec_kabir_flag = await _upsert_record(
        session, kabir.id, date(2026, 12, 11), actor_id,
        location_id=office.id if office else None,
        location_name=office.name if office else "Office",
        check_in_at=ts(date(2026, 12, 11), 605),
        check_out_at=ts(date(2026, 12, 11), 1030),
        check_in_ip="49.37.8.120",
        check_in_distance_meters=215.4,
        is_flagged=True,
        flag_reason=f"Punch outside {office.name if office else 'Office'} verification rule · 215.4 m (limit 100 m)",
        worked_minutes=425,
        morning_status="present",
        morning_pending=True,
        afternoon_status="present",
        afternoon_pending=True,
    )
    await _ensure_request(
        session, kabir.id, "flag", date(2026, 12, 11), "morning", "pending", actor_id,
        location_id=office.id if office else None,
        detail_label=office.name if office else "Office",
        reason="GPS drifted near gate",
        detail_summary="Punch outside boundary · 215.4 m from office fence · IP 49.37.8.120 not matched",
        attendance_record_id=rec_kabir_flag.id,
    )
    rec_kabir_sick = await _upsert_record(
        session, kabir.id, date(2026, 12, 17), actor_id,
        morning_status="leave",
        morning_label="Medical Leave",
        afternoon_status="none",
    )
    await _ensure_request(
        session, kabir.id, "leave", date(2026, 12, 17), "morning", "approved", actor_id,
        leave_key="sick", detail_label="Medical Leave", reason="Dental appointment",
        detail_summary="Medical Leave · Morning · Dental appointment",
        attendance_record_id=rec_kabir_sick.id,
        reviewed_by=actor_id, reviewed_at=datetime.now(timezone.utc),
    )
    rec_kabir_cl = await _upsert_record(
        session, kabir.id, date(2026, 12, 18), actor_id,
        morning_status="leave",
        morning_label="Casual leave",
        morning_pending=True,
        afternoon_status="leave",
        afternoon_label="Casual leave",
        afternoon_pending=True,
    )
    await _ensure_request(
        session, kabir.id, "leave", date(2026, 12, 18), "full", "pending", actor_id,
        leave_key="casual", detail_label="Casual leave", reason="Outstation wedding",
        detail_summary="Casual leave · Full day · Outstation wedding",
        attendance_record_id=rec_kabir_cl.id,
    )

    # 4. Anaya Rao (EMP-2026-0004): Rejected flag (Dec 11), Unregularized Absent (Dec 14 -> alert!), Pending Regularization (Dec 15), Late half-day (Dec 16), Approved Casual leave (Dec 17)
    rec_anaya_rej_flag = await _upsert_record(
        session, anaya.id, date(2026, 12, 11), actor_id,
        location_id=office.id if office else None,
        location_name=office.name if office else "Office",
        check_in_at=ts(date(2026, 12, 11), 615),
        check_out_at=ts(date(2026, 12, 11), 1020),
        check_in_ip="49.37.8.201",
        check_in_distance_meters=620.0,
        is_flagged=False,
        flag_reason="Punch outside boundary · 620 m",
        worked_minutes=405,
        morning_status="absent",
        afternoon_status="absent",
    )
    await _ensure_request(
        session, anaya.id, "flag", date(2026, 12, 11), "morning", "rejected", actor_id,
        location_id=office.id if office else None,
        detail_label=office.name if office else "Office",
        detail_summary="Punch outside boundary · 620 m from office · IP 49.37.8.201 not matched",
        attendance_record_id=rec_anaya_rej_flag.id,
        reviewed_by=actor_id, reviewed_at=datetime.now(timezone.utc),
        review_note="Punch recorded far outside office geofence without prior On Duty approval",
    )
    # Dec 14 intentionally has NO record so Anaya shows an unregularized Absent day + Regularize alert
    rec_anaya_reg = await _upsert_record(
        session, anaya.id, date(2026, 12, 15), actor_id,
        morning_status="absent",
        afternoon_status="absent",
        reg_pending=True,
    )
    await _ensure_request(
        session, anaya.id, "reg", date(2026, 12, 15), "full", "pending", actor_id,
        detail_label="Regularization",
        reason="Biometric sync missed check-in",
        detail_summary="Regularization · 10:00 AM to 5:00 PM · Biometric sync missed check-in",
        requested_in_minutes=600,
        requested_out_minutes=1020,
        attendance_record_id=rec_anaya_reg.id,
    )
    await _upsert_record(
        session, anaya.id, date(2026, 12, 16), actor_id,
        location_id=office.id if office else None,
        location_name=office.name if office else "Office",
        check_in_at=ts(date(2026, 12, 16), 660),
        check_out_at=ts(date(2026, 12, 16), 1005),
        worked_minutes=345,
        morning_status="absent",
        afternoon_status="present",
    )
    rec_anaya_cl = await _upsert_record(
        session, anaya.id, date(2026, 12, 17), actor_id,
        morning_status="leave",
        morning_label="Casual leave",
        afternoon_status="leave",
        afternoon_label="Casual leave",
    )
    await _ensure_request(
        session, anaya.id, "leave", date(2026, 12, 17), "full", "approved", actor_id,
        leave_key="casual", detail_label="Casual leave", reason="Home maintenance",
        detail_summary="Casual leave · Full day · Home maintenance",
        attendance_record_id=rec_anaya_cl.id,
        reviewed_by=actor_id, reviewed_at=datetime.now(timezone.utc),
    )

    await session.commit()
    return {"employees": len(employees), "seeded": 1}


async def main() -> None:
    from yo.core.database import AsyncSessionLocal, engine

    async with AsyncSessionLocal() as session:
        result = await seed_attendance_samples(session)
        print("Attendance sample seed complete:", result)
    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
