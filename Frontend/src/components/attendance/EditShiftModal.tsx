import { useMemo, useState, type FormEvent } from "react";
import { RotateCcw, X } from "lucide-react";
import type {
  OfficeShiftPolicy,
  OfficeShiftPolicyUpdatePayload,
} from "@/api/attendance";

type Props = {
  policy: OfficeShiftPolicy;
  saving: boolean;
  onClose: () => void;
  onSave: (payload: OfficeShiftPolicyUpdatePayload) => Promise<void>;
};

const inputClass =
  "h-10 w-full min-w-0 rounded-lg border border-gray-200 bg-transparent px-3 text-sm text-gray-800 outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-500/15 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90";

function parseTimeToMinutes(value: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function formatClock(minutes: number): string {
  const m = ((minutes % 1440) + 1440) % 1440;
  const h24 = Math.floor(m / 60);
  const mm = m % 60;
  const suffix = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 || 12;
  return `${h12}:${String(mm).padStart(2, "0")} ${suffix}`;
}

function formatHHMM(minutes: number): string {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

function formatDuration(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

export default function EditShiftModal({ policy, saving, onClose, onSave }: Props) {
  const [startTime, setStartTime] = useState(policy.start_time);
  const [endTime, setEndTime] = useState(policy.end_time);
  const [morningStart, setMorningStart] = useState(policy.morning_start_time);
  const [morningEnd, setMorningEnd] = useState(policy.morning_end_time);
  const [afternoonStart, setAfternoonStart] = useState(policy.afternoon_start_time);
  const [afternoonEnd, setAfternoonEnd] = useState(policy.afternoon_end_time);
  const [lateGrace, setLateGrace] = useState(String(policy.late_grace_minutes));
  const [autoAbsentTime, setAutoAbsentTime] = useState(policy.auto_absent_time);
  const [apiError, setApiError] = useState("");

  const preview = useMemo(() => {
    const startM = parseTimeToMinutes(startTime);
    const endM = parseTimeToMinutes(endTime);
    const msM = parseTimeToMinutes(morningStart);
    const meM = parseTimeToMinutes(morningEnd);
    const asM = parseTimeToMinutes(afternoonStart);
    const aeM = parseTimeToMinutes(afternoonEnd);
    const cutoffM = parseTimeToMinutes(autoAbsentTime);
    const graceM = Number(lateGrace);

    if (
      startM === null ||
      endM === null ||
      msM === null ||
      meM === null ||
      asM === null ||
      aeM === null ||
      cutoffM === null
    ) {
      return { valid: false as const, error: "Enter valid times for all fields." };
    }

    if (startM === endM) {
      return { valid: false as const, error: "Start and end times cannot be the same." };
    }

    const totalMinutes = endM > startM ? endM - startM : 1440 - startM + endM;
    if (totalMinutes < 60 || totalMinutes > 1380) {
      return {
        valid: false as const,
        error: "Working hours must span between 1h 00m and 23h 00m.",
      };
    }

    const offset = (m: number) => (m - startM + 1440) % 1440;
    const msOff = offset(msM);
    const meOff = offset(meM);
    const asOff = offset(asM);
    const aeOff = aeM === endM ? totalMinutes : offset(aeM);

    const morningMinutes = meOff - msOff;
    const afternoonMinutes = aeOff - asOff;
    const fullDayMinutes = Math.max(0, morningMinutes) + Math.max(0, afternoonMinutes);
    const halfDayMinutes = Math.floor(fullDayMinutes / 2);
    const breakMinutes = Math.max(0, totalMinutes - fullDayMinutes);
    const safeGrace = Number.isFinite(graceM) ? Math.round(graceM) : -1;
    const cutoffDelta = (cutoffM - endM + 1440) % 1440;

    let error = "";
    if (meOff <= msOff || meOff > totalMinutes) {
      error = "Morning slot must fall within Working hours.";
    } else if (morningMinutes < 30) {
      error = "Morning slot must be at least 30 minutes.";
    } else if (asOff < meOff) {
      error = "Afternoon slot cannot start before Morning slot ends.";
    } else if (aeOff <= asOff || aeOff > totalMinutes) {
      error = "Afternoon slot must fall within Working hours.";
    } else if (afternoonMinutes < 30) {
      error = "Afternoon slot must be at least 30 minutes.";
    } else if (safeGrace < 0 || safeGrace > 240 || safeGrace >= totalMinutes) {
      error = "Late grace must be between 0 and 240 minutes (and shorter than shift).";
    } else if (cutoffDelta > 360) {
      error = "Auto-absent cut-off must be at or within 6 hours after shift end.";
    }

    const lateAfterM = (startM + Math.max(0, safeGrace)) % 1440;
    const cutoffDeltaLabel =
      cutoffDelta === 0
        ? "At shift end"
        : cutoffDelta < 60
          ? `${cutoffDelta} mins after shift end`
          : `${formatDuration(cutoffDelta)} after shift end`;

    return {
      valid: !error,
      error,
      totalDisplay: formatDuration(totalMinutes),
      morningDisplay: morningMinutes > 0 ? formatDuration(morningMinutes) : "—",
      afternoonDisplay: afternoonMinutes > 0 ? formatDuration(afternoonMinutes) : "—",
      halfDisplay: fullDayMinutes > 0 ? formatDuration(halfDayMinutes) : "—",
      fullDisplay: fullDayMinutes > 0 ? formatDuration(fullDayMinutes) : "—",
      breakDisplay: formatDuration(breakMinutes),
      lateAfterDisplay: formatClock(lateAfterM),
      cutoffDeltaLabel,
    };
  }, [
    startTime,
    endTime,
    morningStart,
    morningEnd,
    afternoonStart,
    afternoonEnd,
    lateGrace,
    autoAbsentTime,
  ]);

  const handleWorkingHoursChange = (nextStart: string, nextEnd: string) => {
    const oldEndM = parseTimeToMinutes(endTime);
    const oldCutoffM = parseTimeToMinutes(autoAbsentTime);
    const newStartM = parseTimeToMinutes(nextStart);
    const newEndM = parseTimeToMinutes(nextEnd);

    setStartTime(nextStart);
    setEndTime(nextEnd);

    if (oldEndM !== null && oldCutoffM !== null && newEndM !== null) {
      const delta = Math.min(360, (oldCutoffM - oldEndM + 1440) % 1440);
      setAutoAbsentTime(formatHHMM(newEndM + delta));
    }

    if (newStartM !== null && newEndM !== null && newStartM !== newEndM) {
      const totalM = newEndM > newStartM ? newEndM - newStartM : 1440 - newStartM + newEndM;
      const midM = (newStartM + Math.floor(totalM / 2)) % 1440;
      setMorningStart(nextStart);
      setMorningEnd(formatHHMM(midM));
      setAfternoonStart(formatHHMM(midM));
      setAfternoonEnd(nextEnd);
    }
  };

  const handleAutoSplit = () => {
    const s = parseTimeToMinutes(startTime);
    const e = parseTimeToMinutes(endTime);
    if (s === null || e === null || s === e) return;
    const totalM = e > s ? e - s : 1440 - s + e;
    const midM = (s + Math.floor(totalM / 2)) % 1440;
    setMorningStart(startTime);
    setMorningEnd(formatHHMM(midM));
    setAfternoonStart(formatHHMM(midM));
    setAfternoonEnd(endTime);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!preview.valid) return;
    setApiError("");
    try {
      await onSave({
        start_time: startTime,
        end_time: endTime,
        morning_start_time: morningStart,
        morning_end_time: morningEnd,
        afternoon_start_time: afternoonStart,
        afternoon_end_time: afternoonEnd,
        late_grace_minutes: Math.round(Number(lateGrace)),
        auto_absent_time: autoAbsentTime,
      });
    } catch (reason) {
      setApiError(
        reason instanceof Error ? reason.message : "Unable to save shift policy.",
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100000] flex items-center justify-center bg-gray-900/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-shift-modal-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-gray-200 bg-white p-5 shadow-2xl dark:border-gray-800 dark:bg-gray-dark sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2
              id="edit-shift-modal-title"
              className="text-lg font-semibold text-gray-800 dark:text-white/90"
            >
              Edit General shift
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Office: <b>{policy.office_name}</b>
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

        <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
          {(apiError || (!preview.valid && preview.error)) && (
            <p
              role="alert"
              className="rounded-lg border border-error-200 bg-error-50 px-3.5 py-2.5 text-sm text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300"
            >
              {apiError || preview.error}
            </p>
          )}

          {/* Working hours (editable) */}
          <div className="rounded-xl border border-gray-200 p-3.5 dark:border-gray-800">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-gray-800 dark:text-white/90">
                Working hours
              </span>
              <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-600 dark:bg-brand-500/15 dark:text-brand-300">
                Total: {preview.totalDisplay}
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="modal-shift-start"
                  className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400"
                >
                  Start time
                </label>
                <input
                  id="modal-shift-start"
                  type="time"
                  value={startTime}
                  onChange={(event) =>
                    handleWorkingHoursChange(event.target.value, endTime)
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label
                  htmlFor="modal-shift-end"
                  className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400"
                >
                  End time
                </label>
                <input
                  id="modal-shift-end"
                  type="time"
                  value={endTime}
                  onChange={(event) =>
                    handleWorkingHoursChange(startTime, event.target.value)
                  }
                  className={inputClass}
                />
              </div>
            </div>
          </div>

          {/* Morning & Afternoon slots (editable) */}
          <div className="space-y-3 rounded-xl border border-gray-200 p-3.5 dark:border-gray-800">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-gray-800 dark:text-white/90">
                Day slots
              </span>
              <button
                type="button"
                onClick={handleAutoSplit}
                className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline dark:text-brand-300"
              >
                <RotateCcw size={12} />
                Auto-split evenly
              </button>
            </div>

            <div className="rounded-lg bg-gray-50/70 p-3 dark:bg-white/[0.02]">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-gray-700 dark:text-gray-200">
                  Morning slot
                </span>
                <span className="text-xs font-semibold text-brand-600 dark:text-brand-300">
                  Total: {preview.morningDisplay}
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="modal-morning-start"
                    className="mb-1 block text-xs text-gray-500 dark:text-gray-400"
                  >
                    From
                  </label>
                  <input
                    id="modal-morning-start"
                    type="time"
                    value={morningStart}
                    onChange={(event) => setMorningStart(event.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label
                    htmlFor="modal-morning-end"
                    className="mb-1 block text-xs text-gray-500 dark:text-gray-400"
                  >
                    To
                  </label>
                  <input
                    id="modal-morning-end"
                    type="time"
                    value={morningEnd}
                    onChange={(event) => setMorningEnd(event.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>
            </div>

            <div className="rounded-lg bg-gray-50/70 p-3 dark:bg-white/[0.02]">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-gray-700 dark:text-gray-200">
                  Afternoon slot
                </span>
                <span className="text-xs font-semibold text-brand-600 dark:text-brand-300">
                  Total: {preview.afternoonDisplay}
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="modal-afternoon-start"
                    className="mb-1 block text-xs text-gray-500 dark:text-gray-400"
                  >
                    From
                  </label>
                  <input
                    id="modal-afternoon-start"
                    type="time"
                    value={afternoonStart}
                    onChange={(event) => setAfternoonStart(event.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label
                    htmlFor="modal-afternoon-end"
                    className="mb-1 block text-xs text-gray-500 dark:text-gray-400"
                  >
                    To
                  </label>
                  <input
                    id="modal-afternoon-end"
                    type="time"
                    value={afternoonEnd}
                    onChange={(event) => setAfternoonEnd(event.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Auto-calculated Half day & Full day */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-3 dark:border-gray-800 dark:bg-white/[0.02]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-gray-600 dark:text-gray-400">
                  Half day from
                </span>
                <span className="rounded bg-gray-200/70 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-gray-600 dark:bg-white/10 dark:text-gray-300">
                  Auto
                </span>
              </div>
              <p className="mt-1 text-base font-semibold text-gray-800 dark:text-white/90">
                {preview.halfDisplay}
              </p>
              <p className="text-[11px] text-gray-500 dark:text-gray-400">
                50% of slot hours
              </p>
            </div>

            <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-3 dark:border-gray-800 dark:bg-white/[0.02]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-gray-600 dark:text-gray-400">
                  Full day from
                </span>
                <span className="rounded bg-gray-200/70 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-gray-600 dark:bg-white/10 dark:text-gray-300">
                  Auto
                </span>
              </div>
              <p className="mt-1 text-base font-semibold text-gray-800 dark:text-white/90">
                {preview.fullDisplay}
              </p>
              <p className="text-[11px] text-gray-500 dark:text-gray-400">
                Morning + Afternoon ({preview.breakDisplay} gap/break)
              </p>
            </div>
          </div>

          {/* Late check-in grace & Auto-absent cut-off (editable) */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="modal-late-grace"
                className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400"
              >
                Late check-in grace (minutes)
              </label>
              <input
                id="modal-late-grace"
                type="number"
                min={0}
                max={240}
                step={1}
                value={lateGrace}
                onChange={(event) => setLateGrace(event.target.value)}
                className={inputClass}
              />
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                Late after: <b>{preview.lateAfterDisplay}</b>
              </p>
            </div>

            <div>
              <label
                htmlFor="modal-auto-absent"
                className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400"
              >
                Auto-absent cut-off
              </label>
              <input
                id="modal-auto-absent"
                type="time"
                value={autoAbsentTime}
                onChange={(event) => setAutoAbsentTime(event.target.value)}
                className={inputClass}
              />
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                {preview.cutoffDeltaLabel}
              </p>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-lg border border-gray-200 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !preview.valid}
              className="h-10 rounded-lg bg-brand-500 px-5 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-50"
            >
              {saving ? "Saving…" : "Save shift policy"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
