import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import {
  CheckCircle2,
  CreditCard,
  FileText,
  Printer,
  RefreshCw,
  Search,
  Wallet,
  X,
} from "lucide-react";
import {
  type PayrollEmployeeMonth,
  type PayrollPaymentItem,
  type PayrollRunPayload,
  bulkUpdatePayrollStatus,
  getPayrollEmployeeMonth,
  getPayrollMonthOverview,
  listPayrollPayments,
  recordPayrollPayment,
  savePayrollRun,
} from "@/api/payroll";
import { PayrollRunModal } from "@/components/payroll/PayrollRunModal";
import { PayslipPreviewSheet } from "@/components/payroll/PayslipPreviewSheet";
import {
  RUN_STATUS_META,
  buildInitialRunDetails,
  computePaySummary,
  formatMoney,
  formatMonthLabel,
  formatShortDate,
  maskIdentifier,
} from "@/components/payroll/payrollMath";

type PayrollProps = {
  screen?: "payroll" | "payments";
};

type PayrollTab = "run" | "payslips";

function currentMonthString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export default function Payroll({ screen = "payroll" }: PayrollProps) {
  const navigate = useNavigate();
  const isPaymentsScreen = screen === "payments";

  const [month, setMonth] = useState<string>(currentMonthString);
  const [activeTab, setActiveTab] = useState<PayrollTab>("run");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [overview, setOverview] = useState<PayrollEmployeeMonth[]>([]);
  const [payments, setPayments] = useState<PayrollPaymentItem[]>([]);

  const [editingRunItem, setEditingRunItem] =
    useState<PayrollEmployeeMonth | null>(null);
  const [viewingSlip, setViewingSlip] = useState<PayrollEmployeeMonth | null>(null);
  const [recordingPaymentItem, setRecordingPaymentItem] =
    useState<PayrollPaymentItem | null>(null);
  const [paymentNote, setPaymentNote] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (isPaymentsScreen) {
        const rows = await listPayrollPayments(month);
        setPayments(rows);
      } else {
        const rows = await getPayrollMonthOverview(month);
        setOverview(rows);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load payroll data from database.",
      );
    } finally {
      setLoading(false);
    }
  }, [isPaymentsScreen, month]);

  useEffect(() => {
    let active = true;
    const fetchInitial = async () => {
      try {
        if (isPaymentsScreen) {
          const rows = await listPayrollPayments(month);
          if (active) setPayments(rows);
        } else {
          const rows = await getPayrollMonthOverview(month);
          if (active) setOverview(rows);
        }
        if (active) setError(null);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to load payroll data from database.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void fetchInitial();
    return () => {
      active = false;
    };
  }, [isPaymentsScreen, month]);

  const query = search.trim().toLowerCase();

  const filteredOverview = useMemo(() => {
    if (!query) return overview;
    return overview.filter(({ employee }) =>
      `${employee.employee_name} ${employee.employee_code} ${employee.department ?? ""} ${employee.designation ?? ""}`
        .toLowerCase()
        .includes(query),
    );
  }, [overview, query]);

  const filteredPayments = useMemo(() => {
    if (!query) return payments;
    return payments.filter(({ employee }) =>
      `${employee.employee_name} ${employee.employee_code} ${employee.department ?? ""} ${employee.designation ?? ""}`
        .toLowerCase()
        .includes(query),
    );
  }, [payments, query]);

  const statusCounts = useMemo(() => {
    let draft = 0;
    let reviewed = 0;
    let approved = 0;
    let published = 0;
    let totalNet = 0;

    for (const item of overview) {
      const status = item.run?.status;
      if (status === "draft") draft += 1;
      else if (status === "reviewed") reviewed += 1;
      else if (status === "approved") approved += 1;
      else if (status === "published") published += 1;

      if (item.run) {
        totalNet += item.run.net_pay;
      } else {
        const initial = buildInitialRunDetails(
          item.profile,
          item.attendance,
          null,
        );
        totalNet += computePaySummary(item.attendance, initial).netPay;
      }
    }

    return { draft, reviewed, approved, published, totalNet };
  }, [overview]);

  const paymentSummary = useMemo(() => {
    let totalNet = 0;
    let paidCount = 0;
    let pendingCount = 0;
    for (const row of payments) {
      totalNet += row.run.net_pay;
      if (row.run.is_paid) paidCount += 1;
      else pendingCount += 1;
    }
    return { totalNet, paidCount, pendingCount };
  }, [payments]);

  const publishedItems = useMemo(
    () => filteredOverview.filter((item) => item.run?.status === "published"),
    [filteredOverview],
  );

  const handleSaveRun = async (employeeId: string, payload: PayrollRunPayload) => {
    setSaving(true);
    try {
      const updated = await savePayrollRun(employeeId, payload);
      setNotice(
        payload.create_correction
          ? `Created correction draft v${updated.version}.`
          : `Payroll run saved (${updated.status}).`,
      );
      setEditingRunItem(null);
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  const handleBulkStatus = async (targetStatus: "approved" | "published") => {
    setSaving(true);
    setError(null);
    try {
      const updated = await bulkUpdatePayrollStatus(month, targetStatus);
      setNotice(
        targetStatus === "approved"
          ? `Approved ${updated.length} reviewed payroll run(s).`
          : `Published ${updated.length} approved payslip(s).`,
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bulk status update failed.");
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmRecordPayment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!recordingPaymentItem) return;
    setSaving(true);
    setError(null);
    try {
      await recordPayrollPayment(recordingPaymentItem.run.id, paymentNote);
      setNotice(
        `Payment recorded for ${recordingPaymentItem.employee.employee_name}.`,
      );
      setRecordingPaymentItem(null);
      setPaymentNote("");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to record payment.");
    } finally {
      setSaving(false);
    }
  };

  const openPaymentSlip = async (paymentItem: PayrollPaymentItem) => {
    setError(null);
    try {
      const full = await getPayrollEmployeeMonth(paymentItem.employee.id, month);
      setViewingSlip(full);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load payslip.");
    }
  };

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-col gap-4 rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-white/[0.03] sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-gray-900 dark:text-white">
            {isPaymentsScreen ? "Payments Register" : "Payrolls"}
          </h1>
          <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">
            {isPaymentsScreen
              ? `Published salary disbursements from PostgreSQL for ${formatMonthLabel(month)}`
              : `Live employee salaries, DB attendance proration, and payslip workflow for ${formatMonthLabel(month)}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search employee..."
              className="h-10 w-full rounded-lg border border-gray-300 bg-white pl-9 pr-3 text-sm text-gray-900 focus:border-[#00a6f4] focus:outline-none dark:border-gray-700 dark:bg-gray-900 dark:text-white sm:w-52"
            />
          </div>

          <input
            type="month"
            value={month}
            min="2020-01"
            max="2040-12"
            aria-label="Payroll month"
            onChange={(e) => {
              if (e.target.value) {
                setLoading(true);
                setMonth(e.target.value);
              }
            }}
            className="h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 focus:border-[#00a6f4] focus:outline-none dark:border-gray-700 dark:bg-gray-900 dark:text-white"
          />

          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800"
          >
            <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>

          {!isPaymentsScreen && statusCounts.reviewed > 0 ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleBulkStatus("approved")}
              className="h-10 rounded-lg bg-[#00a6f4] px-3.5 text-sm font-semibold text-white hover:bg-[#028fcf] disabled:opacity-60"
            >
              Approve reviewed ({statusCounts.reviewed})
            </button>
          ) : null}

          {!isPaymentsScreen && statusCounts.approved > 0 ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleBulkStatus("published")}
              className="h-10 rounded-lg bg-emerald-600 px-3.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              Publish approved ({statusCounts.approved})
            </button>
          ) : null}
        </div>
      </div>

      {error ? (
        <div className="no-print rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      ) : null}

      {notice ? (
        <div className="no-print flex items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notice"
            className="text-sky-700 hover:text-sky-900 dark:text-sky-300"
          >
            <X className="size-4" />
          </button>
        </div>
      ) : null}

      {isPaymentsScreen ? (
        <>
          <div className="no-print grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.03]">
              <div className="text-xs text-gray-500 dark:text-gray-400">
                Published payslips
              </div>
              <div className="mt-1 text-2xl font-bold text-gray-900 dark:text-white">
                {payments.length}
              </div>
            </div>
            <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.03]">
              <div className="text-xs text-gray-500 dark:text-gray-400">
                Total net payable
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-gray-900 dark:text-white">
                {formatMoney(paymentSummary.totalNet)}
              </div>
            </div>
            <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.03]">
              <div className="text-xs text-gray-500 dark:text-gray-400">
                Payments recorded
              </div>
              <div className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                {paymentSummary.paidCount}
              </div>
            </div>
            <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.03]">
              <div className="text-xs text-gray-500 dark:text-gray-400">
                Pending disbursement
              </div>
              <div className="mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400">
                {paymentSummary.pendingCount}
              </div>
            </div>
          </div>

          <div className="no-print overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]">
            {loading ? (
              <div className="p-8 text-center text-sm text-gray-500 dark:text-gray-400">
                Loading published payments…
              </div>
            ) : filteredPayments.length === 0 ? (
              <div className="p-8 text-center">
                <CreditCard className="mx-auto mb-2 size-8 text-gray-300 dark:text-gray-600" />
                <p className="text-sm font-medium text-gray-800 dark:text-gray-200">
                  No published payslips for {formatMonthLabel(month)}
                </p>
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  Approve and publish payroll runs in Payrolls before recording salary disbursements.
                </p>
                <button
                  type="button"
                  onClick={() => navigate("/payroll")}
                  className="mt-4 rounded-lg bg-[#00a6f4] px-4 py-2 text-sm font-semibold text-white hover:bg-[#028fcf]"
                >
                  Open Monthly Payroll
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b border-gray-200 bg-gray-50 text-xs uppercase text-gray-500 dark:border-gray-800 dark:bg-gray-900/50 dark:text-gray-400">
                    <tr>
                      <th className="px-4 py-3 text-left font-medium">Employee</th>
                      <th className="px-4 py-3 text-left font-medium">Bank / Account</th>
                      <th className="px-4 py-3 text-right font-medium">Net Pay</th>
                      <th className="px-4 py-3 text-left font-medium">Status</th>
                      <th className="px-4 py-3 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                    {filteredPayments.map((row) => {
                      const hasPrior =
                        !row.run.is_paid &&
                        row.prior_paid_version !== null &&
                        row.prior_paid_net !== null;
                      const delta = hasPrior
                        ? row.run.net_pay - (row.prior_paid_net ?? 0)
                        : 0;

                      return (
                        <tr key={row.run.id} className="hover:bg-gray-50/70 dark:hover:bg-white/[0.02]">
                          <td className="px-4 py-3.5">
                            <div className="font-medium text-gray-900 dark:text-white">
                              {row.employee.employee_name}
                            </div>
                            <div className="text-xs text-gray-500 dark:text-gray-400">
                              {row.employee.employee_code}
                              {row.employee.department
                                ? ` · ${row.employee.department}`
                                : ""}{" "}
                              · v{row.run.version}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 text-xs text-gray-600 dark:text-gray-300">
                            <div>{row.employee.bank_name || "No bank recorded"}</div>
                            <div className="text-gray-500 dark:text-gray-400">
                              {maskIdentifier(row.employee.account_number)}
                              {row.employee.ifsc_code
                                ? ` · ${row.employee.ifsc_code}`
                                : ""}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 text-right font-semibold tabular-nums text-gray-900 dark:text-white">
                            {formatMoney(row.run.net_pay)}
                            {hasPrior ? (
                              <div className="text-xs font-normal text-amber-600 dark:text-amber-400">
                                v{row.prior_paid_version} paid · diff{" "}
                                {delta >= 0 ? "+" : ""}
                                {formatMoney(delta)}
                              </div>
                            ) : null}
                          </td>
                          <td className="px-4 py-3.5">
                            {row.run.is_paid ? (
                              <div>
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                                  <CheckCircle2 className="size-3.5" /> Recorded
                                </span>
                                <div className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                                  {formatShortDate(row.run.paid_at)}
                                  {row.run.paid_note ? ` · ${row.run.paid_note}` : ""}
                                </div>
                              </div>
                            ) : (
                              <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                                {hasPrior ? "Reconcile" : "Pending"}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void openPaymentSlip(row)}
                                className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
                              >
                                View slip
                              </button>
                              {!row.run.is_paid ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRecordingPaymentItem(row);
                                    setPaymentNote("");
                                  }}
                                  className="rounded-lg bg-[#00a6f4] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#028fcf]"
                                >
                                  {hasPrior ? "Reconcile" : "Record payment"}
                                </button>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="no-print grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.03]">
              <div className="text-xs text-gray-500 dark:text-gray-400">
                Active employees
              </div>
              <div className="mt-1 text-2xl font-bold text-gray-900 dark:text-white">
                {overview.length}
              </div>
            </div>
            <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.03]">
              <div className="text-xs text-gray-500 dark:text-gray-400">
                Reviewed / Approved
              </div>
              <div className="mt-1 text-2xl font-bold text-[#0877ad] dark:text-[#66ceff]">
                {statusCounts.reviewed} / {statusCounts.approved}
              </div>
            </div>
            <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.03]">
              <div className="text-xs text-gray-500 dark:text-gray-400">
                Published payslips
              </div>
              <div className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                {statusCounts.published}
              </div>
            </div>
            <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.03]">
              <div className="text-xs text-gray-500 dark:text-gray-400">
                Est. monthly net pay
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-gray-900 dark:text-white">
                {formatMoney(statusCounts.totalNet)}
              </div>
            </div>
          </div>

          <div className="no-print overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]">
            <div className="flex flex-wrap border-b border-gray-200 px-5 dark:border-gray-800">
              {(
                [
                  ["run", "Monthly Pay Run", Wallet],
                  ["payslips", "Published Payslips", FileText],
                ] as const
              ).map(([tabKey, label, Icon]) => (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => setActiveTab(tabKey)}
                  className={`inline-flex items-center gap-2 border-b-2 px-4 py-3.5 text-sm font-medium transition-colors ${
                    activeTab === tabKey
                      ? "border-[#00a6f4] text-[#0877ad] dark:text-[#66ceff]"
                      : "border-transparent text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200"
                  }`}
                >
                  <Icon className="size-4" />
                  {label}
                </button>
              ))}
            </div>

            {loading ? (
              <div className="p-8 text-center text-sm text-gray-500 dark:text-gray-400">
                Loading live payroll data from database…
              </div>
            ) : activeTab === "run" ? (
              filteredOverview.length === 0 ? (
                <div className="p-8 text-center text-sm text-gray-500 dark:text-gray-400">
                  No matching active employees found in database.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="border-b border-gray-200 bg-gray-50 text-xs uppercase text-gray-500 dark:border-gray-800 dark:bg-gray-900/50 dark:text-gray-400">
                      <tr>
                        <th className="px-4 py-3 text-left font-medium">Employee</th>
                        <th className="px-4 py-3 text-left font-medium">Payable Days</th>
                        <th className="px-4 py-3 text-right font-medium">Monthly Base</th>
                        <th className="px-4 py-3 text-right font-medium">Net Pay</th>
                        <th className="px-4 py-3 text-left font-medium">Status</th>
                        <th className="px-4 py-3 text-right font-medium">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                      {filteredOverview.map((item) => {
                        const initialDetails = buildInitialRunDetails(
                          item.profile,
                          item.attendance,
                          item.run,
                        );
                        const summary = computePaySummary(
                          item.attendance,
                          initialDetails,
                        );
                        const statusKey = item.run?.status ?? "none";
                        const meta = RUN_STATUS_META[statusKey] ?? RUN_STATUS_META.none;
                        const netToDisplay = item.run
                          ? item.run.net_pay
                          : summary.netPay;

                        return (
                          <tr
                            key={item.employee.id}
                            className="hover:bg-gray-50/70 dark:hover:bg-white/[0.02]"
                          >
                            <td className="px-4 py-3.5">
                              <div className="font-medium text-gray-900 dark:text-white">
                                {item.employee.employee_name}
                              </div>
                              <div className="text-xs text-gray-500 dark:text-gray-400">
                                {item.employee.employee_code}
                                {item.employee.department
                                  ? ` · ${item.employee.department}`
                                  : ""}
                                {item.employee.designation
                                  ? ` · ${item.employee.designation}`
                                  : ""}
                              </div>
                            </td>
                            <td className="px-4 py-3.5">
                              <div className="font-medium text-gray-900 dark:text-white">
                                {summary.payableDays} / {item.attendance.days_in_month}
                              </div>
                              <div className="text-xs text-gray-500 dark:text-gray-400">
                                {item.attendance.eligible_days === 0
                                  ? "Not joined in month"
                                  : summary.lossDays > 0
                                    ? `${summary.lossDays} unpaid`
                                    : "No unpaid days"}
                                {item.attendance.pending_days > 0
                                  ? ` · ${item.attendance.pending_days} pending`
                                  : ""}
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-right tabular-nums text-gray-700 dark:text-gray-300">
                              {formatMoney(
                                item.profile.basic +
                                  item.profile.hra +
                                  item.profile.allowance,
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-right font-semibold tabular-nums text-gray-900 dark:text-white">
                              {formatMoney(netToDisplay)}
                            </td>
                            <td className="px-4 py-3.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${meta.className}`}
                                >
                                  {meta.label}
                                  {item.run && item.run.version > 1
                                    ? ` · v${item.run.version}`
                                    : ""}
                                </span>
                                {item.run?.is_paid ? (
                                  <span className="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                                    Paid
                                  </span>
                                ) : null}
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-right">
                              <button
                                type="button"
                                onClick={() => setEditingRunItem(item)}
                                className="rounded-lg bg-[#00a6f4] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#028fcf]"
                              >
                                {statusKey === "none"
                                  ? "Process"
                                  : statusKey === "draft"
                                    ? "Review"
                                    : statusKey === "reviewed"
                                      ? "Approve"
                                      : statusKey === "approved"
                                        ? "Publish"
                                        : "View"}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )
            ) : (
              publishedItems.length === 0 ? (
                <div className="p-8 text-center text-sm text-gray-500 dark:text-gray-400">
                  No published payslips for {formatMonthLabel(month)} yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="border-b border-gray-200 bg-gray-50 text-xs uppercase text-gray-500 dark:border-gray-800 dark:bg-gray-900/50 dark:text-gray-400">
                      <tr>
                        <th className="px-4 py-3 text-left font-medium">Employee</th>
                        <th className="px-4 py-3 text-left font-medium">Version</th>
                        <th className="px-4 py-3 text-right font-medium">Gross Pay</th>
                        <th className="px-4 py-3 text-right font-medium">Net Pay</th>
                        <th className="px-4 py-3 text-left font-medium">Disbursement</th>
                        <th className="px-4 py-3 text-right font-medium">Payslip</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                      {publishedItems.map((item) => (
                        <tr
                          key={item.employee.id}
                          className="hover:bg-gray-50/70 dark:hover:bg-white/[0.02]"
                        >
                          <td className="px-4 py-3.5">
                            <div className="font-medium text-gray-900 dark:text-white">
                              {item.employee.employee_name}
                            </div>
                            <div className="text-xs text-gray-500 dark:text-gray-400">
                              {item.employee.employee_code}
                              {item.employee.department
                                ? ` · ${item.employee.department}`
                                : ""}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 text-gray-600 dark:text-gray-300">
                            v{item.run?.version ?? 1}
                          </td>
                          <td className="px-4 py-3.5 text-right tabular-nums text-gray-700 dark:text-gray-300">
                            {formatMoney(item.run?.gross_pay ?? 0)}
                          </td>
                          <td className="px-4 py-3.5 text-right font-semibold tabular-nums text-gray-900 dark:text-white">
                            {formatMoney(item.run?.net_pay ?? 0)}
                          </td>
                          <td className="px-4 py-3.5">
                            {item.run?.is_paid ? (
                              <span className="inline-flex rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                                Paid · {formatShortDate(item.run.paid_at)}
                              </span>
                            ) : (
                              <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                                Unpaid
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-right">
                            <button
                              type="button"
                              onClick={() => setViewingSlip(item)}
                              className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
                            >
                              View payslip
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}
          </div>
        </>
      )}

      {editingRunItem ? (
        <PayrollRunModal
          item={editingRunItem}
          payrollMonth={month}
          saving={saving}
          onClose={() => setEditingRunItem(null)}
          onSaveRun={handleSaveRun}
          onOpenProfile={() =>
            navigate(
              `/teams?employee_id=${encodeURIComponent(editingRunItem.employee.id)}&employee_action=edit`,
            )
          }
        />
      ) : null}

      {viewingSlip ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs sm:p-5">
          <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xl dark:border-gray-800 dark:bg-gray-900">
            <div className="no-print flex items-center justify-between border-b border-gray-200 px-5 py-4 dark:border-gray-800">
              <h2 className="text-base font-semibold text-gray-900 dark:text-white">
                Payslip · {viewingSlip.employee.employee_name}
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
                >
                  <Printer className="size-4" /> Print / PDF
                </button>
                <button
                  type="button"
                  onClick={() => setViewingSlip(null)}
                  aria-label="Close payslip preview"
                  className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"
                >
                  <X className="size-5" />
                </button>
              </div>
            </div>
            <div className="overflow-y-auto p-5">
              <PayslipPreviewSheet
                employee={viewingSlip.employee}
                profile={viewingSlip.profile}
                payrollMonth={month}
                summary={computePaySummary(
                  viewingSlip.attendance,
                  buildInitialRunDetails(
                    viewingSlip.profile,
                    viewingSlip.attendance,
                    viewingSlip.run,
                  ),
                )}
                run={viewingSlip.run}
                adminNote={
                  typeof viewingSlip.run?.details?.note === "string"
                    ? viewingSlip.run.details.note
                    : undefined
                }
              />
            </div>
          </div>
        </div>
      ) : null}

      {recordingPaymentItem ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-5 shadow-xl dark:border-gray-800 dark:bg-gray-900">
            <div className="flex items-center justify-between border-b border-gray-200 pb-3 dark:border-gray-800">
              <h2 className="text-base font-semibold text-gray-900 dark:text-white">
                Record salary payment
              </h2>
              <button
                type="button"
                onClick={() => setRecordingPaymentItem(null)}
                aria-label="Close payment modal"
                className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                <X className="size-5" />
              </button>
            </div>
            <form onSubmit={handleConfirmRecordPayment} className="mt-4 space-y-4">
              <div className="rounded-xl bg-gray-50 p-3.5 text-sm dark:bg-gray-800/70">
                <div className="font-medium text-gray-900 dark:text-white">
                  {recordingPaymentItem.employee.employee_name} (
                  {recordingPaymentItem.employee.employee_code})
                </div>
                <div className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  {formatMonthLabel(month)} · Version {recordingPaymentItem.run.version}
                </div>
                <div className="mt-2 text-lg font-bold tabular-nums text-[#0877ad] dark:text-[#66ceff]">
                  {formatMoney(recordingPaymentItem.run.net_pay)}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                  Payment reference / UTR note (optional)
                </label>
                <input
                  type="text"
                  maxLength={500}
                  value={paymentNote}
                  onChange={(e) => setPaymentNote(e.target.value)}
                  placeholder="e.g. NEFT UTR / Bank transfer reference"
                  className="h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setRecordingPaymentItem(null)}
                  className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-[#00a6f4] px-4 py-2 text-sm font-semibold text-white hover:bg-[#028fcf] disabled:opacity-60"
                >
                  {saving ? "Recording…" : "Confirm & record payment"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
