import { useState, type FormEvent } from "react";
import { Clock, RotateCcw, Trash2, X } from "lucide-react";
import type { AttendanceShiftScale } from "@/api/attendance";

type Props = {
  today: string;
  shift: AttendanceShiftScale;
  currentTestNowTime: string;
  onApplyClock: (time: string) => Promise<void>;
  onApplyTestPunch: (payload: {
    attendance_date: string;
    check_in_time?: string | null;
    check_out_time?: string | null;
    reset?: boolean;
  }) => Promise<void>;
  onClose: () => void;
};

const inputClass =
  "h-10 w-full min-w-0 rounded-lg border border-gray-200 bg-transparent px-3 text-sm text-gray-800 outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-500/15 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90";

function formatHHMM(minutes: number): string {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

export default function TestPunchModal({
  today,
  shift,
  currentTestNowTime,
  onApplyClock,
  onApplyTestPunch,
  onClose,
}: Props) {
  const [targetDate, setTargetDate] = useState(today);
  const [checkInTime, setCheckInTime] = useState(formatHHMM(shift.start_minutes));
  const [checkOutTime, setCheckOutTime] = useState("");
  const [testNow, setTestNow] = useState(currentTestNowTime);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const handleApplyPunch = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    if (!checkInTime) {
      setError("Enter a check-in time.");
      return;
    }
    if (checkOutTime && checkOutTime <= checkInTime) {
      setError("Check-out time must be after check-in time.");
      return;
    }
    setBusy(true);
    try {
      await onApplyTestPunch({
        attendance_date: targetDate,
        check_in_time: checkInTime,
        check_out_time: checkOutTime || null,
        reset: false,
      });
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to apply test punch.");
    } finally {
      setBusy(false);
    }
  };

  const handleResetDate = async () => {
    setError("");
    setBusy(true);
    try {
      await onApplyTestPunch({
        attendance_date: targetDate,
        reset: true,
      });
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to reset punch.");
    } finally {
      setBusy(false);
    }
  };

  const handleApplySimulatedClock = async (clockValue: string) => {
    setError("");
    setBusy(true);
    try {
      await onApplyClock(clockValue);
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to set test clock.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100000] flex items-center justify-center bg-gray-900/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="test-punch-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-gray-200 bg-white p-5 shadow-2xl dark:border-gray-800 dark:bg-gray-dark sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2
              id="test-punch-title"
              className="flex items-center gap-2 text-lg font-semibold text-gray-800 dark:text-white/90"
            >
              <Clock size={18} className="text-brand-500" />
              Testing: Punch &amp; Cut-off Time
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Override check-in/out times, simulate cut-off clock, or reset a day&apos;s record without editing the DB.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 dark:hover:bg-white/10"
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-5">
          {error && (
            <p
              role="alert"
              className="rounded-lg border border-error-200 bg-error-50 px-3.5 py-2.5 text-sm text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300"
            >
              {error}
            </p>
          )}

          {/* Simulated clock for cut-off testing */}
          <div className="space-y-3 rounded-xl border border-gray-200 p-4 dark:border-gray-800">
            <div>
              <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">
                Simulated current clock (cut-off preview)
              </h3>
              <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                Auto-absent cut-off for {shift.office_name} is{" "}
                <b>{formatHHMM(shift.auto_absent_minutes)}</b>. Test before vs after cut-off.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void handleApplySimulatedClock(
                    formatHHMM(Math.max(0, shift.auto_absent_minutes - 120)),
                  )
                }
                className="h-8 rounded-lg border border-gray-200 px-3 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
              >
                Before cut-off ({formatHHMM(Math.max(0, shift.auto_absent_minutes - 120))})
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void handleApplySimulatedClock(
                    formatHHMM(Math.min(1435, shift.auto_absent_minutes + 15)),
                  )
                }
                className="h-8 rounded-lg border border-gray-200 px-3 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
              >
                After cut-off ({formatHHMM(Math.min(1435, shift.auto_absent_minutes + 15))})
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleApplySimulatedClock("")}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-gray-200 px-3 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
              >
                <RotateCcw size={12} />
                Use real clock
              </button>
            </div>
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label
                  htmlFor="test-clock-input"
                  className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400"
                >
                  Custom simulated time
                </label>
                <input
                  id="test-clock-input"
                  type="time"
                  value={testNow}
                  onChange={(event) => setTestNow(event.target.value)}
                  className={inputClass}
                />
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleApplySimulatedClock(testNow)}
                className="h-10 rounded-lg border border-gray-200 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
              >
                Apply clock
              </button>
            </div>
          </div>

          {/* Punch override form */}
          <form
            onSubmit={(event) => void handleApplyPunch(event)}
            className="space-y-3 rounded-xl border border-gray-200 p-4 dark:border-gray-800"
          >
            <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">
              Set or reset punch times
            </h3>

            <div>
              <label
                htmlFor="test-punch-date"
                className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400"
              >
                Date
              </label>
              <input
                id="test-punch-date"
                type="date"
                value={targetDate}
                onChange={(event) => setTargetDate(event.target.value)}
                className={inputClass}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="test-punch-in"
                  className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400"
                >
                  Check-in time
                </label>
                <input
                  id="test-punch-in"
                  type="time"
                  value={checkInTime}
                  onChange={(event) => setCheckInTime(event.target.value)}
                  className={inputClass}
                />
                <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">
                  Grace ends at {formatHHMM(shift.start_minutes + shift.late_grace_minutes)}
                </p>
              </div>
              <div>
                <label
                  htmlFor="test-punch-out"
                  className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400"
                >
                  Check-out time (blank = live)
                </label>
                <input
                  id="test-punch-out"
                  type="time"
                  value={checkOutTime}
                  onChange={(event) => setCheckOutTime(event.target.value)}
                  className={inputClass}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleResetDate()}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-error-200 px-3.5 text-sm font-medium text-error-700 hover:bg-error-50 disabled:opacity-50 dark:border-error-500/30 dark:text-error-300 dark:hover:bg-error-500/10"
              >
                <Trash2 size={14} />
                Reset date punch
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-10 rounded-lg bg-brand-500 px-5 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-50"
              >
                {busy ? "Applying…" : "Apply test punch"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
