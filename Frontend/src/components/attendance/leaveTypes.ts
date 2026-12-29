import type { AttendanceLeaveType } from "@/api/attendance";

export const leaveLabels: Record<AttendanceLeaveType, string> = {
  casual: "Casual Leave",
  priv: "Earned Leave",
  lwp: "Leave Without Pay",
  paternity: "Paternity Leave",
  maternity: "Maternity Leave",
  sabbatical: "Sabbatical Leave",
  sick: "Sick Leave",
  duty: "On Duty",
};

export const paidLeaveAllowances = [
  { key: "casual", annualKey: "casual_leave_days", monthlyKey: "max_casual_leave_days" },
  { key: "priv", annualKey: "privilege_leave_days", monthlyKey: "max_privilege_leave_days" },
  { key: "paternity", annualKey: "paternity_leave_days", monthlyKey: "max_paternity_leave_days" },
  { key: "maternity", annualKey: "maternity_leave_days", monthlyKey: "max_maternity_leave_days" },
  { key: "sabbatical", annualKey: "sabbatical_leave_days", monthlyKey: "max_sabbatical_leave_days" },
  { key: "sick", annualKey: "sick_leave_days", monthlyKey: "max_sick_leave_days" },
  { key: "duty", annualKey: "on_duty_days", monthlyKey: "max_on_duty_days" },
] as const;
