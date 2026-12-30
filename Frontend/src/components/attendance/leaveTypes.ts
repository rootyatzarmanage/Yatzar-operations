import type { AttendanceLeaveType, EmployeeLeavePolicy } from "@/api/attendance";

export const leaveLabels: Record<AttendanceLeaveType, string> = {
  casual: "Casual Leave",
  priv: "Earned Leave",
  lwp: "Leave Without Pay",
  paternity: "Paternity Leave",
  maternity: "Maternity Leave",
  sabbatical: "Sabbatical Leave",
  sick: "Medical Leave",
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

export function casualDaysRemaining(policy: EmployeeLeavePolicy): number {
  return Math.max(0, policy.monthly.max_casual_leave_days - policy.monthly_used.casual - policy.monthly_pending.casual);
}

export function earnedLeaveAllowance(policy: EmployeeLeavePolicy): number {
  return Math.min(policy.earned_leave_credit_days ?? 0, policy.yearly.privilege_leave_days);
}

export function earnedLeaveRemaining(policy: EmployeeLeavePolicy, monthly = false): number {
  const yearly = earnedLeaveAllowance(policy) - policy.yearly_used.priv - policy.yearly_pending.priv;
  if (!monthly) return Math.max(0, yearly);
  const month = policy.monthly.max_privilege_leave_days - policy.monthly_used.priv - policy.monthly_pending.priv;
  return Math.max(0, Math.min(yearly, month));
}

export function formatLeaveDays(value: number): string {
  const quantity = Number.isInteger(value) ? String(value) : value.toFixed(1);
  return `${quantity} ${value > 0 && value <= 1 ? "day" : "days"}`;
}
