import { useState } from "react";
import { Plus, Printer, Trash2, X } from "lucide-react";
import type {
  PayrollEmployeeMonth,
  PayrollLineItem,
  PayrollRunPayload,
  PayrollRunStatus,
} from "@/api/payroll";
import {
  buildInitialRunDetails,
  computePaySummary,
  formatMoney,
  formatMonthLabel,
  round2,
} from "@/components/payroll/payrollMath";
import { PayslipPreviewSheet } from "@/components/payroll/PayslipPreviewSheet";

type PayrollRunModalProps = {
  item: PayrollEmployeeMonth;
  payrollMonth: string;
  saving: boolean;
  onClose: () => void;
  onSaveRun: (employeeId: string, payload: PayrollRunPayload) => Promise<void>;
  onOpenProfile: () => void;
};

type EditorTab = "attendance" | "pay" | "preview";

export function PayrollRunModal({
  item,
  payrollMonth,
  saving,
  onClose,
  onSaveRun,
  onOpenProfile,
}: PayrollRunModalProps) {
  const { employee, profile, attendance, run } = item;
  const currentStatus: PayrollRunStatus = run?.status ?? "draft";
  const isLocked = currentStatus === "approved" || currentStatus === "published";

  const [tab, setTab] = useState<EditorTab>(
    currentStatus === "approved" || currentStatus === "published" ? "preview" : "attendance",
  );
  const [details, setDetails] = useState(() =>
    buildInitialRunDetails(profile, attendance, run),
  );
  const [error, setError] = useState<string | null>(null);

  const summary = computePaySummary(attendance, details);

  const updateLine = (
    kind: "earnings" | "deductions",
    index: number,
    patch: Partial<PayrollLineItem>,
  ) => {
    setDetails((prev) => {
      const next = [...prev[kind]];
      next[index] = { ...next[index], ...patch };
      return { ...prev, [kind]: next };
    });
  };

  const addLine = (kind: "earnings" | "deductions") => {
    setDetails((prev) => ({
      ...prev,
      [kind]: [...prev[kind], { name: "", amount: 0 }],
    }));
  };

  const removeLine = (kind: "earnings" | "deductions", index: number) => {
    setDetails((prev) => ({
      ...prev,
      [kind]: prev[kind].filter((_, idx) => idx !== index),
    }));
  };

  const validateForStatus = (targetStatus: PayrollRunStatus): string | null => {
    const cleanEarnings = details.earnings.map((row) => ({
      name: row.name.trim(),
      amount: round2(row.amount),
    }));
    const cleanDeductions = details.deductions.map((row) => ({
      name: row.name.trim(),
      amount: round2(row.amount),
    }));

    if (cleanEarnings.some((r) => !r.name || r.amount < 0)) {
      return "Every earning component needs a name and non-negative amount.";
    }
    if (cleanDeductions.some((r) => !r.name || r.amount < 0)) {
      return "Every deduction component needs a name and non-negative amount.";
    }

    if (targetStatus === "draft") return null;

    if (summary.eligibleDays <= 0) {
      return "Employee has no eligible days in this payroll month.";
    }
    if (
      summary.paidLeaveDays + summary.unpaidLeaveDays + summary.unpaidAbsenceDays >
      summary.eligibleDays
    ) {
      return `Leave and absence days cannot exceed ${summary.eligibleDays} eligible days.`;
    }
    if (!details.attendance_verified) {
      return "Please check 'Attendance verified' before marking as reviewed.";
    }
    if (summary.monthlyFixedTotal <= 0) {
      return "Monthly salary structure is ₹0. Configure salary structure before finalizing.";
    }
    if (summary.grossPay < 0 || summary.netPay < 0) {
      return "Gross pay and net pay cannot be negative.";
    }
    if (!details.pay_verified) {
      return "Please check 'Earnings and deductions verified' in Pay details before marking as reviewed.";
    }
    return null;
  };

  const submitStatus = async (
    targetStatus: PayrollRunStatus,
    createCorrection = false,
  ) => {
    setError(null);
    if (!createCorrection) {
      const validationError = validateForStatus(targetStatus);
      if (validationError) {
        setError(validationError);
        return;
      }
    }

    try {
      await onSaveRun(employee.id, {
        payroll_month: payrollMonth,
        status: targetStatus,
        create_correction: createCorrection,
        gross_pay: summary.grossPay,
        total_deductions: summary.totalDeductions,
        net_pay: summary.netPay,
        details: {
          ...details,
          earnings: details.earnings.map((r) => ({
            name: r.name.trim() || "Component",
            amount: round2(r.amount),
          })),
          deductions: details.deductions.map((r) => ({
            name: r.name.trim() || "Deduction",
            amount: round2(r.amount),
          })),
        },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save payroll run.");
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs sm:p-5">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xl dark:border-gray-800 dark:bg-gray-900">
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-5 py-4 dark:border-gray-800">
          <div>
            <h2 className="text-base font-semibold text-gray-900 dark:text-white">
              {employee.employee_name} · {formatMonthLabel(payrollMonth)}
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {employee.employee_code}
              {employee.department ? ` · ${employee.department}` : ""} · Version{" "}
              {run?.version ?? 1} ({currentStatus.toUpperCase()})
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenProfile}
              className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
            >
              Salary in Team
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dialog"
              className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-800"
            >
              <X className="size-5" />
            </button>
          </div>
        </div>

        <div className="no-print flex border-b border-gray-200 px-5 dark:border-gray-800">
          {(
            [
              ["attendance", "1. Attendance"],
              ["pay", "2. Pay details"],
              ["preview", "3. Payslip preview"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
                tab === key
                  ? "border-[#00a6f4] text-[#0877ad] dark:text-[#66ceff]"
                  : "border-transparent text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="overflow-y-auto p-5 space-y-5">
          {error ? (
            <div className="no-print rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          ) : null}

          {attendance.pending_days > 0 ? (
            <div className="no-print rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
              Attendance notice: {attendance.pending_days} pending day(s) in DB attendance approvals for this employee.
            </div>
          ) : null}

          {tab === "attendance" ? (
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#eff9ff] p-4 dark:bg-[#00a6f4]/10 sm:grid-cols-4">
                <div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">Days in month</div>
                  <div className="text-lg font-semibold text-gray-900 dark:text-white">
                    {summary.daysInMonth}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">Eligible days</div>
                  <div className="text-lg font-semibold text-gray-900 dark:text-white">
                    {summary.eligibleDays}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">Loss of pay</div>
                  <div className="text-lg font-semibold text-gray-900 dark:text-white">
                    {summary.lossDays}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">Payable days</div>
                  <div className="text-lg font-semibold text-[#0877ad] dark:text-[#66ceff]">
                    {summary.payableDays}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-3.5 text-xs text-gray-600 dark:border-gray-800 dark:bg-gray-800/40 dark:text-gray-300">
                DB Attendance snapshot: Present {attendance.present_days}d · On-duty{" "}
                {attendance.duty_days}d · Holidays {attendance.holiday_days}d · Weekends{" "}
                {attendance.weekend_days}d · Approved leave {attendance.leave_days}d · Unpaid
                absence {attendance.absent_days}d
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                    Paid leave (days)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={summary.eligibleDays}
                    step="0.5"
                    disabled={isLocked}
                    value={details.paid_leave_days}
                    onChange={(e) =>
                      setDetails((prev) => ({
                        ...prev,
                        paid_leave_days: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm disabled:bg-gray-100 dark:border-gray-700 dark:bg-gray-800 dark:text-white dark:disabled:bg-gray-800/50"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                    Unpaid leave (days)
                  </label>
                  <input
                    type="number"
                    min={details.sick_document_loss_days + details.leave_without_pay_days}
                    max={summary.eligibleDays}
                    step="0.5"
                    disabled={isLocked}
                    value={details.unpaid_leave_days}
                    onChange={(e) =>
                      setDetails((prev) => ({
                        ...prev,
                        unpaid_leave_days: Math.max(prev.sick_document_loss_days + prev.leave_without_pay_days, Number(e.target.value) || 0),
                      }))
                    }
                    className="h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm disabled:bg-gray-100 dark:border-gray-700 dark:bg-gray-800 dark:text-white dark:disabled:bg-gray-800/50"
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
                  <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                    Unpaid absence (days)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={summary.eligibleDays}
                    step="0.5"
                    disabled={isLocked}
                    value={details.unpaid_absence_days}
                    onChange={(e) =>
                      setDetails((prev) => ({
                        ...prev,
                        unpaid_absence_days: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm disabled:bg-gray-100 dark:border-gray-700 dark:bg-gray-800 dark:text-white dark:disabled:bg-gray-800/50"
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-gray-800 dark:text-gray-200">
                <input
                  type="checkbox"
                  disabled={isLocked}
                  checked={details.attendance_verified}
                  onChange={(e) =>
                    setDetails((prev) => ({
                      ...prev,
                      attendance_verified: e.target.checked,
                    }))
                  }
                  className="size-4 accent-[#00a6f4]"
                />
                Attendance verified for payroll calculation
              </label>
            </div>
          ) : null}

          {tab === "pay" ? (
            <div className="space-y-5">
              {summary.monthlyFixedTotal <= 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                  <span>No base salary configured yet in Yatzar Team for this employee.</span>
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
                    Earnings components
                  </h3>
                  {!isLocked ? (
                    <button
                      type="button"
                      onClick={() => addLine("earnings")}
                      className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
                    >
                      <Plus className="size-3.5" /> Add earning
                    </button>
                  ) : null}
                </div>
                <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 text-xs text-gray-500 dark:bg-gray-800/70 dark:text-gray-400">
                      <tr>
                        <th className="px-3 py-2.5 text-left font-medium">Component</th>
                        <th className="px-3 py-2.5 text-right font-medium">Monthly (₹)</th>
                        <th className="px-3 py-2.5 text-right font-medium">Earned (₹)</th>
                        {!isLocked ? <th className="w-12 px-2 py-2.5" /> : null}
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
                              disabled={isLocked}
                              value={row.name}
                              onChange={(e) =>
                                updateLine("earnings", idx, { name: e.target.value })
                              }
                              className="h-9 w-full rounded-md border border-gray-300 bg-white px-2.5 text-sm disabled:bg-gray-100 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              disabled={isLocked}
                              value={row.amount}
                              onChange={(e) =>
                                updateLine("earnings", idx, {
                                  amount: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="h-9 w-full rounded-md border border-gray-300 bg-white px-2.5 text-right text-sm tabular-nums disabled:bg-gray-100 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                            />
                          </td>
                          <td className="px-3 py-2 text-right font-medium tabular-nums">
                            {formatMoney(summary.earnings[idx]?.earned ?? 0)}
                          </td>
                          {!isLocked ? (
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
                          ) : null}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                    One-time bonus (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={isLocked}
                    value={details.bonus}
                    onChange={(e) =>
                      setDetails((prev) => ({
                        ...prev,
                        bonus: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm tabular-nums disabled:bg-gray-100 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                    Other adjustment (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    disabled={isLocked}
                    value={details.adjustment}
                    onChange={(e) =>
                      setDetails((prev) => ({
                        ...prev,
                        adjustment: Number(e.target.value) || 0,
                      }))
                    }
                    className="h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm tabular-nums disabled:bg-gray-100 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
                    Deductions
                  </h3>
                  {!isLocked ? (
                    <button
                      type="button"
                      onClick={() => addLine("deductions")}
                      className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
                    >
                      <Plus className="size-3.5" /> Add deduction
                    </button>
                  ) : null}
                </div>
                <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 text-xs text-gray-500 dark:bg-gray-800/70 dark:text-gray-400">
                      <tr>
                        <th className="px-3 py-2.5 text-left font-medium">Deduction</th>
                        <th className="px-3 py-2.5 text-right font-medium">Amount (₹)</th>
                        {!isLocked ? <th className="w-12 px-2 py-2.5" /> : null}
                      </tr>
                    </thead>
                    <tbody>
                      {details.deductions.map((row, idx) => (
                        <tr
                          key={idx}
                          className="border-t border-gray-100 dark:border-gray-800"
                        >
                          <td className="px-3 py-2">
                            <input
                              type="text"
                              disabled={isLocked}
                              value={row.name}
                              onChange={(e) =>
                                updateLine("deductions", idx, { name: e.target.value })
                              }
                              className="h-9 w-full rounded-md border border-gray-300 bg-white px-2.5 text-sm disabled:bg-gray-100 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              disabled={isLocked}
                              value={row.amount}
                              onChange={(e) =>
                                updateLine("deductions", idx, {
                                  amount: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="h-9 w-full rounded-md border border-gray-300 bg-white px-2.5 text-right text-sm tabular-nums disabled:bg-gray-100 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                            />
                          </td>
                          {!isLocked ? (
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
                          ) : null}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                  Admin note / reason for changes
                </label>
                <input
                  type="text"
                  disabled={isLocked}
                  value={details.note}
                  onChange={(e) =>
                    setDetails((prev) => ({ ...prev, note: e.target.value }))
                  }
                  placeholder="Optional remark stored in payroll run"
                  className="h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm disabled:bg-gray-100 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#eff9ff] p-4 dark:bg-[#00a6f4]/10 sm:grid-cols-4">
                <div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">Monthly fixed</div>
                  <div className="text-base font-semibold">
                    {formatMoney(summary.monthlyFixedTotal)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">Earned gross</div>
                  <div className="text-base font-semibold">
                    {formatMoney(summary.grossPay)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">Deductions</div>
                  <div className="text-base font-semibold">
                    {formatMoney(summary.totalDeductions)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">Net pay</div>
                  <div className="text-base font-bold text-[#0877ad] dark:text-[#66ceff]">
                    {formatMoney(summary.netPay)}
                  </div>
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-gray-800 dark:text-gray-200">
                <input
                  type="checkbox"
                  disabled={isLocked}
                  checked={details.pay_verified}
                  onChange={(e) =>
                    setDetails((prev) => ({
                      ...prev,
                      pay_verified: e.target.checked,
                    }))
                  }
                  className="size-4 accent-[#00a6f4]"
                />
                Earnings and deductions verified
              </label>
            </div>
          ) : null}

          {tab === "preview" ? (
            <PayslipPreviewSheet
              employee={employee}
              profile={profile}
              payrollMonth={payrollMonth}
              summary={summary}
              run={run}
              statusOverride={currentStatus}
              adminNote={details.note}
            />
          ) : null}
        </div>

        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 px-5 py-4 dark:border-gray-800">
          <div className="flex items-center gap-2">
            {currentStatus === "published" ? (
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 px-3.5 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
              >
                <Printer className="size-4" /> Print / Save PDF
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!isLocked ? (
              <>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => submitStatus("draft")}
                  className="rounded-lg border border-gray-300 px-3.5 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
                >
                  Save draft
                </button>
                {currentStatus === "draft" ? (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => submitStatus("reviewed")}
                    className="rounded-lg bg-[#00a6f4] px-4 py-2 text-sm font-semibold text-white hover:bg-[#028fcf] disabled:opacity-60"
                  >
                    {saving ? "Saving…" : "Mark as reviewed"}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => submitStatus("approved")}
                    className="rounded-lg bg-[#00a6f4] px-4 py-2 text-sm font-semibold text-white hover:bg-[#028fcf] disabled:opacity-60"
                  >
                    {saving ? "Saving…" : "Approve & lock"}
                  </button>
                )}
              </>
            ) : null}

            {currentStatus === "approved" ? (
              <>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => submitStatus("draft")}
                  className="rounded-lg border border-gray-300 px-3.5 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
                >
                  Reopen draft
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => submitStatus("published")}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {saving ? "Publishing…" : "Publish payslip"}
                </button>
              </>
            ) : null}

            {currentStatus === "published" ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => submitStatus("draft", true)}
                className="rounded-lg border border-[#00a6f4] px-4 py-2 text-sm font-semibold text-[#0877ad] hover:bg-[#eff9ff] disabled:opacity-60 dark:text-[#66ceff] dark:hover:bg-[#00a6f4]/10"
              >
                {saving ? "Creating…" : "Create correction (v" + ((run?.version ?? 1) + 1) + ")"}
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
