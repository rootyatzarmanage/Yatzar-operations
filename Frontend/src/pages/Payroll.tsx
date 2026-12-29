import { usePageView } from "@/hooks/usePageQuery";
import { useAutoDismissMessage } from "@/hooks/useAutoDismissMessage";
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
  discardPayrollDraft,
  getPayrollEmployeeMonth,
  getPayrollMonthOverview,
  listPayrollPayments,
  recordPayrollPayment,
  savePayrollRun,
} from "@/api/payroll";
import { PayrollRunEditor } from "@/components/payroll/PayrollRunEditor";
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
type PageMode = "list" | "edit" | "detail" | "record-payment";

type PendingConfirm = {
  title: string;
  description: string;
  confirmLabel: string;
  requireReason?: boolean;
  reasonPlaceholder?: string;
  onConfirm: (reason: string) => Promise<void>;
};

function currentMonthString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export default function Payroll({ screen = "payroll" }: PayrollProps) {
  const navigate = useNavigate();
  const isPaymentsScreen = screen === "payments";

  const [month, setMonth] = useState<string>(currentMonthString);
  const [activeTab, setActiveTab] = usePageView<PayrollTab>("tab", ["run", "payslips"], "run");
  const [pageMode, setPageMode] = useState<PageMode>("list");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  useAutoDismissMessage(notice, setNotice);

  const [overview, setOverview] = useState<PayrollEmployeeMonth[]>([]);
  const [payments, setPayments] = useState<PayrollPaymentItem[]>([]);

  const [activeItem, setActiveItem] = useState<PayrollEmployeeMonth | null>(null);
  const [recordingPaymentItem, setRecordingPaymentItem] =
    useState<PayrollPaymentItem | null>(null);
  const [paymentNote, setPaymentNote] = useState("");

  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(
    null,
  );
  const [confirmReason, setConfirmReason] = useState("");
  const [confirmError, setConfirmError] = useState<string | null>(null);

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
        err instanceof Error
          ? err.message
          : "Failed to load payroll data from database.",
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

  const openConfirmation = (cfg: PendingConfirm) => {
    setConfirmReason("");
    setConfirmError(null);
    setPendingConfirm(cfg);
  };

  const handleSaveRunFromEditor = async (
    employeeId: string,
    payload: PayrollRunPayload,
  ) => {
    setSaving(true);
    try {
      const updated = await savePayrollRun(employeeId, payload);
      setNotice(
        updated.status === "reviewed"
          ? "Payslip reviewed."
          : "Draft saved.",
      );
      setActiveItem(null);
      setPageMode("list");
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  const handleOpenOverviewItem = (item: PayrollEmployeeMonth) => {
    setError(null);
    setNotice(null);
    setActiveItem(item);
    const status = item.run?.status;
    if (!status || status === "draft") {
      setPageMode("edit");
    } else {
      setPageMode("detail");
    }
  };

  const handleBackFromEditor = (isDirty: boolean) => {
    if (!isDirty) {
      setActiveItem(null);
      setPageMode("list");
      return;
    }
    openConfirmation({
      title: "Leave without saving?",
      description: "Your unsaved edits on this payslip draft will be discarded.",
      confirmLabel: "Discard changes",
      onConfirm: async () => {
        setActiveItem(null);
        setPageMode("list");
      },
    });
  };

  const handleDiscardDraft = (
    runId: string,
    employeeName: string,
    versionNum = 1,
  ) => {
    openConfirmation({
      title: `Discard payroll draft · ${formatMonthLabel(month)}`,
      description: `Discard the saved draft (v${versionNum}) for ${employeeName}? This removes the draft and resets the employee's payroll entry for this month to live database attendance and salary structure.`,
      confirmLabel: "Discard draft",
      onConfirm: async () => {
        setSaving(true);
        setError(null);
        try {
          await discardPayrollDraft(runId);
          setActiveItem(null);
          setPageMode("list");
          setNotice(`Draft discarded for ${employeeName}.`);
          await loadData();
        } catch (err) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to discard payroll draft.",
          );
        } finally {
          setSaving(false);
        }
      },
    });
  };

  const handleTransitionActiveItem = async (
    targetStatus: "draft" | "approved" | "published",
    options?: { createCorrection?: boolean; note?: string },
  ) => {
    if (!activeItem?.run) return;
    setSaving(true);
    setError(null);
    try {
      const details = buildInitialRunDetails(
        activeItem.profile,
        activeItem.attendance,
        activeItem.run,
        activeItem.run.status !== "published" || Boolean(options?.createCorrection),
      );
      const nextDetails = {
        ...details,
        ...(options?.note ? { note: options.note } : {}),
        ...(targetStatus === "draft"
          ? { attendance_verified: false, pay_verified: false }
          : {}),
      };
      const summary = computePaySummary(activeItem.attendance, nextDetails);
      const updatedRun = await savePayrollRun(activeItem.employee.id, {
        payroll_month: month,
        status: targetStatus,
        create_correction: Boolean(options?.createCorrection),
        gross_pay: summary.grossPay,
        total_deductions: summary.totalDeductions,
        net_pay: summary.netPay,
        details: nextDetails,
      });
      const updatedItem = await getPayrollEmployeeMonth(
        activeItem.employee.id,
        month,
      );
      await loadData();
      if (options?.createCorrection) {
        setActiveItem(updatedItem);
        setPageMode("edit");
        setNotice(`Correction draft v${updatedRun.version} created.`);
      } else if (targetStatus === "draft") {
        setActiveItem(updatedItem);
        setPageMode("edit");
        setNotice("Payslip reopened as draft.");
      } else {
        setActiveItem(null);
        setPageMode("list");
        setNotice(
          targetStatus === "approved"
            ? "Approved and locked."
            : "Payslip published.",
        );
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update payroll run.",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleBulkAction = (targetStatus: "approved" | "published") => {
    const sourceStatus = targetStatus === "approved" ? "reviewed" : "approved";
    const matching = overview.filter(
      (item) => item.run?.status === sourceStatus,
    );
    if (matching.length === 0) return;
    const total = matching.reduce(
      (sum, item) => sum + (item.run?.net_pay ?? 0),
      0,
    );
    const label = targetStatus === "approved" ? "Approve & lock" : "Publish";
    openConfirmation({
      title: `${label} · ${formatMonthLabel(month)}`,
      description: `${matching.map((m) => m.employee.employee_name).join(", ")} · ${formatMoney(total)} net. ${
        targetStatus === "approved"
          ? "Amounts will be locked. Employees cannot see them yet."
          : "Release published payslips for payment processing?"
      }`,
      confirmLabel: label,
      onConfirm: async () => {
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
          setError(
            err instanceof Error ? err.message : "Bulk status update failed.",
          );
        } finally {
          setSaving(false);
        }
      },
    });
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
      setActiveItem(null);
      setPageMode("list");
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to record payment.",
      );
    } finally {
      setSaving(false);
    }
  };

  const openPaymentSlipPage = async (paymentItem: PayrollPaymentItem) => {
    setError(null);
    setNotice(null);
    try {
      const full = await getPayrollEmployeeMonth(
        paymentItem.employee.id,
        month,
      );
      setActiveItem(full);
      setRecordingPaymentItem(paymentItem);
      setPageMode("detail");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load payslip.");
    }
  };

  const openRecordPaymentPage = (paymentItem: PayrollPaymentItem) => {
    setError(null);
    setNotice(null);
    setRecordingPaymentItem(paymentItem);
    setPaymentNote("");
    setPageMode("record-payment");
  };

  const renderInlineConfirm = () => {
    if (!pendingConfirm) return null;
    return (
      <div className="no-print overflow-hidden rounded-2xl border border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-white/[0.03]">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
          {pendingConfirm.title}
        </h2>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
          {pendingConfirm.description}
        </p>

        {pendingConfirm.requireReason ? (
          <div className="mt-4 max-w-xl">
            <label className="mb-1.5 block text-xs font-medium text-gray-700 dark:text-gray-300">
              Reason <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={confirmReason}
              onChange={(e) => {
                setConfirmReason(e.target.value);
                setConfirmError(null);
              }}
              placeholder={
                pendingConfirm.reasonPlaceholder ||
                "Enter reason for this action"
              }
              maxLength={250}
              className="h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 focus:border-[#00a6f4] focus:outline-none dark:border-gray-700 dark:bg-gray-900 dark:text-white"
            />
          </div>
        ) : null}

        {confirmError ? (
          <div
            role="alert"
            className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
          >
            {confirmError}
          </div>
        ) : null}

        <div className="mt-6 flex flex-wrap justify-end gap-2.5">
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              setPendingConfirm(null);
              setConfirmReason("");
              setConfirmError(null);
            }}
            className="h-10 rounded-lg border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              const trimmed = confirmReason.trim();
              if (pendingConfirm.requireReason && !trimmed) {
                setConfirmError("Enter a reason before continuing.");
                return;
              }
              const fn = pendingConfirm.onConfirm;
              setPendingConfirm(null);
              setConfirmReason("");
              setConfirmError(null);
              void fn(trimmed);
            }}
            className="h-10 rounded-lg bg-[#00a6f4] px-4 text-sm font-semibold text-white hover:bg-[#028fcf] disabled:opacity-60"
          >
            {saving ? "Processing…" : pendingConfirm.confirmLabel}
          </button>
        </div>
      </div>
    );
  };

  const renderDetailPage = () => {
    if (!activeItem) return null;
    const status = activeItem.run?.status ?? "draft";
    const statusLabel =
      status === "reviewed"
        ? "Reviewed payslip"
        : status === "approved"
          ? "Approved payslip"
          : status === "published"
            ? "Published payslip"
            : "Payslip preview";
    const summary = computePaySummary(
      activeItem.attendance,
      buildInitialRunDetails(
        activeItem.profile,
        activeItem.attendance,
        activeItem.run,
      ),
    );
    const adminNote =
      typeof activeItem.run?.details?.note === "string"
        ? activeItem.run.details.note
        : undefined;

    return (
      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]">
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-5 py-4 dark:border-gray-800">
          <div>
            <h2 className="text-base font-semibold text-gray-900 dark:text-white">
              {statusLabel}
            </h2>
            <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
              {activeItem.employee.employee_name} ·{" "}
              {activeItem.employee.employee_code} · {formatMonthLabel(month)} ·
              v{activeItem.run?.version ?? 1}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveItem(null);
                setRecordingPaymentItem(null);
                setPageMode("list");
              }}
              className="h-9 rounded-lg border border-gray-300 px-3 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              {isPaymentsScreen ? "Back to payments" : "Back"}
            </button>

            {status === "published" ? (
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#00a6f4] px-3 text-xs font-medium text-[#0877ad] hover:bg-[#eff9ff] dark:border-[#00a6f4]/50 dark:text-[#66ceff] dark:hover:bg-[#00a6f4]/10"
              >
                <Printer className="size-4" /> Print / Save PDF
              </button>
            ) : null}

            {!isPaymentsScreen && status === "reviewed" ? (
              <>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleTransitionActiveItem("draft")}
                  className="h-9 rounded-lg border border-gray-300 px-3 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
                >
                  Edit draft
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    openConfirmation({
                      title: `Approve & lock · ${formatMonthLabel(month)}`,
                      description: `${activeItem.employee.employee_name} · ${formatMoney(summary.netPay)} net. Amounts will be locked.`,
                      confirmLabel: "Approve & lock",
                      onConfirm: async () => {
                        await handleTransitionActiveItem("approved");
                      },
                    })
                  }
                  className="h-9 rounded-lg bg-[#00a6f4] px-3.5 text-xs font-semibold text-white hover:bg-[#028fcf] disabled:opacity-60"
                >
                  Approve &amp; lock
                </button>
              </>
            ) : null}

            {!isPaymentsScreen && status === "approved" ? (
              <>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    openConfirmation({
                      title: "Reopen approved payslip?",
                      description: "The current approval will be cleared.",
                      confirmLabel: "Reopen",
                      requireReason: true,
                      reasonPlaceholder: "Enter reason for reopening",
                      onConfirm: async (reason) => {
                        await handleTransitionActiveItem("draft", {
                          note: reason,
                        });
                      },
                    })
                  }
                  className="h-9 rounded-lg border border-gray-300 px-3 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
                >
                  Reopen
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    openConfirmation({
                      title: `Publish · ${formatMonthLabel(month)}`,
                      description: `${activeItem.employee.employee_name} · ${formatMoney(summary.netPay)} net. Publish this payslip?`,
                      confirmLabel: "Publish payslip",
                      onConfirm: async () => {
                        await handleTransitionActiveItem("published");
                      },
                    })
                  }
                  className="h-9 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  Publish payslip
                </button>
              </>
            ) : null}

            {!isPaymentsScreen && status === "published" ? (
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  openConfirmation({
                    title: "Create a corrected version?",
                    description:
                      "The original remains visible until you publish the correction.",
                    confirmLabel: `Create draft v${(activeItem.run?.version ?? 1) + 1}`,
                    onConfirm: async () => {
                      await handleTransitionActiveItem("draft", {
                        createCorrection: true,
                      });
                    },
                  })
                }
                className="h-9 rounded-lg border border-[#00a6f4] px-3 text-xs font-semibold text-[#0877ad] hover:bg-[#eff9ff] disabled:opacity-60 dark:text-[#66ceff] dark:hover:bg-[#00a6f4]/10"
              >
                Create correction
              </button>
            ) : null}

            {isPaymentsScreen &&
            recordingPaymentItem &&
            !recordingPaymentItem.run.is_paid ? (
              <button
                type="button"
                onClick={() => openRecordPaymentPage(recordingPaymentItem)}
                className="h-9 rounded-lg bg-[#00a6f4] px-3.5 text-xs font-semibold text-white hover:bg-[#028fcf]"
              >
                {recordingPaymentItem.prior_paid_version !== null
                  ? "Reconcile"
                  : "Record payment"}
              </button>
            ) : null}
          </div>
        </div>

        <div className="p-5 sm:p-6">
          <div className="mx-auto max-w-4xl">
            <PayslipPreviewSheet
              employee={activeItem.employee}
              profile={activeItem.profile}
              payrollMonth={month}
              summary={summary}
              run={activeItem.run}
              adminNote={adminNote}
            />
          </div>
        </div>
      </div>
    );
  };

  const renderRecordPaymentPage = () => {
    if (!recordingPaymentItem) return null;
    const hasPrior =
      recordingPaymentItem.prior_paid_version !== null &&
      recordingPaymentItem.prior_paid_net !== null;
    const delta = hasPrior
      ? recordingPaymentItem.run.net_pay -
        (recordingPaymentItem.prior_paid_net ?? 0)
      : 0;

    return (
      <div className="no-print overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-5 py-4 dark:border-gray-800">
          <div>
            <h2 className="text-base font-semibold text-gray-900 dark:text-white">
              {hasPrior ? "Reconcile salary payment" : "Record payment check"}
            </h2>
            <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
              {recordingPaymentItem.employee.employee_name} ·{" "}
              {recordingPaymentItem.employee.employee_code} ·{" "}
              {formatMonthLabel(month)} · v{recordingPaymentItem.run.version}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setRecordingPaymentItem(null);
              setPaymentNote("");
              setPageMode("list");
            }}
            className="h-9 rounded-lg border border-gray-300 px-3 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
          >
            Back to payments
          </button>
        </div>

        <form
          onSubmit={handleConfirmRecordPayment}
          className="space-y-5 p-5 sm:p-6"
        >
          <div className="grid grid-cols-1 gap-4 rounded-xl bg-[#eff9ff] p-4 dark:bg-[#00a6f4]/10 sm:grid-cols-3">
            <div>
              <div className="text-xs text-gray-500 dark:text-gray-400">
                Employee
              </div>
              <div className="mt-0.5 font-semibold text-gray-900 dark:text-white">
                {recordingPaymentItem.employee.employee_name}
              </div>
              <div className="text-xs text-gray-500 dark:text-gray-400">
                {recordingPaymentItem.employee.employee_code}
                {recordingPaymentItem.employee.department
                  ? ` · ${recordingPaymentItem.employee.department}`
                  : ""}
              </div>
            </div>
            <div>
              <div className="text-xs text-gray-500 dark:text-gray-400">
                Bank / Account
              </div>
              <div className="mt-0.5 font-medium text-gray-900 dark:text-white">
                {recordingPaymentItem.employee.bank_name || "No bank recorded"}
              </div>
              <div className="text-xs text-gray-500 dark:text-gray-400">
                {maskIdentifier(recordingPaymentItem.employee.account_number)}
                {recordingPaymentItem.employee.ifsc_code
                  ? ` · ${recordingPaymentItem.employee.ifsc_code}`
                  : ""}
              </div>
            </div>
            <div>
              <div className="text-xs text-gray-500 dark:text-gray-400">
                Net payable
              </div>
              <div className="mt-0.5 text-xl font-bold tabular-nums text-[#0877ad] dark:text-[#66ceff]">
                {formatMoney(recordingPaymentItem.run.net_pay)}
              </div>
              <div className="text-xs text-gray-500 dark:text-gray-400">
                Version {recordingPaymentItem.run.version}
              </div>
            </div>
          </div>

          {hasPrior ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
              Previously recorded v{recordingPaymentItem.prior_paid_version} (
              {formatMoney(recordingPaymentItem.prior_paid_net ?? 0)}). Confirm
              that the difference of{" "}
              <strong>
                {delta >= 0 ? "+" : ""}
                {formatMoney(delta)}
              </strong>{" "}
              has been reconciled.
            </div>
          ) : (
            <p className="text-sm text-gray-600 dark:text-gray-300">
              Record this published payslip as paid in the register. This records
              the disbursement check and does not initiate an automated bank
              transfer.
            </p>
          )}

          <div className="max-w-xl">
            <label className="mb-1.5 block text-xs font-medium text-gray-700 dark:text-gray-300">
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

          <div className="flex flex-wrap justify-end gap-2.5 border-t border-gray-200 pt-4 dark:border-gray-800">
            <button
              type="button"
              onClick={() => {
                setRecordingPaymentItem(null);
                setPaymentNote("");
                setPageMode("list");
              }}
              className="h-10 rounded-lg border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-10 rounded-lg bg-[#00a6f4] px-5 text-sm font-semibold text-white hover:bg-[#028fcf] disabled:opacity-60"
            >
              {saving ? "Recording…" : "Confirm record"}
            </button>
          </div>
        </form>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {pageMode === "list" && !pendingConfirm ? (
        <div className="no-print flex flex-col gap-4 rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-white/[0.03] sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-semibold text-gray-900 dark:text-white">
              {isPaymentsScreen ? "Payments" : "Payrolls"}
            </h1>
            <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">
              {isPaymentsScreen
                ? `Published salary disbursements for ${formatMonthLabel(month)}`
                : `Live employee salaries, attendance proration, and payslip workflow for ${formatMonthLabel(month)}`}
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
                  setPageMode("list");
                  setActiveItem(null);
                  setRecordingPaymentItem(null);
                  setPendingConfirm(null);
                  setConfirmReason("");
                  setConfirmError(null);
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
              <RefreshCw
                className={`size-4 ${loading ? "animate-spin" : ""}`}
              />
              Refresh
            </button>

            {!isPaymentsScreen && statusCounts.reviewed > 0 ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => handleBulkAction("approved")}
                className="h-10 rounded-lg bg-[#00a6f4] px-3.5 text-sm font-semibold text-white hover:bg-[#028fcf] disabled:opacity-60"
              >
                Approve reviewed ({statusCounts.reviewed})
              </button>
            ) : null}

            {!isPaymentsScreen && statusCounts.approved > 0 ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => handleBulkAction("published")}
                className="h-10 rounded-lg bg-emerald-600 px-3.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                Publish approved ({statusCounts.approved})
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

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

      {pendingConfirm ? (
        renderInlineConfirm()
      ) : pageMode === "edit" && activeItem ? (
        <PayrollRunEditor
          item={activeItem}
          payrollMonth={month}
          saving={saving}
          onBack={handleBackFromEditor}
          onSaveRun={handleSaveRunFromEditor}
          onDiscardDraft={(runId) =>
            handleDiscardDraft(
              runId,
              activeItem.employee.employee_name,
              activeItem.run?.version ?? 1,
            )
          }
          onOpenProfile={() =>
            navigate(
              `/teams?employee_id=${encodeURIComponent(activeItem.employee.id)}&employee_action=edit`,
            )
          }
        />
      ) : pageMode === "detail" && activeItem ? (
        renderDetailPage()
      ) : pageMode === "record-payment" && recordingPaymentItem ? (
        renderRecordPaymentPage()
      ) : isPaymentsScreen ? (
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
                  Approve and publish payroll runs in Payrolls before recording
                  salary disbursements.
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
                      <th className="px-4 py-3 text-left font-medium">
                        Employee
                      </th>
                      <th className="px-4 py-3 text-left font-medium">
                        Bank / Account
                      </th>
                      <th className="px-4 py-3 text-right font-medium">
                        Net Pay
                      </th>
                      <th className="px-4 py-3 text-left font-medium">
                        Status
                      </th>
                      <th className="px-4 py-3 text-right font-medium">
                        Actions
                      </th>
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
                        <tr
                          key={row.run.id}
                          className="hover:bg-gray-50/70 dark:hover:bg-white/[0.02]"
                        >
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-2.5">
                              <span className="inline-grid size-9 shrink-0 place-items-center rounded-full bg-[#eff9ff] text-xs font-semibold text-[#0877ad] dark:bg-[#00a6f4]/15 dark:text-[#66ceff]">
                                {getInitials(row.employee.employee_name)}
                              </span>
                              <div>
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
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3.5 text-xs text-gray-600 dark:text-gray-300">
                            <div>
                              {row.employee.bank_name || "No bank recorded"}
                            </div>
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
                                  {row.run.paid_note
                                    ? ` · ${row.run.paid_note}`
                                    : ""}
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
                                onClick={() => void openPaymentSlipPage(row)}
                                className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
                              >
                                View slip
                              </button>
                              {!row.run.is_paid ? (
                                <button
                                  type="button"
                                  onClick={() => openRecordPaymentPage(row)}
                                  className="rounded-lg bg-[#00a6f4] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#028fcf]"
                                >
                                  {hasPrior ? "Reconcile" : "Record"}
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
                Total net pay
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-gray-900 dark:text-white">
                {formatMoney(statusCounts.totalNet)}
              </div>
            </div>
          </div>

          <div className="no-print overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-5 dark:border-gray-800">
              <div className="flex flex-wrap">
                {(
                  [
                    ["run", "Payroll", Wallet],
                    ["payslips", "Payslips", FileText],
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
              <span className="py-2 text-xs text-gray-500 dark:text-gray-400">
                {statusCounts.draft} drafts · {statusCounts.reviewed} reviewed ·{" "}
                {statusCounts.approved} approved · {statusCounts.published}{" "}
                published
              </span>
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
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="border-b border-gray-200 bg-gray-50 text-xs uppercase text-gray-500 dark:border-gray-800 dark:bg-gray-900/50 dark:text-gray-400">
                        <tr>
                          <th className="px-4 py-3 text-left font-medium">
                            Employee
                          </th>
                          <th className="px-4 py-3 text-left font-medium">
                            Payable Days
                          </th>
                          <th className="px-4 py-3 text-right font-medium">
                            Monthly Base
                          </th>
                          <th className="px-4 py-3 text-right font-medium">
                            Net Pay
                          </th>
                          <th className="px-4 py-3 text-left font-medium">
                            Status
                          </th>
                          <th className="px-4 py-3 text-right font-medium">
                            Action
                          </th>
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
                          const meta =
                            RUN_STATUS_META[statusKey] ?? RUN_STATUS_META.none;
                          const netToDisplay = item.run
                            ? item.run.net_pay
                            : summary.netPay;

                          return (
                            <tr
                              key={item.employee.id}
                              className="hover:bg-gray-50/70 dark:hover:bg-white/[0.02]"
                            >
                              <td className="px-4 py-3.5">
                                <div className="flex items-center gap-2.5">
                                  <span className="inline-grid size-9 shrink-0 place-items-center rounded-full bg-[#eff9ff] text-xs font-semibold text-[#0877ad] dark:bg-[#00a6f4]/15 dark:text-[#66ceff]">
                                    {getInitials(item.employee.employee_name)}
                                  </span>
                                  <div>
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
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-3.5">
                                <div className="font-medium text-gray-900 dark:text-white">
                                  {summary.payableDays} /{" "}
                                  {item.attendance.days_in_month}
                                </div>
                                <div className="text-xs text-gray-500 dark:text-gray-400">
                                  {item.attendance.eligible_days === 0
                                    ? "Not joined in month"
                                    : summary.lossDays > 0
                                      ? `${summary.lossDays} unpaid`
                                      : "No unpaid days"}
                                  {item.attendance.eligible_days > 0 &&
                                  item.attendance.eligible_days !==
                                    item.attendance.days_in_month
                                    ? " · Partial month"
                                    : ""}
                                  {item.attendance.pending_days > 0
                                    ? ` · ${item.attendance.pending_days} pending`
                                    : ""}
                                </div>
                              </td>
                              <td className="px-4 py-3.5 text-right tabular-nums text-gray-700 dark:text-gray-300">
                                {formatMoney(summary.monthlyFixedTotal)}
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
                                <div className="inline-flex items-center gap-2">
                                  {item.run?.status === "draft" ? (
                                    <button
                                      type="button"
                                      disabled={saving}
                                      onClick={() =>
                                        handleDiscardDraft(
                                          item.run!.id,
                                          item.employee.employee_name,
                                          item.run!.version,
                                        )
                                      }
                                      className="rounded-lg border border-red-300 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-60 dark:border-red-800/60 dark:text-red-300 dark:hover:bg-red-950/30"
                                    >
                                      Discard draft
                                    </button>
                                  ) : null}
                                  <button
                                    type="button"
                                    onClick={() => handleOpenOverviewItem(item)}
                                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                                      statusKey === "none" || statusKey === "draft"
                                        ? "border border-[#00a6f4] text-[#0877ad] hover:bg-[#eff9ff] dark:text-[#66ceff] dark:hover:bg-[#00a6f4]/10"
                                        : statusKey === "published"
                                          ? "border border-gray-300 text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
                                          : "bg-[#00a6f4] text-white hover:bg-[#028fcf]"
                                    }`}
                                  >
                                    {statusKey === "none" || statusKey === "draft"
                                      ? "Review"
                                      : statusKey === "reviewed"
                                        ? "Approve"
                                        : statusKey === "approved"
                                          ? "Publish"
                                          : "View"}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 px-5 py-4 text-sm dark:border-gray-800">
                    <span className="text-gray-500 dark:text-gray-400">
                      {overview.length} employees · {statusCounts.published}{" "}
                      published
                    </span>
                    <div className="text-right">
                      <div className="text-xs text-gray-500 dark:text-gray-400">
                        Total net pay · all employees
                      </div>
                      <div className="text-lg font-bold tabular-nums text-gray-900 dark:text-white">
                        {formatMoney(statusCounts.totalNet)}
                      </div>
                    </div>
                  </div>
                </>
              )
            ) : publishedItems.length === 0 ? (
              <div className="p-8 text-center text-sm text-gray-500 dark:text-gray-400">
                No published payslips for {formatMonthLabel(month)} yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b border-gray-200 bg-gray-50 text-xs uppercase text-gray-500 dark:border-gray-800 dark:bg-gray-900/50 dark:text-gray-400">
                    <tr>
                      <th className="px-4 py-3 text-left font-medium">
                        Employee
                      </th>
                      <th className="px-4 py-3 text-left font-medium">
                        Version
                      </th>
                      <th className="px-4 py-3 text-right font-medium">
                        Gross Pay
                      </th>
                      <th className="px-4 py-3 text-right font-medium">
                        Net Pay
                      </th>
                      <th className="px-4 py-3 text-left font-medium">
                        Disbursement
                      </th>
                      <th className="px-4 py-3 text-right font-medium">
                        Payslip
                      </th>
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
                            onClick={() => {
                              setActiveItem(item);
                              setPageMode("detail");
                            }}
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
            )}
          </div>
        </>
      )}
    </div>
  );
}
