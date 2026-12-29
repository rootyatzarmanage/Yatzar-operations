import type {
  PayrollAttendance,
  PayrollLineItem,
  PayrollProfile,
  PayrollRun,
  PayrollRunDetails,
} from "@/api/payroll";
import type { DropdownOption } from "@/api/options";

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

export const SALARY_TEMPLATES: {
  id: string;
  label: string;
  items: PayrollLineItem[];
}[] = [
  {
    id: "engineering",
    label: "Engineering · ₹55,000",
    items: [
      { name: "Basic", amount: 30000 },
      { name: "House rent allowance (HRA)", amount: 15000 },
      { name: "Other allowance", amount: 10000 },
    ],
  },
  {
    id: "operations",
    label: "Operations · ₹22,000",
    items: [
      { name: "Basic", amount: 14000 },
      { name: "House rent allowance (HRA)", amount: 5000 },
      { name: "Other allowance", amount: 3000 },
    ],
  },
  {
    id: "standard",
    label: "Standard · ₹30,000",
    items: [
      { name: "Basic", amount: 15000 },
      { name: "House rent allowance (HRA)", amount: 9000 },
      { name: "Other allowance", amount: 6000 },
    ],
  },
];

export type SalaryTemplateOption = {
  id: string;
  name: string;
  label: string;
  items: PayrollLineItem[];
  monthlyGross: number;
};

export function parseSalaryTemplateItems(
  description: string | null | undefined,
): PayrollLineItem[] {
  if (!description) return [];
  try {
    const parsed: unknown = JSON.parse(description);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is { name?: unknown; amount?: unknown } =>
          Boolean(item && typeof item === "object"),
      )
      .map((item) => ({
        name: String(item.name ?? "").trim(),
        amount: round2(Number(item.amount ?? 0)),
      }))
      .filter((item) => item.name.length > 0 && item.amount >= 0);
  } catch {
    return [];
  }
}

export function buildSalaryTemplateOptions(
  options: DropdownOption[],
): SalaryTemplateOption[] {
  return options.map((opt) => {
    const items = parseSalaryTemplateItems(opt.description);
    const monthlyGross = round2(
      items.reduce((sum, item) => sum + item.amount, 0),
    );
    return {
      id: opt.value,
      name: opt.value,
      label: `${opt.value} · ${formatMoney(monthlyGross)}`,
      items,
      monthlyGross,
    };
  });
}

export function matchSalaryTemplateName(
  earnings: PayrollLineItem[],
  templates: SalaryTemplateOption[],
): string {
  const norm = (rows: PayrollLineItem[]) =>
    rows
      .map((r) => `${r.name.trim().toLowerCase()}:${round2(r.amount)}`)
      .join("|");
  const currentKey = norm(earnings);
  if (!currentKey) return "";
  const found = templates.find(
    (tpl) => tpl.items.length > 0 && norm(tpl.items) === currentKey,
  );
  return found?.name ?? "";
}

export function defaultEarningsFromProfile(profile: PayrollProfile): PayrollLineItem[] {
  if (Array.isArray(profile.earnings) && profile.earnings.length > 0) {
    return profile.earnings.map((row) => ({
      name: String(row.name ?? ""),
      amount: round2(Number(row.amount ?? 0)),
    }));
  }
  return [
    { name: "Basic", amount: round2(profile.basic) },
    { name: "House rent allowance (HRA)", amount: round2(profile.hra) },
    { name: "Other allowance", amount: round2(profile.allowance) },
  ];
}

export function validatePayrollLines(
  rows: PayrollLineItem[],
  requirePositiveTotal = false,
): string | null {
  const seen = new Set<string>();
  let total = 0;
  for (const row of rows) {
    const clean = row.name.trim().replace(/\s+/g, " ");
    if (!clean || clean.length > 64) {
      return "Component names must contain 1 to 64 characters.";
    }
    const key = clean.toLowerCase();
    if (seen.has(key)) {
      return "Each component must have a unique name.";
    }
    seen.add(key);
    if (!Number.isFinite(row.amount) || row.amount < 0) {
      return "Amounts must be non-negative.";
    }
    total += round2(row.amount);
  }
  if (requirePositiveTotal && round2(total) <= 0) {
    return "Monthly gross must be greater than zero.";
  }
  return null;
}

export function formatEmploymentPeriod(
  dateOfJoining: string | null | undefined,
  attendance: PayrollAttendance,
  payrollMonth: string,
): string {
  if (attendance.eligible_days <= 0) {
    return `Outside ${formatMonthLabel(payrollMonth)}`;
  }
  const monthPrefix = payrollMonth.slice(0, 7);
  const firstDay =
    dateOfJoining && dateOfJoining.slice(0, 7) === monthPrefix
      ? Number(dateOfJoining.slice(8, 10)) || 1
      : 1;
  const lastDay = attendance.days_in_month;
  return `${firstDay}–${lastDay} ${formatMonthLabel(payrollMonth)}`;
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
  refreshAttendanceLeave = run?.status !== "published",
): Required<
  Pick<
    PayrollRunDetails,
    | "earnings"
    | "deductions"
    | "bonus"
    | "adjustment"
    | "paid_leave_days"
    | "unpaid_leave_days"
    | "sick_document_loss_days"
    | "leave_without_pay_days"
    | "attendance_absence_days"
    | "unpaid_absence_days"
    | "note"
    | "attendance_verified"
    | "pay_verified"
  >
> {
  const details = run?.details ?? {};
  const savedSickLoss = details.sick_document_loss_days ?? 0;
  const attendanceSickLoss = attendance.sick_document_loss_days ?? 0;
  const sickLoss = refreshAttendanceLeave ? attendanceSickLoss : savedSickLoss;
  const savedUnpaidLoss = details.leave_without_pay_days ?? 0;
  const attendanceUnpaidLoss = attendance.leave_without_pay_days ?? 0;
  const unpaidLoss = refreshAttendanceLeave ? attendanceUnpaidLoss : savedUnpaidLoss;
  const savedAutoLoss = savedSickLoss + savedUnpaidLoss;
  const attendanceAutoLoss = attendanceSickLoss + attendanceUnpaidLoss;
  const autoLoss = sickLoss + unpaidLoss;
  const autoLossChange = autoLoss - savedAutoLoss;
  const derivedAbsence = Math.max(0, attendance.absent_days - attendanceAutoLoss);
  const absenceBaseline = details.attendance_absence_days;
  const savedAbsence = details.unpaid_absence_days;
  // Record the attendance baseline separately so a day reclassified as unpaid
  // leave is removed from ordinary absence while keeping manual adjustments.
  const unpaidAbsence = savedAbsence === undefined ? derivedAbsence
    : !refreshAttendanceLeave ? savedAbsence
    : absenceBaseline !== undefined ? Math.max(0, savedAbsence + derivedAbsence - absenceBaseline)
    : autoLossChange > 0 ? Math.min(savedAbsence, derivedAbsence) : savedAbsence;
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
      typeof details.paid_leave_days === "number"
        ? Math.max(0, details.paid_leave_days - autoLossChange)
        : attendance.leave_days + (refreshAttendanceLeave ? 0 : attendanceAutoLoss - savedAutoLoss),
    unpaid_leave_days: Math.max(0, (details.unpaid_leave_days ?? 0) - savedAutoLoss) + autoLoss,
    sick_document_loss_days: sickLoss,
    leave_without_pay_days: unpaidLoss,
    attendance_absence_days: refreshAttendanceLeave ? derivedAbsence : (absenceBaseline ?? derivedAbsence),
    unpaid_absence_days: unpaidAbsence,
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
  const paidLeaveDays = Math.max(
    0,
    Number(details.paid_leave_days ?? attendance.leave_days),
  );
  const automaticUnpaidDays = (details.sick_document_loss_days ?? attendance.sick_document_loss_days ?? 0)
    + (details.leave_without_pay_days ?? attendance.leave_without_pay_days ?? 0);
  const unpaidLeaveDays = Math.max(
    automaticUnpaidDays,
    Number(details.unpaid_leave_days ?? 0),
  );
  const unpaidAbsenceDays = Math.max(
    0,
    Number(details.unpaid_absence_days ?? attendance.absent_days - automaticUnpaidDays),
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
