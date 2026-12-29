import { useState } from "react";
import { Calendar, Eye, FileText, Plus, Trash2, Wallet, X } from "lucide-react";
import {
  getAdminEmployeeMonthlySummary,
  type AttendanceDaySummary,
} from "@/api/attendance";
import type {
  PayrollEmployeeMonth,
  PayrollLineItem,
  PayrollRunPayload,
  PayrollRunStatus,
} from "@/api/payroll";
import { AttendanceMonthCalendar } from "@/components/attendance/AttendanceMonthCalendar";
import {
  buildInitialRunDetails,
  computePaySummary,
  formatEmploymentPeriod,
  formatMoney,
  formatMonthLabel,
  round2,
  validatePayrollLines,
} from "@/components/payroll/payrollMath";
import { PayslipPreviewSheet } from "@/components/payroll/PayslipPreviewSheet";

type PayrollRunEditorProps = {
  item: PayrollEmployeeMonth;
  payrollMonth: string;
  saving: boolean;
  onBack: (isDirty: boolean) => void;
  onSaveRun: (
    employeeId: string,
    payload: PayrollRunPayload,
  ) => Promise<void>;
  onDiscardDraft?: (runId: string) => void;
  onOpenProfile: () => void;
};

type EditorStep = 0 | 1 | 2;

export function PayrollRunEditor({
  item,
  payrollMonth,
  saving,
  onBack,
  onSaveRun,
  onDiscardDraft,
  onOpenProfile,
}: PayrollRunEditorProps) {
  const { employee, profile, attendance, run } = item;
  const currentStatus: PayrollRunStatus = run?.status ?? "draft";
  const version = run?.version ?? 1;

  const [step, setStep] = useState<EditorStep>(0);
  const [details, setDetails] = useState(() =>
    buildInitialRunDetails(profile, attendance, run),
  );
  const [changed, setChanged] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCalendarModal, setShowCalendarModal] = useState(false);
  const [calendarDays, setCalendarDays] = useState<AttendanceDaySummary[]>(
    () => attendance.days ?? [],
  );
  const [loadingCalendar, setLoadingCalendar] = useState(false);

  const openAttendanceCalendar = async () => {
    setShowCalendarModal(true);
    if (calendarDays.length > 0) return;
    setLoadingCalendar(true);
    try {
      const monthly = await getAdminEmployeeMonthlySummary(
        employee.id,
        payrollMonth,
      );
      setCalendarDays(monthly.days);
    } catch {
      // Keep empty list if fetch fails; summary totals remain visible
    } finally {
      setLoadingCalendar(false);
    }
  };

  const summary = computePaySummary(attendance, details);
  const employmentPeriod = formatEmploymentPeriod(
    employee.date_of_joining,
    attendance,
    payrollMonth,
  );
  const reasonRequired =
    summary.bonus !== 0 ||
    summary.adjustment !== 0 ||
    version > 1 ||
    changed;

  const updateLine = (
    kind: "earnings" | "deductions",
    index: number,
    patch: Partial<PayrollLineItem>,
  ) => {
    setChanged(true);
    setError(null);
    setDetails((prev) => {
      const next = [...prev[kind]];
      next[index] = { ...next[index], ...patch };
      return { ...prev, [kind]: next, pay_verified: false };
    });
  };

  const addLine = (kind: "earnings" | "deductions") => {
    setChanged(true);
    setError(null);
    setDetails((prev) => ({
      ...prev,
      [kind]: [...prev[kind], { name: "", amount: 0 }],
      pay_verified: false,
    }));
  };

  const removeLine = (kind: "earnings" | "deductions", index: number) => {
    setChanged(true);
    setError(null);
    setDetails((prev) => ({
      ...prev,
      [kind]: prev[kind].filter((_, idx) => idx !== index),
      pay_verified: false,
    }));
  };

  const validateStep = (
    targetStep: number,
    requireConfirm: boolean,
  ): string | null => {
    if (summary.eligibleDays <= 0) {
      return "Check the employee’s joining date; there are no eligible days in this payroll month.";
    }
    const totalLeaveAndAbsence =
      summary.paidLeaveDays +
      summary.unpaidLeaveDays +
      summary.unpaidAbsenceDays;
    if (
      !Number.isInteger(summary.paidLeaveDays * 2) ||
      !Number.isInteger(summary.unpaidLeaveDays * 2) ||
      !Number.isInteger(summary.unpaidAbsenceDays * 2)
    ) {
      return "Use whole or half days, starting at zero.";
    }
    if (totalLeaveAndAbsence > summary.eligibleDays) {
      return `Leave and absence together cannot exceed ${summary.eligibleDays} eligible days.`;
    }
    if (requireConfirm && !details.attendance_verified) {
      return "Attendance verification is required.";
    }
    if (targetStep === 0) return null;

    const earningsErr = validatePayrollLines(details.earnings, true);
    if (earningsErr) return earningsErr;
    const deductionsErr = validatePayrollLines(details.deductions, false);
    if (deductionsErr) return deductionsErr;

    if (summary.grossPay < 0 || summary.netPay < 0) {
      return "Net pay cannot be negative. Check the deductions and adjustments.";
    }
    if (requireConfirm && reasonRequired && !details.note.trim()) {
      return "Reason for changes is required.";
    }
    if (requireConfirm && !details.pay_verified) {
      return "Earnings and deductions verification is required.";
    }
    return null;
  };

  const goToStep = (targetStep: EditorStep) => {
    setError(null);
    if (targetStep > step) {
      const err = validateStep(targetStep - 1, true);
      if (err) {
        if (targetStep === 2 && step === 0 && details.attendance_verified) {
          setStep(1);
        }
        setError(err);
        return;
      }
    }
    setStep(targetStep);
  };

  const submitStatus = async (targetStatus: PayrollRunStatus) => {
    setError(null);
    if (targetStatus === "draft") {
      const draftErr =
        validatePayrollLines(details.earnings, false) ||
        validatePayrollLines(details.deductions, false);
      if (draftErr) {
        setError(draftErr);
        return;
      }
    } else {
      const fullErr = validateStep(2, true);
      if (fullErr) {
        setError(fullErr);
        return;
      }
    }

    try {
      await onSaveRun(employee.id, {
        payroll_month: payrollMonth,
        status: targetStatus,
        gross_pay: summary.grossPay,
        total_deductions: summary.totalDeductions,
        net_pay: summary.netPay,
        details: {
          ...details,
          earnings: details.earnings.map((row) => ({
            name: row.name.trim().replace(/\s+/g, " ") || "Component",
            amount: round2(row.amount),
          })),
          deductions: details.deductions.map((row) => ({
            name: row.name.trim().replace(/\s+/g, " ") || "Deduction",
            amount: round2(row.amount),
          })),
          note: details.note.trim(),
        },
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save payroll run.",
      );
    }
  };

  const attendanceLiveIssue = validateStep(0, false);
  const payLiveIssue = validateStep(1, false);

  return (
    <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-5 py-4 dark:border-gray-800">
        <div>
          <h2 className="text-base font-semibold text-gray-900 dark:text-white">
            Review payslip
          </h2>
          <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
            {employee.employee_name} · {employee.employee_code}
            {employee.department ? ` · ${employee.department}` : ""} ·{" "}
            {formatMonthLabel(payrollMonth)} · v{version} (
            {currentStatus.toUpperCase()})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onBack(changed)}
            className="h-9 rounded-lg border border-gray-300 px-3 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
          >
            Back to payroll
          </button>
          <button
            type="button"
            onClick={onOpenProfile}
            className="h-9 rounded-lg border border-gray-300 px-3 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
          >
            Salary in Teams
          </button>
          {run && currentStatus === "draft" && onDiscardDraft ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => onDiscardDraft(run.id)}
              className="h-9 rounded-lg border border-red-300 px-3 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-60 dark:border-red-800/60 dark:text-red-300 dark:hover:bg-red-950/30"
            >
              Discard draft
            </button>
          ) : null}
          <button
            type="button"
            disabled={saving}
            onClick={() => void submitStatus("draft")}
            className="h-9 rounded-lg border border-[#00a6f4] px-3 text-xs font-semibold text-[#0877ad] hover:bg-[#eff9ff] disabled:opacity-60 dark:text-[#66ceff] dark:hover:bg-[#00a6f4]/10"
          >
            {saving ? "Saving…" : "Save draft"}
          </button>
        </div>
      </div>

      <div className="no-print flex flex-wrap border-b border-gray-200 px-5 dark:border-gray-800">
        {(
          [
            [0, "Attendance", Calendar],
            [1, "Pay details", Wallet],
            [2, "Preview", FileText],
          ] as const
        ).map(([stepIdx, label, Icon]) => (
          <button
            key={stepIdx}
            type="button"
            onClick={() => goToStep(stepIdx)}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-3.5 text-sm font-medium transition-colors ${
              step === stepIdx
                ? "border-[#00a6f4] text-[#0877ad] dark:text-[#66ceff]"
                : "border-transparent text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200"
            }`}
          >
            <Icon className="size-4" />
            {label}
          </button>
        ))}
      </div>

      <div className="space-y-5 p-5 sm:p-6">
        {attendance.pending_days > 0 ? (
          <div className="no-print rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
            Attendance notice: {attendance.pending_days} pending day(s) in DB
            attendance approvals for this employee.
          </div>
        ) : null}

        {step === 0 ? (
          <div className="space-y-5">
            <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-3.5 text-xs text-gray-600 dark:border-gray-800 dark:bg-gray-800/40 dark:text-gray-300">
              DB Attendance snapshot: Present {attendance.present_days}d · On-duty{" "}
              {attendance.duty_days}d · Holidays {attendance.holiday_days}d ·
              Weekends {attendance.weekend_days}d · Approved leave{" "}
              {attendance.leave_days}d · Unpaid absence {attendance.absent_days}d
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-700 dark:text-gray-300">
                  Paid leave (days)
                </label>
                <input
                  type="number"
                  min={0}
                  max={summary.eligibleDays}
                  step="0.5"
                  value={details.paid_leave_days}
                  onChange={(e) => {
                    setChanged(true);
                    setError(null);
                    setDetails((prev) => ({
                      ...prev,
                      paid_leave_days: Math.max(0, Number(e.target.value) || 0),
                      attendance_verified: false,
                    }));
                  }}
                  className="h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-700 dark:text-gray-300">
                  Unpaid leave (days)
                </label>
                <input
                  type="number"
                  min={details.sick_document_loss_days + details.leave_without_pay_days}
                  max={summary.eligibleDays}
                  step="0.5"
                  value={details.unpaid_leave_days}
                  onChange={(e) => {
                    setChanged(true);
                    setError(null);
                    setDetails((prev) => ({
                      ...prev,
                      unpaid_leave_days: Math.max(
                        prev.sick_document_loss_days + prev.leave_without_pay_days,
                        Number(e.target.value) || 0,
                      ),
                      attendance_verified: false,
                    }));
                  }}
                  className="h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                />
                  {details.leave_without_pay_days > 0 && (
                    <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                      Includes {details.leave_without_pay_days} approved Leave Without Pay day(s).
                    </p>
                  )}
                  {details.sick_document_loss_days > 0 && (
                    <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                      Includes {details.sick_document_loss_days} day(s) of Medical Leave without proof.
                    </p>
                  )}
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-700 dark:text-gray-300">
                  Unpaid absence (days)
                </label>
                <input
                  type="number"
                  min={0}
                  max={summary.eligibleDays}
                  step="0.5"
                  value={details.unpaid_absence_days}
                  onChange={(e) => {
                    setChanged(true);
                    setError(null);
                    setDetails((prev) => ({
                      ...prev,
                      unpaid_absence_days: Math.max(
                        0,
                        Number(e.target.value) || 0,
                      ),
                      attendance_verified: false,
                    }));
                  }}
                  className="h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-700 dark:text-gray-300">
                  Employment period
                </label>
                <input
                  type="text"
                  readOnly
                  value={employmentPeriod}
                  className="h-10 w-full rounded-lg border border-gray-200 bg-gray-100 px-3 text-sm text-gray-600 dark:border-gray-700 dark:bg-gray-800/60 dark:text-gray-300"
                />
              </div>
            </div>

            {attendanceLiveIssue ? (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
              >
                {attendanceLiveIssue}
              </div>
            ) : (
              <div className="relative rounded-xl bg-[#eff9ff] p-4 pr-12 dark:bg-[#00a6f4]/10">
                <button
                  type="button"
                  onClick={() => void openAttendanceCalendar()}
                  aria-label="View attendance calendar"
                  title="View daily attendance calendar"
                  className="absolute right-3 top-3 inline-flex size-8 items-center justify-center rounded-lg border border-[#00a6f4]/30 bg-white/90 text-[#0877ad] shadow-xs transition hover:bg-white dark:border-[#00a6f4]/40 dark:bg-gray-900/90 dark:text-[#66ceff] dark:hover:bg-gray-900"
                >
                  <Eye className="size-4" />
                </button>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div>
                    <div className="text-xs text-gray-500 dark:text-gray-400">
                      Days in month
                    </div>
                    <div className="text-lg font-semibold text-gray-900 dark:text-white">
                      {summary.daysInMonth}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-gray-500 dark:text-gray-400">
                      Eligible days
                    </div>
                    <div className="text-lg font-semibold text-gray-900 dark:text-white">
                      {summary.eligibleDays}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-gray-500 dark:text-gray-400">
                      Loss of pay (days)
                    </div>
                    <div className="text-lg font-semibold text-gray-900 dark:text-white">
                      {summary.lossDays}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-gray-500 dark:text-gray-400">
                      Payable days
                    </div>
                    <div className="text-lg font-semibold text-[#0877ad] dark:text-[#66ceff]">
                      {summary.payableDays}
                    </div>
                  </div>
                </div>
              </div>
            )}

            <label className="flex cursor-pointer items-center gap-2.5 text-sm text-gray-800 dark:text-gray-200">
              <input
                type="checkbox"
                checked={details.attendance_verified}
                onChange={(e) => {
                  setError(null);
                  setDetails((prev) => ({
                    ...prev,
                    attendance_verified: e.target.checked,
                  }));
                }}
                className="size-4 accent-[#00a6f4]"
              />
              Attendance verified
            </label>
          </div>
        ) : null}

        {step === 1 ? (
          <div className="space-y-5">
            {summary.monthlyFixedTotal <= 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                <span>
                  No base salary configured yet in Yatzar Team for this
                  employee.
                </span>
                <button
                  type="button"
                  onClick={onOpenProfile}
                  className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                >
                  Configure in Yatzar Team
                </button>
              </div>
            ) : null}

            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
                  Fixed earnings
                </h3>
                <button
                  type="button"
                  onClick={() => addLine("earnings")}
                  className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
                >
                  <Plus className="size-3.5" /> Add earning
                </button>
              </div>
              <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 text-xs text-gray-500 dark:bg-gray-800/70 dark:text-gray-400">
                    <tr>
                      <th className="px-3 py-2.5 text-left font-medium">
                        Earnings
                      </th>
                      <th className="px-3 py-2.5 text-right font-medium">
                        Monthly (₹)
                      </th>
                      <th className="px-3 py-2.5 text-right font-medium">
                        Earned (₹)
                      </th>
                      <th className="w-12 px-2 py-2.5" />
                    </tr>
                  </thead>
                  <tbody>
                    {details.earnings.map((row, idx) => (
                      <tr
                        key={idx}
                        className="border-t border-gray-100 dark:border-gray-800"
                      >
                        <td className="px-3 py-2">
                          <input
                            type="text"
                            maxLength={64}
                            value={row.name}
                            onChange={(e) =>
                              updateLine("earnings", idx, {
                                name: e.target.value,
                              })
                            }
                            className="h-9 w-full rounded-md border border-gray-300 bg-white px-2.5 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={row.amount}
                            onChange={(e) =>
                              updateLine("earnings", idx, {
                                amount: Math.max(
                                  0,
                                  Number(e.target.value) || 0,
                                ),
                              })
                            }
                            className="h-9 w-full rounded-md border border-gray-300 bg-white px-2.5 text-right text-sm tabular-nums dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                          />
                        </td>
                        <td className="px-3 py-2 text-right font-medium tabular-nums">
                          {formatMoney(summary.earnings[idx]?.earned ?? 0)}
                        </td>
                        <td className="px-2 py-2 text-center">
                          <button
                            type="button"
                            onClick={() => removeLine("earnings", idx)}
                            aria-label="Remove earning"
                            className="rounded p-1 text-gray-400 hover:text-red-600"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                    <tr className="border-t border-gray-200 bg-gray-50/80 font-semibold dark:border-gray-800 dark:bg-gray-800/40">
                      <td className="px-3 py-2.5">Fixed earnings</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {formatMoney(summary.monthlyFixedTotal)}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {formatMoney(summary.earnedFixedTotal)}
                      </td>
                      <td />
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-700 dark:text-gray-300">
                  One-time bonus (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={details.bonus}
                  onChange={(e) => {
                    setChanged(true);
                    setError(null);
                    setDetails((prev) => ({
                      ...prev,
                      bonus: Math.max(0, Number(e.target.value) || 0),
                      pay_verified: false,
                    }));
                  }}
                  className="h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm tabular-nums dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-700 dark:text-gray-300">
                  Other adjustment (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={details.adjustment}
                  onChange={(e) => {
                    setChanged(true);
                    setError(null);
                    setDetails((prev) => ({
                      ...prev,
                      adjustment: Number(e.target.value) || 0,
                      pay_verified: false,
                    }));
                  }}
                  className="h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm tabular-nums dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                />
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
                  Employee deductions
                </h3>
                <button
                  type="button"
                  onClick={() => addLine("deductions")}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#00a6f4] px-2.5 py-1 text-xs font-medium text-[#0877ad] hover:bg-[#eff9ff] dark:border-[#00a6f4]/50 dark:text-[#66ceff] dark:hover:bg-[#00a6f4]/10"
                >
                  <Plus className="size-3.5" /> Add deduction
                </button>
              </div>
              <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 text-xs text-gray-500 dark:bg-gray-800/70 dark:text-gray-400">
                    <tr>
                      <th className="px-3 py-2.5 text-left font-medium">
                        Deduction name
                      </th>
                      <th className="w-44 px-3 py-2.5 text-right font-medium">
                        Amount (₹)
                      </th>
                      <th className="w-12 px-2 py-2.5" />
                    </tr>
                  </thead>
                  <tbody>
                    {details.deductions.length === 0 ? (
                      <tr>
                        <td
                          colSpan={3}
                          className="px-4 py-5 text-center text-xs text-gray-400"
                        >
                          No deductions
                        </td>
                      </tr>
                    ) : (
                      details.deductions.map((row, idx) => (
                        <tr
                          key={idx}
                          className="border-t border-gray-100 dark:border-gray-800"
                        >
                          <td className="px-3 py-2">
                            <input
                              type="text"
                              maxLength={64}
                              placeholder="Component name"
                              value={row.name}
                              onChange={(e) =>
                                updateLine("deductions", idx, {
                                  name: e.target.value,
                                })
                              }
                              className="h-9 w-full rounded-md border border-gray-300 bg-white px-2.5 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              placeholder="0.00"
                              value={row.amount}
                              onChange={(e) =>
                                updateLine("deductions", idx, {
                                  amount: Math.max(
                                    0,
                                    Number(e.target.value) || 0,
                                  ),
                                })
                              }
                              className="h-9 w-full rounded-md border border-gray-300 bg-white px-2.5 text-right text-sm tabular-nums dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                            />
                          </td>
                          <td className="px-2 py-2 text-center">
                            <button
                              type="button"
                              onClick={() => removeLine("deductions", idx)}
                              aria-label="Remove deduction"
                              className="rounded p-1 text-gray-400 hover:text-red-600"
                            >
                              <Trash2 className="size-4" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                    <tr className="border-t border-gray-200 bg-gray-50/80 font-semibold dark:border-gray-800 dark:bg-gray-800/40">
                      <td className="px-3 py-2.5">Total deductions</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {formatMoney(summary.totalDeductions)}
                      </td>
                      <td />
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-gray-700 dark:text-gray-300">
                Reason for changes{reasonRequired ? " *" : ""}
              </label>
              <input
                type="text"
                maxLength={250}
                value={details.note}
                onChange={(e) => {
                  setError(null);
                  setDetails((prev) => ({ ...prev, note: e.target.value }));
                }}
                placeholder={
                  reasonRequired
                    ? "Required when bonus, adjustment, or edits are applied"
                    : "Optional remark stored in payroll run"
                }
                className="h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
              />
            </div>

            {payLiveIssue ? (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
              >
                {payLiveIssue}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#eff9ff] p-4 dark:bg-[#00a6f4]/10 sm:grid-cols-4">
                <div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">
                    Monthly gross
                  </div>
                  <div className="text-base font-semibold">
                    {formatMoney(summary.monthlyFixedTotal)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">
                    Earned gross
                  </div>
                  <div className="text-base font-semibold">
                    {formatMoney(summary.grossPay)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">
                    Deductions
                  </div>
                  <div className="text-base font-semibold">
                    {formatMoney(summary.totalDeductions)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">
                    Net pay
                  </div>
                  <div className="text-base font-bold text-[#0877ad] dark:text-[#66ceff]">
                    {formatMoney(summary.netPay)}
                  </div>
                </div>
              </div>
            )}

            <label className="flex cursor-pointer items-center gap-2.5 text-sm text-gray-800 dark:text-gray-200">
              <input
                type="checkbox"
                checked={details.pay_verified}
                onChange={(e) => {
                  setError(null);
                  setDetails((prev) => ({
                    ...prev,
                    pay_verified: e.target.checked,
                  }));
                }}
                className="size-4 accent-[#00a6f4]"
              />
              Earnings and deductions verified
            </label>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="space-y-4">
            <PayslipPreviewSheet
              employee={employee}
              profile={profile}
              payrollMonth={payrollMonth}
              summary={summary}
              run={run}
              statusOverride={currentStatus}
              adminNote={details.note}
            />
          </div>
        ) : null}

        {error ? (
          <div
            role="alert"
            className="no-print rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
          >
            {error}
          </div>
        ) : null}

        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 pt-4 dark:border-gray-800">
          <div>
            {step > 0 ? (
              <button
                type="button"
                onClick={() => goToStep((step - 1) as EditorStep)}
                className="h-10 rounded-lg border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
              >
                Back
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {step === 0 ? (
              <button
                type="button"
                onClick={() => goToStep(1)}
                className="h-10 rounded-lg bg-[#00a6f4] px-5 text-sm font-semibold text-white hover:bg-[#028fcf]"
              >
                Next
              </button>
            ) : step === 1 ? (
              <button
                type="button"
                onClick={() => goToStep(2)}
                className="h-10 rounded-lg bg-[#00a6f4] px-5 text-sm font-semibold text-white hover:bg-[#028fcf]"
              >
                Preview payslip
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={() => void submitStatus("reviewed")}
                className="h-10 rounded-lg bg-[#00a6f4] px-5 text-sm font-semibold text-white hover:bg-[#028fcf] disabled:opacity-60"
              >
                {saving ? "Saving…" : "Mark as reviewed"}
              </button>
            )}
          </div>
        </div>
      </div>

      {showCalendarModal ? (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs sm:p-5"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowCalendarModal(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="payroll-attendance-calendar-title"
            className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xl dark:border-gray-800 dark:bg-gray-900"
          >
            <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4 dark:border-gray-800">
              <div>
                <h3
                  id="payroll-attendance-calendar-title"
                  className="text-base font-semibold text-gray-900 dark:text-white"
                >
                  Attendance Calendar · {employee.employee_name}
                </h3>
                <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                  {formatMonthLabel(payrollMonth)} · Payable{" "}
                  {summary.payableDays}d · LOP {summary.lossDays}d · Present{" "}
                  {attendance.present_days}d · On Duty {attendance.duty_days}d
                  · Leave {attendance.leave_days}d · Holidays{" "}
                  {attendance.holiday_days}d · Weekends{" "}
                  {attendance.weekend_days}d
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCalendarModal(false)}
                aria-label="Close attendance calendar"
                className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-800"
              >
                <X className="size-5" />
              </button>
            </div>
            <div className="overflow-y-auto p-5">
              {loadingCalendar ? (
                <div className="py-10 text-center text-sm text-gray-500 dark:text-gray-400">
                  Loading attendance calendar…
                </div>
              ) : (
                <AttendanceMonthCalendar
                  month={payrollMonth}
                  days={calendarDays}
                  dateOfJoining={employee.date_of_joining}
                  showPayrollMarks
                />
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
