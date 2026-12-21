import type {
  PayrollEmployee,
  PayrollProfile,
  PayrollRun,
} from "@/api/payroll";
import {
  type ComputedPaySummary,
  RUN_STATUS_META,
  formatMoney,
  formatMonthLabel,
  formatShortDate,
  maskIdentifier,
} from "@/components/payroll/payrollMath";

type PayslipPreviewSheetProps = {
  employee: PayrollEmployee;
  profile: PayrollProfile;
  payrollMonth: string;
  summary: ComputedPaySummary;
  run?: PayrollRun | null;
  statusOverride?: string;
  adminNote?: string;
};

export function PayslipPreviewSheet({
  employee,
  profile,
  payrollMonth,
  summary,
  run,
  statusOverride,
  adminNote,
}: PayslipPreviewSheetProps) {
  const statusKey = statusOverride ?? run?.status ?? "draft";
  const statusLabel = RUN_STATUS_META[statusKey]?.label ?? statusKey;
  const version = run?.version ?? 1;

  return (
    <div className="payslip-print-sheet rounded-xl border border-gray-200 bg-white p-5 text-sm text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 sm:p-6">
      <div className="payslip-print-avoid-break flex flex-wrap items-start justify-between gap-4 border-b border-gray-200 pb-4 dark:border-gray-700">
        <div>
          <h3 className="text-lg font-bold text-gray-900 dark:text-white">
            {profile.company}
          </h3>
          {profile.cin ? (
            <p className="payslip-muted text-xs text-gray-500 dark:text-gray-400">
              CIN · {profile.cin}
            </p>
          ) : null}
        </div>
        <div className="text-left sm:text-right">
          <div className="text-base font-semibold text-gray-900 dark:text-white">
            Payslip · {formatMonthLabel(payrollMonth)}
          </div>
          <p className="payslip-muted text-xs text-gray-500 dark:text-gray-400">
            {statusLabel} · v{version}
            {run?.is_paid ? " · Payment Recorded" : ""}
          </p>
        </div>
      </div>

      <div className="payslip-print-avoid-break mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="payslip-meta-card space-y-1.5 rounded-lg border border-gray-100 bg-gray-50/70 p-3.5 dark:border-gray-800 dark:bg-white/[0.02]">
          <div className="flex justify-between gap-3">
            <span className="payslip-muted text-gray-500 dark:text-gray-400">Employee</span>
            <span className="font-medium text-right">{employee.employee_name}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="payslip-muted text-gray-500 dark:text-gray-400">Code</span>
            <span className="font-medium text-right">{employee.employee_code}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="payslip-muted text-gray-500 dark:text-gray-400">Designation</span>
            <span className="font-medium text-right">
              {employee.designation || "—"}
            </span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="payslip-muted text-gray-500 dark:text-gray-400">Department</span>
            <span className="font-medium text-right">
              {employee.department || "—"}
            </span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="payslip-muted text-gray-500 dark:text-gray-400">Date of joining</span>
            <span className="font-medium text-right">
              {formatShortDate(employee.date_of_joining)}
            </span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="payslip-muted text-gray-500 dark:text-gray-400">Location</span>
            <span className="font-medium text-right">
              {employee.work_location || "—"}
            </span>
          </div>
        </div>

        <div className="payslip-meta-card space-y-1.5 rounded-lg border border-gray-100 bg-gray-50/70 p-3.5 dark:border-gray-800 dark:bg-white/[0.02]">
          <div className="flex justify-between gap-3">
            <span className="payslip-muted text-gray-500 dark:text-gray-400">Bank</span>
            <span className="font-medium text-right">
              {employee.bank_name || "—"}
            </span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="payslip-muted text-gray-500 dark:text-gray-400">Account</span>
            <span className="font-medium text-right">
              {maskIdentifier(employee.account_number)}
            </span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="payslip-muted text-gray-500 dark:text-gray-400">IFSC</span>
            <span className="font-medium text-right">
              {employee.ifsc_code || "—"}
            </span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="payslip-muted text-gray-500 dark:text-gray-400">UAN</span>
            <span className="font-medium text-right">
              {maskIdentifier(employee.uan_number)}
            </span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="payslip-muted text-gray-500 dark:text-gray-400">PAN</span>
            <span className="font-medium text-right">
              {maskIdentifier(employee.pan_number)}
            </span>
          </div>
        </div>
      </div>

      <div className="payslip-stats-box payslip-print-avoid-break mt-4 grid grid-cols-2 gap-3 rounded-lg bg-[#eff9ff] p-3.5 dark:bg-[#00a6f4]/10 sm:grid-cols-4">
        <div>
          <div className="payslip-muted text-xs text-gray-500 dark:text-gray-400">Month days</div>
          <div className="text-base font-semibold">{summary.daysInMonth}</div>
        </div>
        <div>
          <div className="payslip-muted text-xs text-gray-500 dark:text-gray-400">Eligible</div>
          <div className="text-base font-semibold">{summary.eligibleDays}</div>
        </div>
        <div>
          <div className="payslip-muted text-xs text-gray-500 dark:text-gray-400">Unpaid (LOP)</div>
          <div className="text-base font-semibold">{summary.lossDays}</div>
        </div>
        <div>
          <div className="payslip-muted text-xs text-gray-500 dark:text-gray-400">Payable days</div>
          <div className="text-base font-semibold">{summary.payableDays}</div>
        </div>
      </div>

      <p className="payslip-muted mt-2 text-xs text-gray-500 dark:text-gray-400">
        {summary.paidLeaveDays} paid leave · {summary.unpaidLeaveDays} unpaid leave ·{" "}
        {summary.unpaidAbsenceDays} unpaid absence
      </p>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-gray-200 bg-gray-50 text-gray-600 dark:border-gray-700 dark:bg-gray-800/60 dark:text-gray-300">
              <th className="px-3 py-2 text-left font-medium">Earnings</th>
              <th className="px-3 py-2 text-right font-medium">Monthly</th>
              <th className="px-3 py-2 text-right font-medium">Earned</th>
            </tr>
          </thead>
          <tbody>
            {summary.earnings.map((row, idx) => (
              <tr
                key={`${row.name}-${idx}`}
                className="border-b border-gray-100 dark:border-gray-800"
              >
                <td className="px-3 py-2">{row.name}</td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatMoney(row.monthly)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatMoney(row.earned)}
                </td>
              </tr>
            ))}
            {summary.bonus !== 0 ? (
              <tr className="border-b border-gray-100 dark:border-gray-800">
                <td className="px-3 py-2">Bonus</td>
                <td className="px-3 py-2 text-right text-gray-400">—</td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatMoney(summary.bonus)}
                </td>
              </tr>
            ) : null}
            {summary.adjustment !== 0 ? (
              <tr className="border-b border-gray-100 dark:border-gray-800">
                <td className="px-3 py-2">Adjustment</td>
                <td className="px-3 py-2 text-right text-gray-400">—</td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatMoney(summary.adjustment)}
                </td>
              </tr>
            ) : null}
            <tr className="payslip-total-row bg-gray-50/70 font-semibold dark:bg-gray-800/40">
              <td className="px-3 py-2">Gross earnings</td>
              <td className="px-3 py-2 text-right tabular-nums">
                {formatMoney(summary.monthlyFixedTotal)}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {formatMoney(summary.grossPay)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-gray-200 bg-gray-50 text-gray-600 dark:border-gray-700 dark:bg-gray-800/60 dark:text-gray-300">
              <th className="px-3 py-2 text-left font-medium">Deductions</th>
              <th className="px-3 py-2 text-right font-medium">Amount</th>
            </tr>
          </thead>
          <tbody>
            {summary.deductions.length === 0 ? (
              <tr className="border-b border-gray-100 dark:border-gray-800">
                <td colSpan={2} className="px-3 py-2 text-center text-gray-400">
                  No deductions
                </td>
              </tr>
            ) : (
              summary.deductions.map((row, idx) => (
                <tr
                  key={`${row.name}-${idx}`}
                  className="border-b border-gray-100 dark:border-gray-800"
                >
                  <td className="px-3 py-2">{row.name}</td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {formatMoney(row.amount)}
                  </td>
                </tr>
              ))
            )}
            <tr className="payslip-total-row bg-gray-50/70 font-semibold dark:bg-gray-800/40">
              <td className="px-3 py-2">Total deductions</td>
              <td className="px-3 py-2 text-right tabular-nums">
                {formatMoney(summary.totalDeductions)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="payslip-print-avoid-break mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 pt-4 dark:border-gray-700">
        <span className="text-base font-semibold text-gray-700 dark:text-gray-200">
          Net pay
        </span>
        <span className="text-2xl font-bold tabular-nums text-gray-900 dark:text-white">
          {formatMoney(summary.netPay)}
        </span>
      </div>

      <div className="payslip-muted payslip-print-avoid-break mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500 dark:text-gray-400">
        <span>
          {payrollMonth}-{employee.employee_code}-v{version}
        </span>
        <span>Prepared by {profile.signatory}</span>
      </div>

      {adminNote ? (
        <div className="no-print mt-3 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200">
          Admin note: {adminNote}
        </div>
      ) : null}
    </div>
  );
}
