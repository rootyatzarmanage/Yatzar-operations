import { useCallback, useEffect, useMemo, useState } from "react";
import { FileText, Printer, RefreshCw } from "lucide-react";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import PageMeta from "@/components/common/PageMeta";
import {
  listMyPublishedPayslips,
  type PayrollEmployeeMonth,
} from "@/api/payroll";
import { PayslipPreviewSheet } from "@/components/payroll/PayslipPreviewSheet";
import {
  buildInitialRunDetails,
  computePaySummary,
  formatMoney,
  formatMonthLabel,
  formatShortDate,
} from "@/components/payroll/payrollMath";

export default function MyPayrolls() {
  const [items, setItems] = useState<PayrollEmployeeMonth[]>([]);
  const [selected, setSelected] = useState<PayrollEmployeeMonth | null>(null);
  const [yearFilter, setYearFilter] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadPayslips = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await listMyPublishedPayslips();
      setItems(rows);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load your published payslips.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void listMyPublishedPayslips()
      .then((rows) => {
        if (active) {
          setItems(rows);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load your published payslips.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    for (const item of items) {
      const monthStr = item.run?.payroll_month?.slice(0, 4);
      if (monthStr) years.add(monthStr);
    }
    return [...years].sort((a, b) => b.localeCompare(a));
  }, [items]);

  const filteredItems = useMemo(() => {
    if (yearFilter === "all") return items;
    return items.filter(
      (item) => item.run?.payroll_month?.slice(0, 4) === yearFilter,
    );
  }, [items, yearFilter]);

  const summaryStats = useMemo(() => {
    const totalNet = filteredItems.reduce(
      (sum, item) => sum + (item.run?.net_pay ?? 0),
      0,
    );
    const latest = filteredItems[0] ?? null;
    const paidCount = filteredItems.filter((item) => item.run?.is_paid).length;
    return { totalNet, latest, paidCount };
  }, [filteredItems]);

  const selectedMonth = selected?.run?.payroll_month?.slice(0, 7) ?? "";

  return (
    <div className="space-y-5">
      <PageMeta
        title="My Payrolls | Yatzar Operations"
        description="View and print your published payslips"
      />
      <div className="no-print">
        <PageBreadcrumb pageTitle="My Payrolls" />
      </div>

      {error ? (
        <div className="no-print rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      ) : null}

      {selected ? (
        <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]">
          <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-5 py-4 dark:border-gray-800">
            <div>
              <h1 className="text-base font-semibold text-gray-900 dark:text-white">
                My payslip · {formatMonthLabel(selectedMonth)}
              </h1>
              <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                {selected.employee.employee_name} ·{" "}
                {selected.employee.employee_code} · v
                {selected.run?.version ?? 1}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="h-9 rounded-lg border border-gray-300 px-3 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
              >
                Back to My Payrolls
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#00a6f4] px-3.5 text-xs font-semibold text-white hover:bg-[#028fcf]"
              >
                <Printer className="size-4" /> Print / Save PDF
              </button>
            </div>
          </div>

          <div className="p-5 sm:p-6">
            <div className="mx-auto max-w-4xl">
              <PayslipPreviewSheet
                employee={selected.employee}
                profile={selected.profile}
                payrollMonth={selectedMonth}
                summary={computePaySummary(
                  selected.attendance,
                  buildInitialRunDetails(
                    selected.profile,
                    selected.attendance,
                    selected.run,
                  ),
                )}
                run={selected.run}
              />
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="no-print flex flex-col gap-4 rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-white/[0.03] sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-xl font-semibold text-gray-900 dark:text-white">
                My Payrolls
              </h1>
              <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">
                View and print payslips published by your administrator.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {availableYears.length > 1 ? (
                <select
                  aria-label="Filter by year"
                  value={yearFilter}
                  onChange={(e) => setYearFilter(e.target.value)}
                  className="h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 focus:border-[#00a6f4] focus:outline-none dark:border-gray-700 dark:bg-gray-900 dark:text-white"
                >
                  <option value="all">All years</option>
                  {availableYears.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
              ) : null}

              <button
                type="button"
                onClick={() => void loadPayslips()}
                disabled={loading}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800"
              >
                <RefreshCw
                  className={`size-4 ${loading ? "animate-spin" : ""}`}
                />
                Refresh
              </button>
            </div>
          </div>

          <div className="no-print grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.03]">
              <div className="text-xs text-gray-500 dark:text-gray-400">
                Published payslips
              </div>
              <div className="mt-1 text-2xl font-bold text-gray-900 dark:text-white">
                {filteredItems.length}
              </div>
            </div>
            <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.03]">
              <div className="text-xs text-gray-500 dark:text-gray-400">
                Latest net pay
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-[#0877ad] dark:text-[#66ceff]">
                {summaryStats.latest?.run
                  ? formatMoney(summaryStats.latest.run.net_pay)
                  : "—"}
              </div>
            </div>
            <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.03]">
              <div className="text-xs text-gray-500 dark:text-gray-400">
                Total net ({yearFilter === "all" ? "All time" : yearFilter})
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                {formatMoney(summaryStats.totalNet)}
              </div>
            </div>
          </div>

          <div className="no-print overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]">
            {loading ? (
              <div className="p-8 text-center text-sm text-gray-500 dark:text-gray-400">
                Loading your published payslips…
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="p-10 text-center">
                <FileText className="mx-auto mb-2.5 size-9 text-gray-300 dark:text-gray-600" />
                <p className="text-sm font-medium text-gray-800 dark:text-gray-200">
                  No published payslips yet
                </p>
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  Your payslips will appear here as soon as your administrator
                  publishes them.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b border-gray-200 bg-gray-50 text-xs uppercase text-gray-500 dark:border-gray-800 dark:bg-gray-900/50 dark:text-gray-400">
                    <tr>
                      <th className="px-4 py-3 text-left font-medium">Month</th>
                      <th className="px-4 py-3 text-left font-medium">
                        Designation
                      </th>
                      <th className="px-4 py-3 text-left font-medium">
                        Payable Days
                      </th>
                      <th className="px-4 py-3 text-right font-medium">
                        Gross Pay
                      </th>
                      <th className="px-4 py-3 text-right font-medium">
                        Deductions
                      </th>
                      <th className="px-4 py-3 text-right font-medium">
                        Net Pay
                      </th>
                      <th className="px-4 py-3 text-left font-medium">
                        Payment
                      </th>
                      <th className="px-4 py-3 text-right font-medium">
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                    {filteredItems.map((item) => {
                      const run = item.run!;
                      const m = run.payroll_month.slice(0, 7);
                      const summary = computePaySummary(
                        item.attendance,
                        buildInitialRunDetails(
                          item.profile,
                          item.attendance,
                          run,
                        ),
                      );
                      return (
                        <tr
                          key={run.id}
                          className="hover:bg-gray-50/70 dark:hover:bg-white/[0.02]"
                        >
                          <td className="px-4 py-3.5 font-medium text-gray-900 dark:text-white">
                            {formatMonthLabel(m)}
                          </td>
                          <td className="px-4 py-3.5 text-gray-600 dark:text-gray-300">
                            {item.employee.designation?.trim() || "—"}
                          </td>
                          <td className="px-4 py-3.5 text-gray-600 dark:text-gray-300">
                            {summary.payableDays} /{" "}
                            {item.attendance.days_in_month}
                          </td>
                          <td className="px-4 py-3.5 text-right tabular-nums text-gray-700 dark:text-gray-300">
                            {formatMoney(run.gross_pay)}
                          </td>
                          <td className="px-4 py-3.5 text-right tabular-nums text-gray-700 dark:text-gray-300">
                            {formatMoney(run.total_deductions)}
                          </td>
                          <td className="px-4 py-3.5 text-right font-semibold tabular-nums text-gray-900 dark:text-white">
                            {formatMoney(run.net_pay)}
                          </td>
                          <td className="px-4 py-3.5">
                            {run.is_paid ? (
                              <span className="inline-flex rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                                Paid · {formatShortDate(run.paid_at)}
                              </span>
                            ) : (
                              <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                                Published
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-right">
                            <button
                              type="button"
                              onClick={() => setSelected(item)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#00a6f4] px-3 py-1.5 text-xs font-semibold text-[#0877ad] hover:bg-[#eff9ff] dark:text-[#66ceff] dark:hover:bg-[#00a6f4]/10"
                            >
                              View / Print
                            </button>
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
      )}
    </div>
  );
}
