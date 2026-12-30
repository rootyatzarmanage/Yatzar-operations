import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Check, Search, SlidersHorizontal, X } from "lucide-react";
import {
  bulkDecideAttendanceApprovals,
  decideAttendanceApproval,
  listAttendanceApprovals,
  type AttendanceRequestItem,
} from "@/api/attendance";
import { useAuth } from "@/context/AuthContext";
import RecordAttendanceModal from "./RecordAttendanceModal";
import { useAutoDismissMessage } from "@/hooks/useAutoDismissMessage";
import { getVisiblePageNumbers } from "@/utils/pagination";

type Props = {
  onPendingCountChange?: (count: number) => void;
};

const TYPE_LABELS: Record<AttendanceRequestItem["request_type"], string> = {
  duty: "On Duty",
  leave: "Leave",
  reg: "Regularization",
  flag: "Flagged punch",
};

const TYPE_CHIPS: Record<AttendanceRequestItem["request_type"], string> = {
  duty: "bg-[#ebe7fd] text-[#6b4de0] dark:bg-[#271f4d] dark:text-[#a78bfa]",
  leave: "bg-[#fdeed2] text-[#b86a00] dark:bg-[#38290b] dark:text-[#fbbf24]",
  reg: "bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300",
  flag: "bg-error-50 text-error-700 dark:bg-error-500/15 dark:text-error-300",
};

const STATUS_CHIPS: Record<AttendanceRequestItem["status"], string> = {
  pending: "bg-[#fdeed2] text-[#b86a00] dark:bg-[#38290b] dark:text-[#fbbf24]",
  approved: "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-300",
  rejected: "bg-error-50 text-error-700 dark:bg-error-500/15 dark:text-error-300",
};

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function formatShortDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  const dt = new Date(y, m - 1, d);
  return `${DAYS[dt.getDay()]} ${d} ${MONTHS[m - 1]}`;
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

function formatInputTime(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export default function ApprovalsTab({ onPendingCountChange }: Props) {
  const { user } = useAuth();
  const [punchReview, setPunchReview] = useState<(AttendanceRequestItem & {
    requested_in_minutes: number;
    requested_out_minutes: number;
  }) | null>(null);
  const [items, setItems] = useState<AttendanceRequestItem[]>([]);
  const [total, setTotal] = useState(0);
  const [perPage, setPerPage] = useState(5);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [requestType, setRequestType] = useState("all");
  const [statusFilter, setStatusFilter] = useState("pending");
  const [sortBy, setSortBy] = useState<"who" | "type" | "date" | "slot">("date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [rejectItems, setRejectItems] = useState<AttendanceRequestItem[]>([]);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectError, setRejectError] = useState("");
  const rejectDialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (rejectItems.length) rejectDialog.current?.showModal();
  }, [rejectItems]);

  useAutoDismissMessage(notice, setNotice);

  const loadApprovals = useCallback(async () => {
    const data = await listAttendanceApprovals({
      search: search.trim() || undefined,
      request_type: requestType,
      status: statusFilter,
      sort_by: sortBy,
      sort_dir: sortDir,
      page,
      per_page: perPage,
    });
    setItems(data.items);
    setTotal(data.total);
    onPendingCountChange?.(data.pending_count);
    setSelectedIds((prev) =>
      prev.filter((id) => data.items.some((it) => it.id === id && it.status === "pending")),
    );
  }, [search, requestType, statusFilter, sortBy, sortDir, page, perPage, onPendingCountChange]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      void listAttendanceApprovals({
        search: search.trim() || undefined,
        request_type: requestType,
        status: statusFilter,
        sort_by: sortBy,
        sort_dir: sortDir,
        page,
        per_page: perPage,
      })
        .then((data) => {
          if (!active) return;
          setItems(data.items);
          setTotal(data.total);
          onPendingCountChange?.(data.pending_count);
          setSelectedIds((prev) =>
            prev.filter((id) =>
              data.items.some((it) => it.id === id && it.status === "pending"),
            ),
          );
          setError("");
        })
        .catch((reason: unknown) => {
          if (active) {
            setError(
              reason instanceof Error
                ? reason.message
                : "Unable to load attendance approvals.",
            );
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 150);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [search, requestType, statusFilter, sortBy, sortDir, page, perPage, onPendingCountChange]);

  const handleSort = (col: "who" | "type" | "date" | "slot") => {
    if (sortBy === col) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(col);
      setSortDir("asc");
    }
  };

  const pendingOnPage = items.filter((it) => it.status === "pending");
  const allSelectedOnPage =
    pendingOnPage.length > 0 &&
    pendingOnPage.every((it) => selectedIds.includes(it.id));

  const toggleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(pendingOnPage.map((it) => it.id));
    } else {
      setSelectedIds([]);
    }
  };

  const toggleOne = (id: string, checked: boolean) => {
    setSelectedIds((prev) =>
      checked ? [...prev, id] : prev.filter((item) => item !== id),
    );
  };

  const handleApprove = async (item: AttendanceRequestItem) => {
    if (user?.role === "Super Admin" && item.request_type === "reg" &&
        item.requested_in_minutes != null && item.requested_out_minutes != null) {
      setPunchReview({
        ...item,
        requested_in_minutes: item.requested_in_minutes,
        requested_out_minutes: item.requested_out_minutes,
      });
      return;
    }
    setBusy(true);
    setError("");
    try {
      await decideAttendanceApproval(item.id, { decision: "approved" });
      await loadApprovals();
      setNotice(
        `Approved: ${item.employee_name} · ${TYPE_LABELS[item.request_type]}`,
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to update request.");
    } finally {
      setBusy(false);
    }
  };

  const handleBulkApprove = async () => {
    if (!selectedIds.length) return;
    setBusy(true);
    setError("");
    try {
      const res = await bulkDecideAttendanceApprovals({
        request_ids: selectedIds,
        decision: "approved",
      });
      setSelectedIds([]);
      await loadApprovals();
      setNotice(
        `Approved ${res.length} request${res.length === 1 ? "" : "s"}.`,
      );
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to process selected requests.",
      );
    } finally {
      setBusy(false);
    }
  };

  const openRejectDialog = (targets: AttendanceRequestItem[]) => {
    if (busy || !targets.length) return;
    setRejectReason("");
    setRejectError("");
    setRejectItems(targets);
  };

  const closeRejectDialog = () => {
    rejectDialog.current?.close();
    setRejectItems([]);
  };

  const rejectWithReason = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const reason = rejectReason.trim();
    if (busy || !reason || !rejectItems.length) return;
    setBusy(true);
    setError("");
    setRejectError("");
    try {
      if (rejectItems.length === 1) {
        await decideAttendanceApproval(rejectItems[0].id, { decision: "rejected", review_note: reason });
      } else {
        await bulkDecideAttendanceApprovals({
          request_ids: rejectItems.map((item) => item.id),
          decision: "rejected",
          review_note: reason,
        });
      }
    } catch (failure) {
      setRejectError(failure instanceof Error ? failure.message : "Unable to reject the request.");
      setBusy(false);
      return;
    }
    closeRejectDialog();
    const rejectedIds = new Set(rejectItems.map(({ id }) => id));
    setSelectedIds((ids) => ids.filter((id) => !rejectedIds.has(id)));
    setNotice(rejectItems.length === 1
      ? `Rejected: ${rejectItems[0].employee_name} · ${TYPE_LABELS[rejectItems[0].request_type]}`
      : `Rejected ${rejectItems.length} requests.`);
    try {
      await loadApprovals();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to reload attendance approvals.");
    } finally {
      setBusy(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const pageNumbers = getVisiblePageNumbers(page, totalPages);

  return (
    <div className="space-y-4">
      {rejectItems.length > 0 && (
        <dialog
          ref={rejectDialog}
          aria-labelledby="attendance-reject-title"
          onCancel={(event) => {
            event.preventDefault();
            if (!busy) closeRejectDialog();
          }}
          className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl border border-gray-200 bg-white p-6 text-gray-800 shadow-xl backdrop:bg-gray-900/55 dark:border-gray-800 dark:bg-gray-dark dark:text-white/90"
        >
          <form onSubmit={(event) => void rejectWithReason(event)} className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h3 id="attendance-reject-title" className="text-lg font-semibold">
                {rejectItems.length === 1 ? "Reject attendance request" : `Reject ${rejectItems.length} attendance requests`}
              </h3>
              <button type="button" aria-label="Close" onClick={closeRejectDialog} disabled={busy}
                className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 disabled:opacity-50 dark:hover:bg-white/10">
                <X size={18} />
              </button>
            </div>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {rejectItems.length === 1
                ? `Your reason will be emailed to ${rejectItems[0].employee_name}.`
                : "Each employee will receive the reason in their rejection email."}
            </p>
            <label className="block text-sm font-medium">
              Reason for rejection <span className="text-error-500">*</span>
              <textarea
                autoFocus
                required
                rows={3}
                maxLength={500}
                value={rejectReason}
                onChange={(event) => setRejectReason(event.target.value)}
                disabled={busy}
                placeholder="Enter a reason for rejecting the request"
                className="mt-2 w-full rounded-lg border border-gray-200 bg-transparent px-3 py-2.5 text-sm outline-none focus:border-brand-500 dark:border-gray-700"
              />
            </label>
            {rejectError && <p role="alert" className="text-sm text-error-600 dark:text-error-300">{rejectError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={closeRejectDialog} disabled={busy}
                className="h-10 rounded-lg border border-gray-200 px-4 text-sm font-medium disabled:opacity-50 dark:border-gray-700">
                Cancel
              </button>
              <button type="submit" disabled={busy || !rejectReason.trim()}
                className="h-10 rounded-lg bg-error-600 px-4 text-sm font-medium text-white hover:bg-error-700 disabled:opacity-50">
                {busy ? "Sending…" : "Reject and send"}
              </button>
            </div>
          </form>
        </dialog>
      )}
      <div>
        <h3 className="text-base font-semibold text-gray-800 dark:text-white/90">
          Needs your decision
        </h3>
        <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
          Only exceptions reach this list: requests, missed punches and punches outside a boundary.
        </p>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300"
        >
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="rounded-lg border border-success-200 bg-success-50 px-4 py-3 text-sm text-success-700 dark:border-success-500/30 dark:bg-success-500/10 dark:text-success-300"
        >
          {notice}
        </p>
      )}

      {/* Controls bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <label className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
          Show
          <select
            value={perPage}
            onChange={(event) => {
              setPerPage(Number(event.target.value));
              setPage(1);
            }}
            className="h-9 rounded-lg border border-gray-200 bg-transparent px-2.5 text-sm font-medium text-gray-800 outline-none dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
          >
            {[5, 10, 25].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          entries
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 sm:flex-none">
            <Search
              size={15}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              type="search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Search employee or details"
              className="h-9 w-full rounded-lg border border-gray-200 bg-transparent pl-9 pr-3 text-sm text-gray-800 outline-none focus:border-brand-400 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 sm:w-56"
            />
          </div>

          <label className="flex h-9 flex-1 items-center gap-1.5 rounded-lg border border-gray-200 px-2.5 text-xs text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400 sm:flex-none">
            <SlidersHorizontal size={14} className="shrink-0" />
            <select
              aria-label="Filter by request type"
              value={requestType}
              onChange={(event) => {
                setRequestType(event.target.value);
                setPage(1);
              }}
              className="min-w-0 flex-1 bg-transparent text-xs font-semibold text-gray-800 outline-none dark:bg-gray-900 dark:text-white/90"
            >
              <option value="all">Filter: all types</option>
              <option value="duty">On Duty</option>
              <option value="leave">Leave</option>
              <option value="reg">Regularization</option>
              <option value="flag">Flagged punch</option>
            </select>
          </label>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value);
              setPage(1);
              setSelectedIds([]);
            }}
            className="h-9 flex-1 rounded-lg border border-gray-200 bg-transparent px-2.5 text-xs font-semibold text-gray-800 outline-none dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 sm:flex-none"
          >
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="all">All statuses</option>
          </select>
        </div>
      </div>

      {/* Mobile card list */}
      <div className="space-y-2.5 md:hidden">
        {loading ? (
          <div className="rounded-xl border border-gray-200 px-4 py-8 text-center text-sm text-gray-500 dark:border-gray-800">
            Loading approvals…
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-gray-200 px-4 py-8 text-center text-sm text-gray-500 dark:border-gray-800">
            {statusFilter === "pending" && !search && requestType === "all"
              ? "Nothing is waiting. Requests, missed punches and punches outside a boundary will show up here."
              : "No requests match your current filter."}
          </div>
        ) : (
          items.map((item) => {
            const isEarlyFlag =
              item.request_type === "flag" &&
              item.detail_label === "Early check-out";
            const isLateFlag =
              item.request_type === "flag" &&
              item.detail_label === "Late check-in";
            const flagNote = isEarlyFlag
              ? item.reason || item.check_out_note
              : isLateFlag
                ? item.reason || item.check_in_note
                : item.reason;

            return (
              <div
                key={`mobile-${item.id}`}
                className="space-y-2.5 rounded-xl border border-gray-200 p-3.5 dark:border-gray-800"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <input
                      type="checkbox"
                      disabled={item.status !== "pending"}
                      checked={selectedIds.includes(item.id)}
                      onChange={(event) =>
                        toggleOne(item.id, event.target.checked)
                      }
                      aria-label={`Select ${item.employee_name}`}
                      className="size-4 shrink-0 accent-brand-500 disabled:opacity-40"
                    />
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-50 text-xs font-bold text-brand-600 dark:bg-brand-500/15 dark:text-brand-300">
                      {getInitials(item.employee_name)}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-gray-800 dark:text-white/90">
                        {item.employee_name}
                      </div>
                      <div className="text-xs text-gray-500 dark:text-gray-400">
                        {item.employee_code}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${STATUS_CHIPS[item.status]}`}
                  >
                    {item.status}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600 dark:text-gray-300">
                  <span
                    className={`inline-flex rounded-full px-2.5 py-0.5 font-semibold ${TYPE_CHIPS[item.request_type]}`}
                  >
                    {TYPE_LABELS[item.request_type]}
                  </span>
                  <span className="font-medium">
                    {formatShortDate(item.request_date)}
                  </span>
                  <span>· {item.slot_display}</span>
                </div>

                <div className="space-y-0.5 text-xs text-gray-700 dark:text-gray-300">
                  <div>{item.detail_summary}</div>
                  {item.location_name && (
                    <div className="text-gray-500 dark:text-gray-400">
                      <span className="font-semibold">Office / place:</span>{" "}
                      {item.location_name}
                    </div>
                  )}
                  {flagNote && (
                    <div className="text-gray-500 dark:text-gray-400">
                      <span className="font-semibold">
                        {isEarlyFlag
                          ? "Check-out note:"
                          : isLateFlag
                            ? "Check-in note:"
                            : "Note:"}
                      </span>{" "}
                      {flagNote}
                    </div>
                  )}
                </div>

                {item.status === "pending" && (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleApprove(item)}
                      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-success-200 text-xs font-semibold text-success-700 hover:bg-success-50 disabled:opacity-50 dark:border-success-500/30 dark:text-success-300 dark:hover:bg-success-500/10"
                    >
                      <Check size={14} />
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => openRejectDialog([item])}
                      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-error-200 text-xs font-semibold text-error-700 hover:bg-error-50 disabled:opacity-50 dark:border-error-500/30 dark:text-error-300 dark:hover:bg-error-500/10"
                    >
                      <X size={14} />
                      Reject
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Desktop table */}
      <div className="custom-scrollbar hidden overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800 md:block">
        <table className="w-full min-w-[820px] text-left">
          <thead className="bg-gray-50 text-xs font-semibold text-gray-700 dark:bg-white/[0.02] dark:text-gray-200">
            <tr>
              <th className="w-11 px-3 py-3 text-center">
                <input
                  type="checkbox"
                  checked={allSelectedOnPage}
                  disabled={pendingOnPage.length === 0}
                  onChange={(event) => toggleSelectAll(event.target.checked)}
                  aria-label="Select all on this page"
                  className="size-4 accent-brand-500"
                />
              </th>
              {(
                [
                  ["who", "Employee"],
                  ["type", "Request"],
                  ["date", "Date"],
                  ["slot", "Slot"],
                ] as const
              ).map(([key, label]) => (
                <th key={key} className="px-3.5 py-3">
                  <button
                    type="button"
                    onClick={() => handleSort(key)}
                    className="inline-flex items-center gap-1.5 font-semibold"
                  >
                    {label}
                    <span
                      className={`text-[11px] ${
                        sortBy === key ? "text-brand-500" : "text-gray-400"
                      }`}
                    >
                      {sortBy === key ? (sortDir === "asc" ? "↑" : "↓") : "↑↓"}
                    </span>
                  </button>
                </th>
              ))}
              <th className="px-3.5 py-3">Details</th>
              <th className="px-3.5 py-3">Status</th>
              <th className="px-3.5 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 text-sm dark:divide-gray-800">
            {loading ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-gray-500">
                  Loading approvals…
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-gray-500">
                  {statusFilter === "pending" && !search && requestType === "all"
                    ? "Nothing is waiting. Requests, missed punches and punches outside a boundary will show up here."
                    : "No requests match your current filter."}
                </td>
              </tr>
            ) : (
              items.map((item) => (
                <tr
                  key={item.id}
                  className="hover:bg-gray-50/70 dark:hover:bg-white/[0.02]"
                >
                  <td className="px-3 py-3 text-center">
                    <input
                      type="checkbox"
                      disabled={item.status !== "pending"}
                      checked={selectedIds.includes(item.id)}
                      onChange={(event) =>
                        toggleOne(item.id, event.target.checked)
                      }
                      aria-label={`Select ${item.employee_name}`}
                      className="size-4 accent-brand-500 disabled:opacity-40"
                    />
                  </td>
                  <td className="px-3.5 py-3">
                    <div className="flex items-center gap-2.5">
                      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-50 text-xs font-bold text-brand-600 dark:bg-brand-500/15 dark:text-brand-300">
                        {getInitials(item.employee_name)}
                      </span>
                      <div className="min-w-0">
                        <div className="font-semibold text-gray-800 dark:text-white/90">
                          {item.employee_name}
                        </div>
                        <div className="text-xs text-gray-500 dark:text-gray-400">
                          {item.employee_code}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-3.5 py-3">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${TYPE_CHIPS[item.request_type]}`}
                    >
                      {TYPE_LABELS[item.request_type]}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3.5 py-3 text-gray-700 dark:text-gray-200">
                    {formatShortDate(item.request_date)}
                  </td>
                  <td className="whitespace-nowrap px-3.5 py-3 text-gray-700 dark:text-gray-200">
                    {item.slot_display}
                  </td>
                  <td className="max-w-xs px-3.5 py-3 text-gray-700 dark:text-gray-300">
                    <div>{item.detail_summary}</div>
                    {(() => {
                      const isEarlyFlag =
                        item.request_type === "flag" &&
                        item.detail_label === "Early check-out";
                      const isLateFlag =
                        item.request_type === "flag" &&
                        item.detail_label === "Late check-in";
                      const flagNote = isEarlyFlag
                        ? item.reason || item.check_out_note
                        : isLateFlag
                          ? item.reason || item.check_in_note
                          : item.reason;
                      const showCheckInExtra =
                        item.request_type === "reg" &&
                        Boolean(item.check_in_note) &&
                        item.check_in_note !== flagNote;
                      const showCheckOutExtra =
                        item.request_type === "reg" &&
                        Boolean(item.check_out_note) &&
                        item.check_out_note !== flagNote;

                      if (
                        !item.location_name &&
                        !flagNote &&
                        !showCheckInExtra &&
                        !showCheckOutExtra
                      ) {
                        return null;
                      }

                      return (
                        <div className="mt-1 space-y-0.5 text-xs text-gray-500 dark:text-gray-400">
                          {item.location_name && (
                            <div>
                              <span className="font-semibold text-gray-600 dark:text-gray-300">
                                Office / place:
                              </span>{" "}
                              {item.location_name}
                            </div>
                          )}
                          {flagNote && (
                            <div>
                              <span className="font-semibold text-gray-600 dark:text-gray-300">
                                {isEarlyFlag
                                  ? "Check-out note:"
                                  : isLateFlag
                                    ? "Check-in note:"
                                    : "Note:"}
                              </span>{" "}
                              {flagNote}
                            </div>
                          )}
                          {showCheckInExtra && (
                            <div>
                              <span className="font-semibold text-gray-600 dark:text-gray-300">
                                Check-in note:
                              </span>{" "}
                              {item.check_in_note}
                            </div>
                          )}
                          {showCheckOutExtra && (
                            <div>
                              <span className="font-semibold text-gray-600 dark:text-gray-300">
                                Check-out note:
                              </span>{" "}
                              {item.check_out_note}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </td>
                  <td className="whitespace-nowrap px-3.5 py-3">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${STATUS_CHIPS[item.status]}`}
                    >
                      {item.status}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3.5 py-3">
                    {item.status === "pending" ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleApprove(item)}
                          title="Approve"
                          aria-label={`Approve ${item.employee_name} ${TYPE_LABELS[item.request_type]}`}
                          className="grid size-8 place-items-center rounded-lg border border-success-200 text-success-700 hover:bg-success-50 disabled:opacity-50 dark:border-success-500/30 dark:text-success-300 dark:hover:bg-success-500/10"
                        >
                          <Check size={15} />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => openRejectDialog([item])}
                          title="Reject"
                          aria-label={`Reject ${item.employee_name} ${TYPE_LABELS[item.request_type]}`}
                          className="grid size-8 place-items-center rounded-lg border border-error-200 text-error-700 hover:bg-error-50 disabled:opacity-50 dark:border-error-500/30 dark:text-error-300 dark:hover:bg-error-500/10"
                        >
                          <X size={15} />
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs text-gray-400">Decided</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Footer: bulk actions & pagination */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-gray-500 dark:text-gray-400">
        <div className="flex items-center gap-2">
          <span>{selectedIds.length} selected</span>
          {selectedIds.length > 0 && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleBulkApprove()}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-brand-500 px-3 text-xs font-semibold text-white hover:bg-brand-600 disabled:opacity-50"
              >
                <Check size={13} />
                Approve
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => openRejectDialog(pendingOnPage.filter(({ id }) => selectedIds.includes(id)))}
                className="inline-flex h-8 items-center rounded-lg border border-gray-200 px-3 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
              >
                Reject
              </button>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="h-8 rounded-lg border border-gray-200 px-3 font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-45 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
          >
            Previous
          </button>
          {pageNumbers.map((num) => (
            <button
              key={num}
              type="button"
              aria-current={page === num ? "page" : undefined}
              onClick={() => setPage(num)}
              className={`grid h-8 min-w-8 place-items-center rounded-lg border px-2 font-semibold ${
                page === num
                  ? "border-brand-500 bg-brand-500 text-white"
                  : "border-gray-200 text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
              }`}
            >
              {num}
            </button>
          ))}
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="h-8 rounded-lg border border-gray-200 px-3 font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-45 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
          >
            Next
          </button>
        </div>
      </div>
      {punchReview && (
        <RecordAttendanceModal
          employeeId={punchReview.employee_id}
          employeeName={punchReview.employee_name}
          today={punchReview.request_date}
          approvalDate={punchReview.request_date}
          shiftStart={formatInputTime(punchReview.requested_in_minutes)}
          shiftEnd={formatInputTime(punchReview.requested_out_minutes)}
          onClose={() => setPunchReview(null)}
          approvePunches={async (checkIn, checkOut) => {
            await decideAttendanceApproval(punchReview.id, {
              decision: "approved",
              check_in_time: checkIn,
              check_out_time: checkOut,
            });
          }}
          onSaved={async () => {
            setNotice(`Approved attendance for ${punchReview.employee_name}.`);
            await loadApprovals().catch(() => setError("Unable to refresh the approval list."));
          }}
        />
      )}
    </div>
  );
}
