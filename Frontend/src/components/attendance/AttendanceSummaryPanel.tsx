import { useCallback, useEffect, useState, type CSSProperties } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  List,
  ListTree,
  MapPin,
  Plus,
} from "lucide-react";
import {
  employeeCheckIn,
  employeeCheckOut,
  getAdminEmployeeMonthlySummary,
  getAdminEmployeeSummary,
  getEmployeeAttendanceMonthlySummary,
  getEmployeeAttendanceSummary,
  listAttendanceEmployees,
  setEmployeeDefaultLocation,
  type AttendanceDaySummary,
  type AttendanceEmployeeOption,
  type AttendanceMonthlySummary,
  type AttendanceSlot,
  type AttendanceWeeklySummary,
  type EmployeeAttendanceLocation,
  type EmployeeAttendanceSettings,
} from "@/api/attendance";
import { AttendanceMonthCalendar } from "@/components/attendance/AttendanceMonthCalendar";
import SearchableSelect from "@/components/common/SearchableSelect";
import AttendanceSelfieStep from "@/components/attendance/AttendanceSelfieStep";
import RecordAttendanceModal from "@/components/attendance/RecordAttendanceModal";
import CheckInModal from "@/components/attendance/CheckInModal";
import NewRequestModal from "@/components/attendance/NewRequestModal";
import { useAutoDismissMessage } from "@/hooks/useAutoDismissMessage";

type Props = {
  mode: "admin" | "employee";
  canCreateRequest?: boolean;
  locations?: EmployeeAttendanceLocation[];
  onPendingCountChange?: (count: number) => void;
  onSettingsUpdated?: (settings: EmployeeAttendanceSettings) => void;
};

const views = [
  { id: "timeline", label: "Timeline", icon: ListTree },
  { id: "table", label: "Table", icon: List },
  { id: "calendar", label: "Calendar", icon: CalendarDays },
] as const;

type AttendanceView = (typeof views)[number]["id"];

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

function formatRangeDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  return `${String(d).padStart(2, "0")}-${MONTHS[m - 1]}-${y}`;
}

function formatHM(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}

function formatClock(minutes: number): string {
  const m = ((minutes % 1440) + 1440) % 1440;
  const h24 = Math.floor(m / 60);
  const mm = m % 60;
  const suffix = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 || 12;
  return `${h12}:${String(mm).padStart(2, "0")} ${suffix}`;
}

function formatElapsed(checkInIso: string, nowMs: number): string {
  const startMs = new Date(checkInIso).getTime();
  const totalSec = Math.max(0, Math.floor((nowMs - startMs) / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function formatDays(n: number): string {
  const rounded = Math.round(n * 10) / 10;
  return `${rounded} ${rounded === 1 ? "Day" : "Days"}`;
}

function shiftDateIso(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + deltaDays);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

function pctOnScale(minute: number, startM: number, endM: number): number {
  const span = Math.max(60, endM > startM ? endM - startM : 1440 - startM + endM);
  const offset = minute >= startM ? minute - startM : 1440 - startM + minute;
  return Math.max(0, Math.min(100, (offset / span) * 100));
}

function slotStyle(pending: boolean): CSSProperties | undefined {
  if (!pending) return undefined;
  return {
    backgroundImage:
      "repeating-linear-gradient(135deg, transparent 0 6px, color-mix(in srgb, currentColor 16%, transparent) 6px 12px)",
  };
}

function slotClasses(status: AttendanceSlot["status"], pending: boolean): string {
  const map: Record<AttendanceSlot["status"], string> = {
    present: "bg-success-100 text-success-700 dark:bg-success-500/15 dark:text-success-300",
    duty: "bg-[#ebe7fd] text-[#6b4de0] dark:bg-[#271f4d] dark:text-[#a78bfa]",
    leave: "bg-[#fdeed2] text-[#b86a00] dark:bg-[#38290b] dark:text-[#fbbf24]",
    absent: "bg-error-100 text-error-700 dark:bg-error-500/15 dark:text-error-300",
    weekend: "bg-[#fbf3d6] text-[#8a6d00] dark:bg-[#2b2712] dark:text-[#e5c75a]",
    holiday: "bg-[#fbf3d6] text-[#8a6d00] dark:bg-[#2b2712] dark:text-[#e5c75a]",
    none: "bg-transparent text-gray-400 dark:text-gray-500",
  };
  const stripe = pending
    ? " outline-1 outline-dashed outline-current -outline-offset-2"
    : "";
  return `${map[status]}${stripe}`;
}

function slotLabelText(slot: AttendanceSlot): string {
  const base =
    slot.status === "present"
      ? "Present"
      : slot.status === "duty"
        ? `On Duty${slot.label ? ` · ${slot.label}` : ""}`
        : slot.status === "leave"
          ? slot.label || "Leave"
          : slot.status === "absent"
            ? "Absent"
            : slot.status === "weekend"
              ? "Weekend"
              : slot.status === "holiday"
                ? slot.label || "Holiday"
                : "";
  return slot.pending && base ? `${base} · pending` : base;
}

function currentMonthStr(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function shiftMonthStr(monthStr: string, delta: number): string {
  const [y, m] = monthStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
}

export default function AttendanceSummaryPanel({
  mode,
  canCreateRequest = false,
  locations = [],
  onPendingCountChange,
  onSettingsUpdated,
}: Props) {
  const [employees, setEmployees] = useState<AttendanceEmployeeOption[]>([]);
  const [selectedEmpId, setSelectedEmpId] = useState<string>("");
  const [viewMode, setViewMode] = useState<AttendanceView>("timeline");
  const [weekStart, setWeekStart] = useState<string | undefined>(undefined);
  const [monthStr, setMonthStr] = useState<string>(currentMonthStr);
  const [summary, setSummary] = useState<AttendanceWeeklySummary | null>(null);
  const [monthlySummary, setMonthlySummary] =
    useState<AttendanceMonthlySummary | null>(null);
  const [daysMode, setDaysMode] = useState(true);
  const [note, setNote] = useState("");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkingOut, setCheckingOut] = useState(false);
  const [showCheckInModal, setShowCheckInModal] = useState(false);
  const [showCheckOutModal, setShowCheckOutModal] = useState(false);
  const [showRecordModal, setShowRecordModal] = useState(false);
  const [requestModal, setRequestModal] = useState<{
    date: string;
    type: "duty" | "leave" | "reg";
  } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useAutoDismissMessage(notice, setNotice);

  const fetchSummary = useCallback(
    async (
      empId: string,
      wk?: string,
      targetView = viewMode,
      targetMonth: string = monthStr,
      signal?: AbortSignal,
    ) => {
      if (targetView === "calendar") {
        if (mode === "admin") {
          if (!empId) return;
          const data = await getAdminEmployeeMonthlySummary(empId, targetMonth, signal);
          if (signal?.aborted) return;
          setMonthlySummary(data);
          onPendingCountChange?.(data.pending_approvals_count);
        } else {
          const data = await getEmployeeAttendanceMonthlySummary(targetMonth, signal);
          if (signal?.aborted) return;
          setMonthlySummary(data);
        }
        return;
      }

      if (mode === "admin") {
        if (!empId) return;
        const data = await getAdminEmployeeSummary(empId, wk, signal);
        if (signal?.aborted) return;
        setSummary(data);
        onPendingCountChange?.(data.pending_approvals_count);
      } else {
        const data = await getEmployeeAttendanceSummary(wk, signal);
        if (signal?.aborted) return;
        setSummary(data);
      }
    },
    [mode, monthStr, onPendingCountChange, viewMode],
  );

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        if (mode === "admin") {
          const list = await listAttendanceEmployees();
          if (!active) return;
          setEmployees(list);
          if (list.length > 0) {
            const firstId = list[0].id;
            setSelectedEmpId(firstId);
            const data = await getAdminEmployeeSummary(firstId);
            if (!active) return;
            setSummary(data);
            onPendingCountChange?.(data.pending_approvals_count);
          } else {
            setSummary(null);
          }
        } else {
          const data = await getEmployeeAttendanceSummary();
          if (!active) return;
          setSummary(data);
        }
        setError("");
      } catch (reason) {
        if (!active) return;
        setError(
          reason instanceof Error
            ? reason.message
            : "Unable to load attendance summary.",
        );
      } finally {
        if (active) setLoading(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [mode, onPendingCountChange]);

  // Live timer for active check-in
  useEffect(() => {
    if (!summary?.live_checkin) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [summary?.live_checkin]);

  const activeSummary = viewMode === "calendar" ? monthlySummary : summary;
  const nextCheckinStatusAt = activeSummary?.next_checkin_status_at;
  useEffect(() => {
    if (!nextCheckinStatusAt || updating) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void fetchSummary(selectedEmpId, weekStart, viewMode, monthStr, controller.signal).catch(() => {});
    }, Math.max(1000, Date.parse(nextCheckinStatusAt) - Date.now()));
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [fetchSummary, monthStr, nextCheckinStatusAt, selectedEmpId, updating, viewMode, weekStart]);

  const livePunch = summary?.live_checkin;
  const autoCheckoutAt = livePunch?.auto_checkout_at;
  const awaitingPunchReview = Boolean(livePunch?.is_flagged);
  useEffect(() => {
    if (mode !== "employee" || updating || checkingOut || (!autoCheckoutAt && !awaitingPunchReview)) return;
    let active = true;
    let refreshing = false;
    const refreshPunch = async () => {
      const reachedCutoff = autoCheckoutAt && Date.now() >= Date.parse(autoCheckoutAt);
      if (refreshing || (!awaitingPunchReview && !reachedCutoff)) return;
      refreshing = true;
      try {
        const updated = await getEmployeeAttendanceSummary(weekStart);
        if (!active || (updated.live_checkin && updated.live_checkin.is_flagged === awaitingPunchReview)) return;
        const month = viewMode === "calendar"
          ? await getEmployeeAttendanceMonthlySummary(monthStr).catch(() => null)
          : null;
        if (!active) return;
        setSummary(updated);
        if (!updated.live_checkin) setShowCheckOutModal(false);
        if (month) setMonthlySummary(month);
      } catch {
        // The worker or connection may be catching up. Retry on the next tick.
      } finally {
        refreshing = false;
      }
    };
    const interval = window.setInterval(() => void refreshPunch(), 5000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [autoCheckoutAt, awaitingPunchReview, checkingOut, mode, monthStr, updating, viewMode, weekStart]);

  const reloadCurrent = async (wk = weekStart) => {
    setError("");
    try {
      await fetchSummary(selectedEmpId, wk, viewMode, monthStr);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to refresh attendance.",
      );
    }
  };

  const updateSummary = async (update: () => Promise<void>, fallback: string) => {
    setUpdating(true);
    setError("");
    try {
      await update();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : fallback);
    } finally {
      setUpdating(false);
    }
  };

  const handleEmployeeChange = (empId: string) =>
    updateSummary(async () => {
      await fetchSummary(empId, weekStart);
      setSelectedEmpId(empId);
    }, "Unable to load employee attendance.");

  const handleSelectWeek = (nextStart?: string) =>
    updateSummary(async () => {
      await fetchSummary(selectedEmpId, nextStart);
      setWeekStart(nextStart);
    }, "Unable to load week summary.");

  const handleSwitchViewMode = (nextView: AttendanceView) => {
    if (nextView === viewMode) return;
    if (nextView !== "calendar" && viewMode !== "calendar") {
      setViewMode(nextView);
      return;
    }
    return updateSummary(async () => {
      await fetchSummary(selectedEmpId, weekStart, nextView);
      setViewMode(nextView);
    }, "Unable to load attendance view.");
  };

  const handleSelectMonth = (nextMonth: string) =>
    updateSummary(async () => {
      await fetchSummary(selectedEmpId, weekStart, "calendar", nextMonth);
      setMonthStr(nextMonth);
    }, "Unable to load monthly attendance.");

  const handleConfirmCheckIn = async (payload: {
    location_id: string;
    latitude: number | null;
    longitude: number | null;
    late_reason?: string;
    selfie: Blob;
  }) => {
    setCheckingIn(true);
    try {
      const updated = await employeeCheckIn({
        ...payload,
        note: note.trim() || null,
      });
      setSummary(updated);
      setNowMs(Date.now());
      setWeekStart(updated.week_start);
      if (viewMode === "calendar") {
        void getEmployeeAttendanceMonthlySummary(monthStr).then(setMonthlySummary).catch(() => {});
      }
      setNote("");
      setShowCheckInModal(false);
      setNotice(
        updated.live_checkin?.is_flagged
          ? "Late check-in sent for approval."
          : `Checked in at ${updated.live_checkin?.check_in_display ?? ""} · ${updated.live_checkin?.place_name ?? ""}`,
      );
    } finally {
      setCheckingIn(false);
    }
  };

  const handleCheckOut = async (selfie: Blob) => {
    setCheckingOut(true);
    setError("");
    try {
      const updated = await employeeCheckOut({ note: note.trim() || null, selfie });
      setSummary(updated);
      setWeekStart(updated.week_start);
      setShowCheckOutModal(false);
      setNote("");
      if (viewMode === "calendar") {
        void getEmployeeAttendanceMonthlySummary(monthStr).then(setMonthlySummary).catch(() => {});
      }
      const todayRow = updated.days.find((d) => d.is_today);
      setNotice(
        todayRow?.is_flagged && todayRow.is_early
          ? "Early check-out flagged and sent for approval."
          : todayRow && todayRow.worked_minutes >= updated.shift.full_day_minutes
            ? "Checked out. Full day recorded."
            : `Checked out after ${todayRow?.worked_display ?? "00:00"} h.`,
      );
    } finally {
      setCheckingOut(false);
    }
  };

  const checkinClosesAt = summary?.checkin_closes_at;
  useEffect(() => {
    if (mode !== "employee" || !checkinClosesAt) return;
    const timer = window.setTimeout(() => setNowMs(Date.now()), Math.max(0, Date.parse(checkinClosesAt) - Date.now()));
    return () => window.clearTimeout(timer);
  }, [checkinClosesAt, mode]);
  const checkinClosed = Boolean(checkinClosesAt && nowMs >= Date.parse(checkinClosesAt));
  const checkoutOpensAt = livePunch?.checkout_opens_at;
  const checkoutClosesAt = livePunch?.checkout_closes_at;
  const checkoutTooEarly = Boolean(checkoutOpensAt && nowMs < Date.parse(checkoutOpensAt));
  const checkoutClosed = Boolean(
    (autoCheckoutAt && nowMs >= Date.parse(autoCheckoutAt)) ||
    (checkoutClosesAt && nowMs >= Date.parse(checkoutClosesAt) + 60000),
  );
  const checkoutLabel = checkoutTooEarly
    ? `Check-out opens at ${livePunch?.checkout_opens_display ?? ""}`
    : checkoutClosed
      ? "Check-out window closed"
      : livePunch
        ? `Check-out ${formatElapsed(livePunch.check_in_at, nowMs)}`
        : "Check-out";

  const liveElapsedMinutes = summary?.live_checkin
    ? Math.max(
        0,
        Math.floor(
          (nowMs - new Date(summary.live_checkin.check_in_at).getTime()) / 60000,
        ),
      )
    : null;

  const liveNowMinute =
    summary?.live_checkin && liveElapsedMinutes !== null
      ? (summary.live_checkin.check_in_minutes + liveElapsedMinutes) % 1440
      : (summary?.now_minutes ?? 540);

  if (loading) {
    return (
      <p className="py-8 text-sm text-gray-500 dark:text-gray-400">
        Loading attendance summary…
      </p>
    );
  }

  if (mode === "admin" && employees.length === 0 && !error) {
    return (
      <div className="rounded-xl border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
        No active employees found. Add employees in Teams to view their attendance summary.
      </div>
    );
  }

  const shift = activeSummary?.shift;
  const requestDay = mode === "employee" && canCreateRequest
    ? (date: string) => setRequestModal({ date, type: "duty" })
    : undefined;
  const startM = shift?.start_minutes ?? 540;
  const endM = shift?.end_minutes ?? 1080;
  const spanM = Math.max(60, endM > startM ? endM - startM : 1440 - startM + endM);
  const splitPct = shift
    ? pctOnScale(shift.morning_end_minutes, startM, endM)
    : 50;

  const scaleTicks = shift
    ? [
        { pct: 0, label: formatClock(startM) },
        { pct: 25, label: formatClock(startM + Math.round(spanM * 0.25)) },
        { pct: splitPct, label: formatClock(shift.morning_end_minutes) },
        { pct: 75, label: formatClock(startM + Math.round(spanM * 0.75)) },
        { pct: 100, label: formatClock(endM) },
      ]
    : [];

  const liveTodayRow = activeSummary?.days.find((d) => d.is_live);
  const extraLiveMinutes =
    liveTodayRow && liveElapsedMinutes !== null
      ? Math.max(0, liveElapsedMinutes - liveTodayRow.worked_minutes)
      : 0;
  const totals = activeSummary?.totals;
  const totalWorkedWithLive = (totals?.worked_minutes ?? 0) + extraLiveMinutes;
  const deviationWithLive = (totals?.deviation_minutes ?? 0) + extraLiveMinutes;

  return (
    <div className="space-y-4">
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

      {/* Super Admin employee selector */}
      {mode === "admin" && (
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
          <label
            htmlFor="admin-emp-summary-select"
            className="text-sm font-semibold text-gray-700 dark:text-gray-200"
          >
            View attendance of
          </label>
          <div className="w-full sm:w-80">
            <SearchableSelect
              id="admin-emp-summary-select"
              accent="primary"
              aria-label="View attendance of"
              value={selectedEmpId}
              disabled={updating || employees.length === 0}
              className="h-10 font-medium"
              placeholder="Select an employee"
              searchPlaceholder="Search by name or employee code"
              options={employees.map((employee) => ({
                value: employee.id,
                label: `${employee.employee_name} (${employee.employee_code})`,
              }))}
              onChange={(id) => void handleEmployeeChange(id)}
            />
          </div>
        </div>
      )}

      {/* Employee check-in / check-out bar */}
      {mode === "employee" && summary && (
        <div className="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-gray-50/70 p-3 dark:border-gray-800 dark:bg-white/[0.02] sm:flex-row sm:flex-wrap sm:items-center sm:p-4">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-bold text-gray-800 dark:text-white/90">
            <span>{summary.shift.office_name}</span>
            <span className="font-medium text-gray-500 dark:text-gray-400">
              [ {summary.shift.start_display} – {summary.shift.end_display} ]
            </span>
          </div>
          <label className="flex flex-1 items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
            Note
            <input
              type="text"
              maxLength={500}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              aria-label="Attendance punch note"
              className="h-10 w-full min-w-0 rounded-xl border border-gray-200 bg-white px-3 text-sm text-gray-800 outline-none focus:border-brand-500 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 sm:flex-1"
            />
          </label>
          {livePunch && (
            <div className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
              <MapPin size={15} className="shrink-0 text-brand-500" />
              {livePunch.place_name}{livePunch.is_flagged ? " (Flagged for approval)" : ""}
            </div>
          )}
          {livePunch ? (
            <button
              type="button"
              disabled={checkingOut || updating || checkoutTooEarly || checkoutClosed}
              onClick={() => setShowCheckOutModal(true)}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-gray-900 px-4 text-sm font-semibold text-white hover:bg-gray-800 disabled:opacity-60 dark:bg-white dark:text-gray-900 dark:hover:bg-gray-100 sm:w-auto sm:min-w-[176px]"
            >
              <Clock size={16} />
              {checkoutLabel}
            </button>
          ) : (
            <button
              type="button"
              disabled={updating || checkinClosed}
              title={checkinClosed ? "Check-in is closed for today" : undefined}
              onClick={() => setShowCheckInModal(true)}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand-500 px-5 text-sm font-semibold text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:min-w-[160px]"
            >
              <Clock size={16} />
              Check-in
            </button>
          )}
        </div>
      )}

      {activeSummary && shift && totals && (
        <>
          {/* Period switcher, view toggle & New request */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              {viewMode !== "calendar" && summary ? (
                <>
                  <button
                    type="button"
                    disabled={updating}
                    onClick={() => void handleSelectWeek(shiftDateIso(summary.week_start, -7))}
                    aria-label="Previous week"
                    className="disabled:opacity-50 grid size-8 place-items-center rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <span className="text-sm font-semibold text-gray-800 dark:text-white/90">
                    {formatRangeDate(summary.week_start)} –{" "}
                    {formatRangeDate(summary.week_end)}
                  </span>
                  <button
                    type="button"
                    disabled={updating}
                    onClick={() => void handleSelectWeek(shiftDateIso(summary.week_start, 7))}
                    aria-label="Next week"
                    className="disabled:opacity-50 grid size-8 place-items-center rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"
                  >
                    <ChevronRight size={16} />
                  </button>
                  <button
                    type="button"
                    disabled={updating}
                    onClick={() => void handleSelectWeek()}
                    className="disabled:opacity-50 h-8 rounded-lg border border-gray-200 px-3 text-xs font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
                  >
                    This week
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={updating}
                    onClick={() =>
                      void handleSelectMonth(shiftMonthStr(monthStr, -1))
                    }
                    aria-label="Previous month"
                    className="disabled:opacity-50 grid size-8 place-items-center rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <input
                    type="month"
                    disabled={updating}
                    value={monthStr}
                    min="2020-01"
                    max="2040-12"
                    aria-label="Select attendance month"
                    onChange={(e) => {
                      if (e.target.value) void handleSelectMonth(e.target.value);
                    }}
                    className="disabled:opacity-50 h-8 rounded-lg border border-gray-200 bg-transparent px-2 text-xs font-medium text-gray-700 dark:border-gray-700 dark:text-gray-200"
                  />
                  <button
                    type="button"
                    disabled={updating}
                    onClick={() =>
                      void handleSelectMonth(shiftMonthStr(monthStr, 1))
                    }
                    aria-label="Next month"
                    className="disabled:opacity-50 grid size-8 place-items-center rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"
                  >
                    <ChevronRight size={16} />
                  </button>
                  <button
                    type="button"
                    disabled={updating}
                    onClick={() => void handleSelectMonth(currentMonthStr())}
                    className="disabled:opacity-50 h-8 rounded-lg border border-gray-200 px-3 text-xs font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
                  >
                    This month
                  </button>
                </>
              )}
            </div>

            <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto">
              <div
                className="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-0.5 dark:border-gray-700 dark:bg-gray-900"
                role="group"
                aria-label="Attendance summary view"
              >
                {views.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={viewMode === id}
                    disabled={updating}
                    onClick={() => void handleSwitchViewMode(id)}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-brand-500 disabled:opacity-50 ${
                      viewMode === id
                        ? "bg-white text-brand-500 shadow-xs dark:bg-gray-800"
                        : "text-gray-500 hover:text-gray-700 dark:text-gray-400"
                    }`}
                  >
                    <Icon size={15} aria-hidden="true" />
                    {label}
                  </button>
                ))}
              </div>

              {mode === "admin" && (
                <button type="button" disabled={updating} onClick={() => setShowRecordModal(true)} className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-brand-500 px-4 text-sm font-semibold text-white disabled:opacity-50">
                  <Plus size={16} /> Record attendance
                </button>
              )}
              {mode === "employee" && canCreateRequest && (
                <button
                  type="button"
                  onClick={() =>
                    setRequestModal({ date: activeSummary.today, type: "duty" })
                  }
                  className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand-500 px-4 text-sm font-semibold text-white hover:bg-brand-600 sm:flex-none"
                >
                  <Plus size={16} />
                  New request
                </button>
              )}
            </div>
          </div>

          {updating && <p role="status" className="sr-only">Loading attendance…</p>}
          {viewMode === "calendar" && monthlySummary ? (
            <AttendanceMonthCalendar
              key={`${monthlySummary.employee_id}:${monthlySummary.month}`}
              month={monthlySummary.month}
              days={monthlySummary.days}
              dateOfJoining={monthlySummary.date_of_joining}
              onRequestDay={requestDay}
            />
          ) : viewMode === "table" && summary ? (
            <AttendanceWeekTable
              summary={summary}
              liveElapsedMinutes={liveElapsedMinutes}
            />
          ) : (
            <>

          {/* Legend key */}
          <div className="rounded-xl border border-gray-200 bg-gray-50/70 px-4 py-3 text-xs text-gray-600 dark:border-gray-800 dark:bg-white/[0.02] dark:text-gray-300">
            <div>
              <b className="text-gray-800 dark:text-white/90">How to read your week:</b>{" "}
              the green bar shows checked-in hours. The coloured blocks below show morning (
              {formatClock(shift.morning_start_minutes)} –{" "}
              {formatClock(shift.morning_end_minutes)}) and afternoon (
              {formatClock(shift.afternoon_start_minutes)} –{" "}
              {formatClock(shift.afternoon_end_minutes)}).
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] text-gray-500 dark:text-gray-400">
              <span className="inline-flex items-center gap-1.5">
                <i className="inline-block h-2.5 w-3.5 rounded-xs bg-success-500" />
                Checked in
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="inline-block h-2.5 w-3.5 rounded-xs border border-success-500 bg-success-100 dark:bg-success-500/20" />
                Present
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="inline-block h-2.5 w-3.5 rounded-xs border border-[#6b4de0] bg-[#ebe7fd] dark:bg-[#271f4d]" />
                On Duty
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="inline-block h-2.5 w-3.5 rounded-xs border border-[#b86a00] bg-[#fdeed2] dark:bg-[#38290b]" />
                Leave
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="inline-block h-2.5 w-3.5 rounded-xs border border-error-500 bg-error-100 dark:bg-error-500/20" />
                Absent
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="inline-block h-2.5 w-3.5 rounded-xs border border-[#8a6d00] bg-[#fbf3d6] dark:bg-[#2b2712]" />
                Holiday / weekend
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i
                  style={slotStyle(true)}
                  className="inline-block h-2.5 w-3.5 rounded-xs border border-dashed border-gray-400 bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400"
                />
                Waiting for approval
              </span>
            </div>
          </div>

          {/* Timeline scale */}
          {shift && (
            <div className="flex justify-between px-1 text-[10px] text-gray-400 md:hidden">
              <span>{shift.start_display}</span>
              <span>{formatClock(shift.morning_end_minutes)}</span>
              <span>{shift.end_display}</span>
            </div>
          )}
          <div className="hidden grid-cols-[72px_118px_minmax(0,1fr)_118px_124px] gap-3 px-3 text-[11px] text-gray-400 md:grid">
            <span />
            <span />
            <div className="relative h-4">
              {scaleTicks.map((tick, idx) => (
                <span
                  key={`${tick.label}-${idx}`}
                  style={{ left: `${tick.pct}%` }}
                  className={`absolute top-0 whitespace-nowrap ${
                    idx === 0
                      ? ""
                      : idx === scaleTicks.length - 1
                        ? "-translate-x-full"
                        : "-translate-x-1/2"
                  }`}
                >
                  {tick.label}
                </span>
              ))}
            </div>
            <span />
            <span />
          </div>

          {/* 7-day rows */}
          <div className="space-y-2">
            {(summary?.days ?? []).map((day: AttendanceDaySummary) => {
              const sameFullBlock =
                day.morning.status === day.afternoon.status &&
                day.morning.label === day.afternoon.label &&
                day.morning.pending === day.afternoon.pending &&
                (day.morning.status === "weekend" || day.morning.status === "holiday");

              const dayWorked =
                day.is_live && liveElapsedMinutes !== null
                  ? liveElapsedMinutes
                  : day.worked_minutes;

              const barStartPct =
                day.in_minutes !== null
                  ? pctOnScale(day.in_minutes, startM, endM)
                  : 0;
              const barEndMin = day.is_live ? liveNowMinute : day.out_minutes;
              const barEndPct =
                barEndMin !== null
                  ? Math.max(barStartPct + 2, pctOnScale(barEndMin, startM, endM))
                  : barStartPct;

              return (
                <div
                  key={day.attendance_date}
                  className={`grid grid-cols-2 gap-2.5 rounded-2xl border p-3 md:grid-cols-[72px_118px_minmax(0,1fr)_118px_124px] md:items-center md:gap-3 ${
                    day.is_today
                      ? "border-brand-500 ring-1 ring-brand-500/40"
                      : "border-gray-200 dark:border-gray-800"
                  }`}
                >
                  {/* Day column */}
                  <div className="order-1 flex items-center gap-2 md:order-none md:flex-col md:items-start md:gap-0">
                    <div>
                      <div className="text-xs font-semibold text-gray-500 dark:text-gray-400">
                        {day.day_name}
                      </div>
                      <div className="text-lg font-bold text-gray-800 dark:text-white/90">
                        {day.day_number}
                      </div>
                    </div>
                    {day.is_today && (
                      <span className="rounded-md bg-brand-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        Today
                      </span>
                    )}
                  </div>

                  {/* Check-in time */}
                  <div className="order-3 min-w-0 md:order-none">
                    <div className="text-[10px] font-medium uppercase tracking-wide text-gray-400 md:hidden">
                      Check-in
                    </div>
                    <div className="text-sm font-semibold text-gray-800 dark:text-white/90">
                      {day.in_display ?? "—"}
                    </div>
                    {day.in_status_text && (
                      <div
                        className={`text-xs ${
                          day.is_late
                            ? "font-medium text-[#b86a00] dark:text-[#fbbf24]"
                            : "text-gray-500 dark:text-gray-400"
                        }`}
                      >
                        {day.in_status_text}
                      </div>
                    )}
                  </div>

                  {/* Timeline track */}
                  <div className="col-span-2 order-5 min-w-0 md:col-span-1 md:order-none">
                    <div className="relative h-12 overflow-hidden rounded-xl border border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-gray-900">
                      {/* Quarter & split vertical guide lines */}
                      <div
                        className="pointer-events-none absolute inset-y-0 w-px bg-gray-200 dark:bg-gray-800"
                        style={{ left: "25%" }}
                      />
                      <div
                        className="pointer-events-none absolute inset-y-0 w-px bg-gray-200 dark:bg-gray-800"
                        style={{ left: "75%" }}
                      />

                      {sameFullBlock ? (
                        <div
                          title={slotLabelText(day.morning)}
                          style={slotStyle(day.morning.pending)}
                          className={`absolute inset-1 flex items-center justify-center rounded-lg px-2 text-xs font-semibold ${slotClasses(
                            day.morning.status,
                            day.morning.pending,
                          )}`}
                        >
                          <span className="truncate">{slotLabelText(day.morning)}</span>
                        </div>
                      ) : (
                        <>
                          <div
                            title={slotLabelText(day.morning)}
                            style={{
                              left: "2px",
                              width: `calc(${splitPct}% - 3px)`,
                              ...slotStyle(day.morning.pending),
                            }}
                            className={`absolute bottom-1 top-6 flex items-center rounded-md px-1.5 text-[10px] font-semibold sm:px-2 sm:text-[11px] ${slotClasses(
                              day.morning.status,
                              day.morning.pending,
                            )}`}
                          >
                            <span className="truncate">{slotLabelText(day.morning)}</span>
                          </div>
                          <div
                            title={slotLabelText(day.afternoon)}
                            style={{
                              left: `calc(${splitPct}% + 1px)`,
                              right: "2px",
                              ...slotStyle(day.afternoon.pending),
                            }}
                            className={`absolute bottom-1 top-6 flex items-center rounded-md px-1.5 text-[10px] font-semibold sm:px-2 sm:text-[11px] ${slotClasses(
                              day.afternoon.status,
                              day.afternoon.pending,
                            )}`}
                          >
                            <span className="truncate">{slotLabelText(day.afternoon)}</span>
                          </div>
                        </>
                      )}

                      {day.in_minutes !== null && (day.is_live || day.out_minutes !== null) && (
                        <div
                          title={`Checked in ${day.in_display} to ${day.is_live ? "now" : day.out_display}`}
                          style={{
                            left: `${barStartPct}%`,
                            width: `${Math.max(2, barEndPct - barStartPct)}%`,
                          }}
                          className="absolute top-1 flex h-4.5 items-center overflow-hidden rounded-md bg-success-600 px-2 text-[10px] font-bold text-white"
                        >
                          <span className="truncate">
                            {day.in_display} to {day.is_live ? "now" : day.out_display}
                          </span>
                        </div>
                      )}

                      {day.is_live && (
                        <div
                          style={{ left: `${pctOnScale(liveNowMinute, startM, endM)}%` }}
                          className="pointer-events-none absolute inset-y-0 w-0.5 bg-brand-500"
                        />
                      )}
                    </div>
                    <p className="mt-1 truncate text-xs text-gray-500 dark:text-gray-400">
                      {day.caption}
                    </p>
                    {(day.location_name || day.check_in_note || day.check_out_note) && (
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-600 dark:text-gray-300">
                        {day.location_name && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-gray-100 px-1.5 py-0.5 text-[11px] font-medium text-gray-700 dark:bg-white/10 dark:text-gray-200">
                            <MapPin size={11} className="text-brand-500" />
                            {day.location_name}
                          </span>
                        )}
                        {day.check_in_note && (
                          <span>
                            <span className="font-semibold text-gray-700 dark:text-gray-200">
                              Check-in note:
                            </span>{" "}
                            {day.check_in_note}
                          </span>
                        )}
                        {day.check_out_note && (
                          <span>
                            <span className="font-semibold text-gray-700 dark:text-gray-200">
                              Check-out note:
                            </span>{" "}
                            {day.check_out_note}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Check-out time */}
                  <div className="order-4 text-right md:order-none">
                    <div className="text-[10px] font-medium uppercase tracking-wide text-gray-400 md:hidden">
                      Check-out
                    </div>
                    <div className="text-sm font-semibold text-gray-800 dark:text-white/90">
                      {day.out_display ?? "—"}
                    </div>
                    {day.out_status_text && (
                      <div
                        className={`text-xs ${
                          day.is_early || day.out_status_text === "Missed check-out"
                            ? "font-medium text-[#b86a00] dark:text-[#fbbf24]"
                            : "text-gray-500 dark:text-gray-400"
                        }`}
                      >
                        {day.out_status_text}
                      </div>
                    )}
                  </div>

                  {/* Hours worked & badges */}
                  <div className="order-2 flex items-center justify-end gap-2 md:order-none">
                    <div className="text-right">
                      <div className="text-sm font-bold text-gray-800 dark:text-white/90">
                        {formatHM(dayWorked)}
                      </div>
                      <div className="text-[11px] text-gray-500 dark:text-gray-400">
                        Hrs worked
                      </div>
                      {day.reg_pending && (
                        <span className="mt-0.5 inline-block rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-semibold text-brand-600 dark:bg-brand-500/15 dark:text-brand-300">
                          Reg. pending
                        </span>
                      )}
                      {day.is_flagged && !day.reg_pending && (
                        <span className="mt-0.5 inline-block rounded-full bg-error-50 px-2 py-0.5 text-[10px] font-semibold text-error-700 dark:bg-error-500/15 dark:text-error-300">
                          Flagged
                        </span>
                      )}
                    </div>
                    {mode === "employee" && canCreateRequest && day.can_request && (
                      <button
                        type="button"
                        onClick={() =>
                          setRequestModal({
                            date: day.attendance_date,
                            type: "duty",
                          })
                        }
                        title={`Request for ${day.attendance_date}`}
                        aria-label={`Request for ${day.attendance_date}`}
                        className="grid size-7 shrink-0 place-items-center rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"
                      >
                        <Plus size={14} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          </>
          )}

          {/* Weekly / Monthly summary footer (Days / Hours) */}
          <div className="grid grid-cols-2 items-stretch overflow-hidden rounded-2xl border border-gray-200 dark:border-gray-800 sm:flex sm:flex-wrap">
            {daysMode ? (
              <>
                <SummaryStat
                  border="border-[#b86a00]"
                  label="Payable days"
                  value={formatDays(totals.payable_days)}
                />
                <SummaryStat
                  border="border-success-500"
                  label="Present"
                  value={formatDays(totals.present_days)}
                />
                <SummaryStat
                  border="border-[#6b4de0]"
                  label="On Duty"
                  value={formatDays(totals.duty_days)}
                />
                <SummaryStat
                  border="border-[#b86a00]"
                  label="Leave"
                  value={formatDays(totals.leave_days)}
                />
                <SummaryStat
                  border="border-error-500"
                  label="Absent"
                  value={formatDays(totals.absent_days)}
                />
                <SummaryStat
                  border="border-brand-500"
                  label="Holidays"
                  value={formatDays(totals.holiday_days)}
                />
                <SummaryStat
                  border="border-[#8a6d00]"
                  label="Weekend"
                  value={formatDays(totals.weekend_days)}
                />
                <SummaryStat
                  border="border-gray-400"
                  label="Pending"
                  value={formatDays(totals.pending_days)}
                />
              </>
            ) : (
              <>
                <SummaryStat
                  border="border-success-500"
                  label="Worked"
                  value={`${formatHM(totalWorkedWithLive)} h`}
                />
                <SummaryStat
                  border="border-[#6b4de0]"
                  label="On Duty credit"
                  value={`${formatHM(totals.on_duty_credit_minutes)} h`}
                />
                <SummaryStat
                  border="border-brand-500"
                  label="Expected so far"
                  value={`${formatHM(totals.expected_minutes)} h`}
                />
                <SummaryStat
                  border={
                    deviationWithLive < 0 ? "border-error-500" : "border-success-500"
                  }
                  label="Deviation"
                  value={`${deviationWithLive < 0 ? "−" : "+"}${formatHM(
                    Math.abs(deviationWithLive),
                  )} h`}
                />
              </>
            )}

            <div className="col-span-2 flex items-center justify-end border-t border-gray-100 px-3 py-2.5 dark:border-gray-800 sm:ml-auto sm:border-t-0 sm:px-4 sm:py-3">
              <div
                className="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-0.5 dark:border-gray-700 dark:bg-gray-900"
                role="group"
                aria-label="Summary unit"
              >
                <button
                  type="button"
                  aria-pressed={daysMode}
                  onClick={() => setDaysMode(true)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                    daysMode
                      ? "bg-white text-gray-900 shadow-xs dark:bg-gray-800 dark:text-white"
                      : "text-gray-500 hover:text-gray-700 dark:text-gray-400"
                  }`}
                >
                  Days
                </button>
                <button
                  type="button"
                  aria-pressed={!daysMode}
                  onClick={() => setDaysMode(false)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                    !daysMode
                      ? "bg-white text-gray-900 shadow-xs dark:bg-gray-800 dark:text-white"
                      : "text-gray-500 hover:text-gray-700 dark:text-gray-400"
                  }`}
                >
                  Hours
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {showCheckInModal && summary && (
        <CheckInModal
          locations={locations}
          preferredWorkLocation={summary.work_location}
          note={note}
          submitting={checkingIn}
          onClose={() => setShowCheckInModal(false)}
          onSetDefaultLocation={async (locationId) => {
            const updatedSettings = await setEmployeeDefaultLocation(locationId);
            onSettingsUpdated?.(updatedSettings);
            await reloadCurrent();
          }}
          onConfirm={handleConfirmCheckIn}
        />
      )}

      {showCheckOutModal && livePunch && (
        <div role="dialog" aria-modal="true" aria-labelledby="checkout-selfie-title" className="fixed inset-0 z-[100000] flex items-center justify-center bg-gray-900/55 p-4">
          <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl border border-gray-200 bg-white p-5 shadow-2xl dark:border-gray-800 dark:bg-gray-dark">
            <h2 id="checkout-selfie-title" className="mb-4 text-base font-semibold text-gray-800 dark:text-white">Verify check-out selfie</h2>
            <AttendanceSelfieStep action="check out" submitting={checkingOut} onBack={() => setShowCheckOutModal(false)} onConfirm={handleCheckOut} />
          </div>
        </div>
      )}

      {showRecordModal && mode === "admin" && activeSummary && shift && (
        <RecordAttendanceModal
          employeeId={activeSummary.employee_id}
          employeeName={activeSummary.employee_name}
          today={activeSummary.today}
          shiftStart={formatHM(shift.start_minutes)}
          shiftEnd={formatHM(shift.end_minutes)}
          onClose={() => setShowRecordModal(false)}
          onSaved={async () => {
            await reloadCurrent();
            setNotice("Attendance recorded.");
          }}
        />
      )}

      {requestModal && activeSummary && (
        <NewRequestModal
          initialDate={requestModal.date}
          today={activeSummary.today}
          initialType={requestModal.type}
          shift={activeSummary.shift}
          locations={locations}
          onClose={() => setRequestModal(null)}
          onSubmitted={async () => {
            await reloadCurrent();
            setNotice("Request sent for approval.");
          }}
        />
      )}
    </div>
  );
}

function SummaryStat({
  border,
  label,
  value,
}: {
  border: string;
  label: string;
  value: string;
}) {
  return (
    <div className={`my-2 border-l-[3px] ${border} px-3 py-1 sm:my-2.5 sm:ml-3 sm:min-w-[104px]`}>
      <div className="text-xs font-semibold text-gray-800 dark:text-white/90">
        {label}
      </div>
      <div className="text-xs text-gray-500 dark:text-gray-400">{value}</div>
    </div>
  );
}

function AttendanceWeekTable({
  summary,
  liveElapsedMinutes,
}: {
  summary: AttendanceWeeklySummary;
  liveElapsedMinutes: number | null;
}) {
  const columns = [
    "Date", "First in", "Last out", "Total hours", "Payable hours", "Status",
    "Shift", "Regularization",
  ];

  const cellClass = "border-r border-gray-100 px-3 py-3 last:border-r-0 dark:border-gray-800";
  const detailClass = "mt-0.5 text-xs text-gray-500 dark:text-gray-400";

  return (
    <div className="custom-scrollbar overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800">
      <table aria-label="Weekly attendance" className="w-full min-w-[920px] text-left text-sm text-gray-800 dark:text-gray-200">
        <thead className="border-b border-gray-200 bg-gray-50 text-xs text-gray-600 dark:border-gray-800 dark:bg-white/5 dark:text-gray-400">
          <tr>
            {columns.map((label) => (
              <th key={label} scope="col" className={`${cellClass} whitespace-nowrap font-semibold`}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
          {summary.days.map((day) => {
            const sameSlot =
              day.morning.status === day.afternoon.status &&
              day.morning.label === day.afternoon.label &&
              day.morning.pending === day.afternoon.pending;
            const slots = sameSlot ? [day.morning] : [day.morning, day.afternoon];
            const worked = day.is_live ? liveElapsedMinutes ?? day.worked_minutes : day.worked_minutes;
            return (
              <tr key={day.attendance_date} className={day.is_today ? "bg-brand-50/50 dark:bg-brand-500/5" : undefined}>
                <th scope="row" className={`${cellClass} whitespace-nowrap font-medium`}>
                  <time dateTime={day.attendance_date}>
                    {day.day_name}, {formatRangeDate(day.attendance_date)}
                  </time>
                  {day.is_today && <div className="text-xs text-brand-500">Today</div>}
                </th>
                <td className={`${cellClass} min-w-24 whitespace-nowrap tabular-nums`}>
                  {day.in_display ?? "—"}
                  {day.in_status_text && <div className={detailClass}>{day.in_status_text}</div>}
                </td>
                <td className={`${cellClass} min-w-24 whitespace-nowrap tabular-nums`}>
                  {day.out_display ?? "—"}
                  {day.out_status_text && <div className={detailClass}>{day.out_status_text}</div>}
                </td>
                <td className={`${cellClass} tabular-nums`}>{worked > 0 || day.in_display ? formatHM(worked) : "—"}</td>
                <td className={`${cellClass} tabular-nums`}>{day.payable_minutes ? formatHM(day.payable_minutes) : "—"}</td>
                <td className={`${cellClass} min-w-48`}>
                  <div className="flex flex-wrap gap-1">
                    {slots.map((slot, index) => slot.status !== "none" && (
                      <span
                        key={index}
                        title={slot.label || undefined}
                        style={slotStyle(slot.pending)}
                        className={`rounded-md px-2 py-0.5 text-xs font-medium ${slotClasses(slot.status, slot.pending)}`}
                      >
                        {!sameSlot && "0.5 day "}{slotLabelText(slot)}
                      </span>
                    ))}
                  </div>
                  {slots.every((slot) => slot.status === "none") && (
                    <span className="text-xs text-gray-500 dark:text-gray-400">{day.caption || "—"}</span>
                  )}
                </td>
                <td className={cellClass}>{day.shift_name || summary.shift.office_name}</td>
                <td className={cellClass}>
                  {day.reg_pending ? (
                    <span className="text-xs font-medium text-brand-500">Pending approval</span>
                  ) : day.is_flagged ? (
                    <span title={day.flag_reason ?? undefined} className="text-xs font-medium text-error-700 dark:text-error-300">Flagged</span>
                  ) : "—"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
