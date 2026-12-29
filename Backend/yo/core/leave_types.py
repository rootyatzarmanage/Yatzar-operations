from datetime import date
from typing import Literal

LeaveRequestType = Literal["casual", "priv", "lwp", "paternity", "maternity", "sabbatical", "sick"]
LeaveType = Literal["casual", "priv", "lwp", "paternity", "maternity", "sabbatical", "sick", "duty"]

LEAVE_LABELS: dict[LeaveType, str] = {
    "casual": "Casual Leave",
    "priv": "Earned Leave",
    "lwp": "Leave Without Pay",
    "paternity": "Paternity Leave",
    "maternity": "Maternity Leave",
    "sabbatical": "Sabbatical Leave",
    "sick": "Medical Leave",
    "duty": "On Duty",
}
LEAVE_GENDERS = {"paternity": "male", "maternity": "female"}
LEAVE_TYPES_REQUIRING_ONE_YEAR = {"priv", "paternity", "maternity", "sabbatical", "sick"}


CASUAL_DAYS_PER_MONTH = 1
CASUAL_DAYS_PER_YEAR = 12
MEDICAL_DAYS_PER_MONTH = 1
MEDICAL_DAYS_PER_YEAR = 12


def one_year_eligibility_date(joining_date: date | None) -> date | None:
    if joining_date is None or joining_date.year == date.max.year:
        return None
    try:
        return joining_date.replace(year=joining_date.year + 1)
    except ValueError:
        return joining_date.replace(year=joining_date.year + 1, day=28)


def eligible_leave_types(
    gender: str | None, joining_date: date | None, today: date,
) -> list[LeaveType]:
    normalized = (gender or "").strip().casefold()
    eligibility_date = one_year_eligibility_date(joining_date)
    completed_one_year = eligibility_date is not None and today >= eligibility_date
    return [
        key for key in LEAVE_LABELS
        if (key not in LEAVE_GENDERS or LEAVE_GENDERS[key] == normalized)
        and (key not in LEAVE_TYPES_REQUIRING_ONE_YEAR or completed_one_year)
    ]
