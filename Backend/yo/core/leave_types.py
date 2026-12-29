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
    "sick": "Sick Leave",
    "duty": "On Duty",
}
LEAVE_GENDERS = {"paternity": "male", "maternity": "female"}


def eligible_leave_types(gender: str | None) -> list[LeaveType]:
    normalized = (gender or "").strip().casefold()
    return [key for key in LEAVE_LABELS if key not in LEAVE_GENDERS or LEAVE_GENDERS[key] == normalized]
