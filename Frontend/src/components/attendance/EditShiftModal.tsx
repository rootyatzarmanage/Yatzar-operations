import { useMemo, useState, type FormEvent } from "react";
import { RotateCcw, X } from "lucide-react";
import type {
  OfficeShiftPolicy,
  OfficeShiftPolicyUpdatePayload,
  PunchWindows,
} from "@/api/attendance";
import TimeSelect from "@/components/attendance/TimeSelect";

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

const punchFields: { name: keyof PunchWindows; label: string; defaultMinutes: number }[] = [
  { name: "morning_checkin_from", label: "Morning check-in opens", defaultMinutes: 480 },
  { name: "morning_checkin_until", label: "Morning check-in closes", defaultMinutes: 600 },
  { name: "afternoon_checkin_from", label: "Afternoon check-in opens", defaultMinutes: 780 },
  { name: "afternoon_checkin_until", label: "Afternoon check-in closes", defaultMinutes: 840 },
  { name: "morning_checkout_until", label: "Morning half-day check-out closes", defaultMinutes: 840 },
  { name: "afternoon_checkout_until", label: "Afternoon half-day check-out closes", defaultMinutes: 1439 },
  { name: "full_checkout_until", label: "Full-day manual check-out closes", defaultMinutes: 1439 },
  { name: "auto_checkout", label: "Automatic check-out", defaultMinutes: 1439 },
];

export default function EditShiftModal({ policy, saving, onClose, onSave }: Props) {
  const [startTime, setStartTime] = useState(policy.start_time);
  const [endTime, setEndTime] = useState(policy.end_time);
  const [morningStart, setMorningStart] = useState(policy.morning_start_time);
  const [morningEnd, setMorningEnd] = useState(policy.morning_end_time);
  const [afternoonStart, setAfternoonStart] = useState(policy.afternoon_start_time);
  const [afternoonEnd, setAfternoonEnd] = useState(policy.afternoon_end_time);
  const [apiError, setApiError] = useState("");
  const [usePunchWindows, setUsePunchWindows] = useState(Boolean(policy.punch_windows));
  const [punchTimes, setPunchTimes] = useState(() => Object.fromEntries(
    punchFields.map(({ name, defaultMinutes }) => [name, formatHHMM(policy.punch_windows?.[name] ?? defaultMinutes)]),
  ) as Record<keyof PunchWindows, string>);

  const preview = useMemo(() => {
    const startM = parseTimeToMinutes(startTime);
    const endM = parseTimeToMinutes(endTime);
    const msM = parseTimeToMinutes(morningStart);
    const meM = parseTimeToMinutes(morningEnd);
    const asM = parseTimeToMinutes(afternoonStart);
    const aeM = parseTimeToMinutes(afternoonEnd);

    if (
      startM === null ||
      endM === null ||
      msM === null ||
      meM === null ||
      asM === null ||
      aeM === null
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
    }

    return {
      valid: !error,
      error,
      totalDisplay: formatDuration(totalMinutes),
      morningDisplay: morningMinutes > 0 ? formatDuration(morningMinutes) : "—",
      afternoonDisplay: afternoonMinutes > 0 ? formatDuration(afternoonMinutes) : "—",
      halfDisplay: fullDayMinutes > 0 ? formatDuration(halfDayMinutes) : "—",
      fullDisplay: fullDayMinutes > 0 ? formatDuration(fullDayMinutes) : "—",
      breakDisplay: formatDuration(breakMinutes),
    };
  }, [
    startTime,
    endTime,
    morningStart,
    morningEnd,
    afternoonStart,
    afternoonEnd,
  ]);

  const handleWorkingHoursChange = (nextStart: string, nextEnd: string) => {
    const newStartM = parseTimeToMinutes(nextStart);
    const newEndM = parseTimeToMinutes(nextEnd);

    setStartTime(nextStart);
    setEndTime(nextEnd);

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
        punch_windows: usePunchWindows ? Object.fromEntries(
          punchFields.map(({ name }) => [name, parseTimeToMinutes(punchTimes[name])]),
        ) as PunchWindows : null,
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
                <TimeSelect
                  id="modal-shift-start"
                  value={startTime}
                  onChange={(val) => handleWorkingHoursChange(val, endTime)}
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
                <TimeSelect
                  id="modal-shift-end"
                  value={endTime}
                  onChange={(val) => handleWorkingHoursChange(startTime, val)}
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
                  <TimeSelect
                    id="modal-morning-start"
                    value={morningStart}
                    onChange={setMorningStart}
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
                  <TimeSelect
                    id="modal-morning-end"
                    value={morningEnd}
                    onChange={setMorningEnd}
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
                  <TimeSelect
                    id="modal-afternoon-start"
                    value={afternoonStart}
                    onChange={setAfternoonStart}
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
                  <TimeSelect
                    id="modal-afternoon-end"
                    value={afternoonEnd}
                    onChange={setAfternoonEnd}
                    className={inputClass}
                  />
                </div>
              </div>
            </div>
          </div>

          <fieldset className="space-y-3 rounded-xl border border-gray-200 p-3.5 dark:border-gray-800">
            <label className="flex items-center gap-2 text-sm font-semibold text-gray-800 dark:text-white/90">
              <input
                type="checkbox"
                checked={usePunchWindows}
                onChange={(event) => setUsePunchWindows(event.target.checked)}
                className="accent-brand-500"
              />
              Enforce check-in and check-out windows
            </label>
            {usePunchWindows && (
              <div className="grid gap-3 sm:grid-cols-2">
                {punchFields.map(({ name, label }) => (
                  <div key={name}>
                    <label htmlFor={`shift-${name}`} className="mb-1 block text-xs text-gray-600 dark:text-gray-300">{label}</label>
                    <TimeSelect
                      id={`shift-${name}`}
                      value={punchTimes[name]}
                      onChange={(value) => setPunchTimes((times) => ({ ...times, [name]: value }))}
                      className={inputClass}
                    />
                  </div>
                ))}
              </div>
            )}
          </fieldset>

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
