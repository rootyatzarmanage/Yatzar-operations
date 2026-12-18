import type {
  PayrollAttendance,
  PayrollLineItem,
  PayrollProfile,
  PayrollRun,
  PayrollRunDetails,
} from "@/api/payroll";

export type ComputedPaySummary = {
  daysInMonth: number;
  eligibleDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  unpaidAbsenceDays: number;
  lossDays: number;
  payableDays: number;
  earnings: { name: string; monthly: number; earned: number }[];
  deductions: PayrollLineItem[];
  monthlyFixedTotal: number;
  earnedFixedTotal: number;
  bonus: number;
  adjustment: number;
  grossPay: number;
  totalDeductions: number;
  netPay: number;
};

export const RUN_STATUS_META: Record<
  string,
  { label: string; className: string }
> = {
  none: {
    label: "Not started",
    className:
      "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300",
  },
  draft: {
    label: "Draft",
    className:
      "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  },
  reviewed: {
    label: "Reviewed",
    className:
      "bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300",
  },
  approved: {
    label: "Approved",
    className:
      "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  },
  published: {
    label: "Published",
    className:
      "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
  },
};

export function round2(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export function formatMoney(value: number): string {
  const num = round2(value);
  return `₹${num.toLocaleString("en-IN", {
    minimumFractionDigits: Math.abs(num % 1) > 0.001 ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

export function formatMonthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  if (!y || !m) return month;
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function formatShortDate(value: string | null | undefined): string {
  if (!value) return "—";
  const datePart = value.slice(0, 10);
  const parsed = new Date(`${datePart}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function maskIdentifier(value: string | null | undefined): string {
  if (!value) return "—";
  const trimmed = value.trim();
  if (trimmed.length <= 4) return trimmed;
  return `•••• ${trimmed.slice(-4)}`;
}

export function defaultEarningsFromProfile(profile: PayrollProfile): PayrollLineItem[] {
  return [
    { name: "Basic", amount: round2(profile.basic) },
    { name: "House rent allowance (HRA)", amount: round2(profile.hra) },
    { name: "Other allowance", amount: round2(profile.allowance) },
  ];
}

export function defaultDeductionsFromProfile(profile: PayrollProfile): PayrollLineItem[] {
  return [
    { name: "Employee PF", amount: round2(profile.epf) },
    { name: "ESI", amount: round2(profile.esi) },
    { name: "Professional tax", amount: round2(profile.pt) },
    { name: "Income tax (TDS)", amount: round2(profile.tds) },
  ];
}

export function buildInitialRunDetails(
  profile: PayrollProfile,
  attendance: PayrollAttendance,
  run: PayrollRun | null,
): Required<
  Pick<
    PayrollRunDetails,
    | "earnings"
    | "deductions"
    | "bonus"
    | "adjustment"
    | "paid_leave_days"
    | "unpaid_leave_days"
    | "unpaid_absence_days"
    | "note"
    | "attendance_verified"
    | "pay_verified"
  >
> {
  const details = run?.details ?? {};
  const earnings =
    Array.isArray(details.earnings) && details.earnings.length > 0
      ? details.earnings.map((row) => ({
          name: String(row.name ?? ""),
          amount: round2(Number(row.amount ?? 0)),
        }))
      : defaultEarningsFromProfile(profile);

  const deductions =
    Array.isArray(details.deductions) && details.deductions.length > 0
      ? details.deductions.map((row) => ({
          name: String(row.name ?? ""),
          amount: round2(Number(row.amount ?? 0)),
        }))
      : defaultDeductionsFromProfile(profile);

  return {
    earnings,
    deductions,
    bonus: round2(Number(details.bonus ?? 0)),
    adjustment: round2(Number(details.adjustment ?? 0)),
    paid_leave_days:
      typeof details.paid_leave_days === "number" ? details.paid_leave_days : 0,
    unpaid_leave_days:
      typeof details.unpaid_leave_days === "number"
        ? details.unpaid_leave_days
        : attendance.leave_days,
    unpaid_absence_days:
      typeof details.unpaid_absence_days === "number"
        ? details.unpaid_absence_days
        : attendance.absent_days,
    note: typeof details.note === "string" ? details.note : "",
    attendance_verified: Boolean(details.attendance_verified),
    pay_verified: Boolean(details.pay_verified),
  };
}

export function computePaySummary(
  attendance: PayrollAttendance,
  details: PayrollRunDetails,
): ComputedPaySummary {
  const daysInMonth = Math.max(1, attendance.days_in_month);
  const eligibleDays = Math.max(0, attendance.eligible_days);
  const paidLeaveDays = Math.max(0, Number(details.paid_leave_days ?? 0));
  const unpaidLeaveDays = Math.max(
    0,
    Number(details.unpaid_leave_days ?? attendance.leave_days),
  );
  const unpaidAbsenceDays = Math.max(
    0,
    Number(details.unpaid_absence_days ?? attendance.absent_days),
  );
  const lossDays = round2(unpaidLeaveDays + unpaidAbsenceDays);
  const payableDays = Math.max(0, round2(eligibleDays - lossDays));

  const rawEarnings = details.earnings ?? [];
  const earnings = rawEarnings.map((row) => {
    const monthly = round2(row.amount);
    const earned = round2((monthly * payableDays) / daysInMonth);
    return { name: row.name, monthly, earned };
  });

  const deductions = (details.deductions ?? []).map((row) => ({
    name: row.name,
    amount: round2(row.amount),
  }));

  const monthlyFixedTotal = round2(
    earnings.reduce((sum, item) => sum + item.monthly, 0),
  );
  const earnedFixedTotal = round2(
    earnings.reduce((sum, item) => sum + item.earned, 0),
  );
  const bonus = round2(Number(details.bonus ?? 0));
  const adjustment = round2(Number(details.adjustment ?? 0));
  const grossPay = round2(earnedFixedTotal + bonus + adjustment);
  const totalDeductions = round2(
    deductions.reduce((sum, item) => sum + item.amount, 0),
  );
  const netPay = round2(grossPay - totalDeductions);

  return {
    daysInMonth,
    eligibleDays,
    paidLeaveDays,
    unpaidLeaveDays,
    unpaidAbsenceDays,
    lossDays,
    payableDays,
    earnings,
    deductions,
    monthlyFixedTotal,
    earnedFixedTotal,
    bonus,
    adjustment,
    grossPay,
    totalDeductions,
    netPay,
  };
}
