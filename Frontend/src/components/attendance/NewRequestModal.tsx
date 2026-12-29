import { useEffect, useState, type FormEvent } from "react";
import { X } from "lucide-react";
import {
  createEmployeeAttendanceRequest,
  getEmployeeLeavePolicy,
  type AttendanceShiftScale,
  type AttendanceLeaveType,
  type EmployeeAttendanceLocation,
  type EmployeeLeavePolicy,
} from "@/api/attendance";
import { casualDaysRemaining, formatLeaveDays, leaveLabels, paidLeaveAllowances } from "@/components/attendance/leaveTypes";
import TimeSelect from "@/components/attendance/TimeSelect";

type RequestType = "duty" | "leave" | "reg";
type SlotType = "full" | "morning" | "afternoon";
type LeaveKey = Exclude<AttendanceLeaveType, "duty">;

type Props = {
  initialDate: string;
  today: string;
  initialType: RequestType;
  shift: AttendanceShiftScale;
  locations: EmployeeAttendanceLocation[];
  onClose: () => void;
  onSubmitted: () => Promise<void>;
};

const inputClass =
  "h-10 w-full min-w-0 rounded-lg border border-gray-200 bg-transparent px-3 text-sm text-gray-800 outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-500/15 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90";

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

export default function NewRequestModal({
  initialDate,
  today,
  initialType,
  shift,
  locations,
  onClose,
  onSubmitted,
}: Props) {
  const [requestType, setRequestType] = useState<RequestType>(initialType);
  const [requestDate, setRequestDate] = useState(initialDate);
  const [slot, setSlot] = useState<SlotType>("full");

  const dutySites = locations.filter((l) => l.location_type !== "office");
  const [selectedSiteId, setSelectedSiteId] = useState<string>(
    dutySites[0]?.id ?? "other",
  );
  const [customSiteName, setCustomSiteName] = useState("");

  const [preferredLeaveKey, setLeaveKey] = useState<LeaveKey>("casual");
  const [checkInTime, setCheckInTime] = useState(formatHHMM(shift.start_minutes));
  const [checkOutTime, setCheckOutTime] = useState(formatHHMM(shift.end_minutes));
  const [reason, setReason] = useState("");
  const period = requestDate.slice(0, 7);
  const [policyResult, setPolicyResult] = useState<{ period: string; policy: EmployeeLeavePolicy } | null>(null);
  const policy = policyResult?.period === period ? policyResult.policy : null;
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const [year, month] = period.split("-").map(Number);
    if (!year || !month) return;
    let active = true;
    getEmployeeLeavePolicy(year, month)
      .then((data) => {
        if (active) setPolicyResult({ period, policy: data });
      })
      .catch(() => {
        if (active) setPolicyResult(null);
      });
    return () => {
      active = false;
    };
  }, [period]);

  const paidDaysLeft = (key: LeaveKey): number | null => {
    const allowance = paidLeaveAllowances.find((entry) => entry.key === key);
    if (!policy || !allowance) return null;
    if (key === "sick") return policy.medical_available_days;
    if (key === "casual") return casualDaysRemaining(policy);
    return Math.max(0, Math.min(
      policy.yearly[allowance.annualKey] - policy.yearly_used[key] - policy.yearly_pending[key],
      policy.monthly[allowance.monthlyKey] - policy.monthly_used[key] - policy.monthly_pending[key],
    ));
  };
  const casualRemaining = policy ? casualDaysRemaining(policy) : null;
  const eligible: AttendanceLeaveType[] = policy?.eligible_leave_types ?? ["casual"];
  const leaveOptions = (Object.keys(leaveLabels) as AttendanceLeaveType[]).filter(
    (key): key is LeaveKey => key !== "duty"
      && eligible.includes(key)
      && (key !== "casual" || requestDate > today)
      && (key !== "lwp" || casualRemaining === 0),
  );
  const leaveKey = leaveOptions.includes(preferredLeaveKey) ? preferredLeaveKey : "";
  const requestedDays = slot === "full" ? 1 : 0.5;
  const estimatedUnpaid = leaveKey === "lwp" ? requestedDays
    : leaveKey === "casual" && casualRemaining !== null ? Math.max(0, requestedDays - casualRemaining) : 0;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    if (!requestDate) {
      setError("Pick a date first.");
      return;
    }

    if (requestType === "leave" && !leaveKey) {
      setError("Select a leave type.");
      return;
    }

    if (requestType === "duty" && selectedSiteId === "other" && !customSiteName.trim()) {
      setError("Enter a site or client visit name.");
      return;
    }

    setSubmitting(true);
    try {
      await createEmployeeAttendanceRequest({
        request_type: requestType,
        request_date: requestDate,
        slot: requestType === "reg" ? "full" : slot,
        leave_key: requestType === "leave" && leaveKey ? leaveKey : null,
        location_id:
          requestType === "duty" && selectedSiteId !== "other" ? selectedSiteId : null,
        site_name:
          requestType === "duty" && selectedSiteId === "other"
            ? customSiteName.trim()
            : null,
        check_in_time: requestType === "reg" ? checkInTime : null,
        check_out_time: requestType === "reg" ? checkOutTime : null,
        reason: reason.trim() || null,
      });
      await onSubmitted();
      onClose();
    } catch (reasonErr) {
      setError(
        reasonErr instanceof Error ? reasonErr.message : "Unable to submit request.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100000] flex items-center justify-center bg-gray-900/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-attendance-request-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-gray-200 bg-white p-5 shadow-2xl dark:border-gray-800 dark:bg-gray-dark sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2
            id="new-attendance-request-title"
            className="text-lg font-semibold text-gray-800 dark:text-white/90"
          >
            New request
          </h2>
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
          {error && (
            <p
              role="alert"
              className="rounded-lg border border-error-200 bg-error-50 px-3.5 py-2.5 text-sm text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300"
            >
              {error}
            </p>
          )}

          <div
            className="inline-flex w-full rounded-lg border border-gray-200 bg-gray-50 p-0.5 dark:border-gray-700 dark:bg-gray-900"
            role="group"
            aria-label="Request type"
          >
            {(
              [
                ["duty", "On Duty"],
                ["leave", "Leave"],
                ["reg", "Regularization"],
              ] as const
            ).map(([t, label]) => (
              <button
                key={t}
                type="button"
                aria-pressed={requestType === t}
                onClick={() => {
                  setRequestType(t);
                  setError("");
                }}
                className={`flex-1 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  requestType === t
                    ? "bg-white text-gray-900 shadow-xs dark:bg-gray-800 dark:text-white"
                    : "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="req-date"
                className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400"
              >
                Date
              </label>
              <input
                id="req-date"
                type="date"
                value={requestDate}
                onChange={(event) => setRequestDate(event.target.value)}
                className={inputClass}
              />
            </div>

            {requestType !== "reg" && (
              <div>
                <span className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">
                  Slot
                </span>
                <div
                  className="inline-flex h-10 w-full rounded-lg border border-gray-200 bg-gray-50 p-0.5 dark:border-gray-700 dark:bg-gray-900"
                  role="group"
                  aria-label="Slot"
                >
                  {(
                    [
                      ["full", "Full day"],
                      ["morning", "Morning (½ day)"],
                      ["afternoon", "Afternoon (½ day)"],
                    ] as const
                  ).map(([s, label]) => (
                    <button
                      key={s}
                      type="button"
                      aria-pressed={slot === s}
                      onClick={() => setSlot(s)}
                      className={`flex-1 rounded-md px-2 text-xs font-semibold transition ${
                        slot === s
                          ? "bg-white text-gray-900 shadow-xs dark:bg-gray-800 dark:text-white"
                          : "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {requestType === "duty" && (
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="req-site"
                  className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400"
                >
                  Site
                </label>
                <select
                  id="req-site"
                  value={selectedSiteId}
                  onChange={(event) => setSelectedSiteId(event.target.value)}
                  className={inputClass}
                >
                  {dutySites.map((site) => (
                    <option key={site.id} value={site.id}>
                      {site.name}
                    </option>
                  ))}
                  <option value="other">Other site / client visit</option>
                </select>
              </div>
              {selectedSiteId === "other" && (
                <div>
                  <label
                    htmlFor="req-custom-site"
                    className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400"
                  >
                    Site / visit location
                  </label>
                  <input
                    id="req-custom-site"
                    type="text"
                    value={customSiteName}
                    onChange={(event) => setCustomSiteName(event.target.value)}
                    placeholder="e.g. Client office visit"
                    className={inputClass}
                  />
                </div>
              )}
            </div>
          )}

          {requestType === "leave" && (
            <div>
              <label
                htmlFor="req-leave-type"
                className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400"
              >
                Leave type
              </label>
              <select
                id="req-leave-type"
                value={leaveKey}
                disabled={leaveOptions.length === 0}
                onChange={(event) => setLeaveKey(event.target.value as LeaveKey)}
                className={inputClass}
              >
                <option value="" disabled>
                  {leaveOptions.length === 0 ? "No leave types available" : "Select a leave type"}
                </option>
                {leaveOptions.map((key) => {
                  const left = paidDaysLeft(key);
                  return <option key={key} value={key}>{leaveLabels[key]}{left === null ? "" : ` · ${formatLeaveDays(left)} of paid leave left`}</option>;
                })}
              </select>
              {leaveKey === "casual" && (
                <p className="mt-2 text-xs text-gray-600 dark:text-gray-300">
                  {casualRemaining !== null && casualRemaining > 0 && (
                    <span className="mb-1 block">
                      This request uses {formatLeaveDays(Math.min(requestedDays, casualRemaining))} of Casual Leave.
                      {" "}{formatLeaveDays(Math.max(0, casualRemaining - requestedDays))} will remain for this month.
                    </span>
                  )}
                  Approved full-day Casual Leave on both sides of a holiday block makes the whole block unpaid, including both leave days.
                </p>
              )}
              {requestDate === today && (
                <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                  Casual Leave must be requested at least one day in advance.
                </p>
              )}
              {leaveKey === "sick" && (
                <p className="mt-2 text-xs text-gray-600 dark:text-gray-300">
                  Upload Medical Leave proof in Documents by the end of the leave month to keep these days paid.
                </p>
              )}
              {estimatedUnpaid > 0 && (
                <p className="mt-2 text-xs text-gray-600 dark:text-gray-300">
                  {leaveKey === "lwp"
                    ? `Approval will deduct ${estimatedUnpaid} day(s) from payroll.`
                    : `Based on the current balance, ${estimatedUnpaid} day(s) will be unpaid if approved.`}
                </p>
              )}
            </div>
          )}

          {requestType === "reg" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="req-checkin"
                  className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400"
                >
                  Check-in
                </label>
                <TimeSelect
                  id="req-checkin"
                  value={checkInTime}
                  onChange={setCheckInTime}
                  className={inputClass}
                />
              </div>
              <div>
                <label
                  htmlFor="req-checkout"
                  className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400"
                >
                  Check-out
                </label>
                <TimeSelect
                  id="req-checkout"
                  value={checkOutTime}
                  onChange={setCheckOutTime}
                  className={inputClass}
                />
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="req-why"
              className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400"
            >
              Reason
            </label>
            <textarea
              id="req-why"
              rows={2}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Short reason for your manager"
              className="w-full rounded-lg border border-gray-200 bg-transparent px-3 py-2 text-sm text-gray-800 outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-500/15 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
            />
          </div>

          <p className="text-xs text-gray-500 dark:text-gray-400">
            Morning is {formatClock(shift.morning_start_minutes)} –{" "}
            {formatClock(shift.morning_end_minutes)} and afternoon is{" "}
            {formatClock(shift.afternoon_start_minutes)} –{" "}
            {formatClock(shift.afternoon_end_minutes)}.
          </p>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-lg border border-gray-200 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || (requestType === "leave" && !leaveKey)}
              className="h-10 rounded-lg bg-brand-500 px-5 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-50"
            >
              {submitting ? "Sending…" : "Send for approval"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
