import { useEffect, useState, type FormEvent } from "react";
import { getAdminEmployeeSummary, recordAdminAttendance } from "@/api/attendance";

const inputClass = "h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none focus:border-brand-500 dark:border-gray-700 dark:bg-gray-900 dark:text-white";

function formatTime(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

type Props = {
  employeeId: string;
  approvalDate?: string;
  approvePunches?: (checkIn: string, checkOut: string) => Promise<void>;
  employeeName: string;
  today: string;
  shiftStart: string;
  shiftEnd: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
};

export default function RecordAttendanceModal(props: Props) {
  const { employeeId, shiftStart, shiftEnd, approvalDate } = props;
  const [date, setDate] = useState(approvalDate ?? props.today);
  const isApproval = Boolean(approvalDate);
  const [checkIn, setCheckIn] = useState(props.shiftStart);
  const [checkOut, setCheckOut] = useState(props.shiftEnd);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [loadedDate, setLoadedDate] = useState("");
  const punchesReady = isApproval || Boolean(date && loadedDate === date);

  useEffect(() => {
    if (isApproval || !date) return;
    let active = true;
    void getAdminEmployeeSummary(employeeId, date).then((summary) => {
      if (!active) return;
      const day = summary.days.find((item) => item.attendance_date === date);
      setCheckIn(day?.in_minutes == null ? shiftStart : formatTime(day.in_minutes));
      setCheckOut(day?.out_minutes == null ? shiftEnd : formatTime(day.out_minutes));
      setLoadedDate(date);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Unable to load punch times.");
    });
    return () => { active = false; };
  }, [date, employeeId, isApproval, shiftEnd, shiftStart]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving || !punchesReady) return;
    if (checkOut <= checkIn) {
      setError("Check-out must be after check-in.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      if (props.approvePunches) {
        await props.approvePunches(checkIn, checkOut);
      } else {
        await recordAdminAttendance({
          employee_id: props.employeeId,
          attendance_date: date,
          check_in_time: checkIn,
          check_out_time: checkOut,
        });
      }
      await props.onSaved();
      props.onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save attendance.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="record-attendance-heading" className="fixed inset-0 z-[100000] flex items-center justify-center bg-gray-900/55 p-4">
      <form onSubmit={(event) => void save(event)} className="w-full max-w-md space-y-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-2xl dark:border-gray-800 dark:bg-gray-dark">
        <div>
          <h2 id="record-attendance-heading" className="text-base font-semibold text-gray-800 dark:text-white">{isApproval ? "Review punch times" : "Record attendance"}</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">{props.employeeName}</p>
        </div>
        {error && <p role="alert" className="text-sm text-error-600 dark:text-error-400">{error}</p>}
        <label className="block space-y-1 text-sm text-gray-700 dark:text-gray-300">
          <span>Date</span>
          <input type="date" required readOnly={isApproval} max={props.today} value={date} disabled={saving} onChange={(event) => {
            setLoadedDate("");
            setError("");
            setDate(event.target.value);
          }} className={inputClass} />
        </label>
        {punchesReady ? <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="admin-record-in" className="mb-1 block text-sm text-gray-700 dark:text-gray-300">Check-in</label>
            <input id="admin-record-in" type="time" required value={checkIn} disabled={saving} onChange={(event) => setCheckIn(event.target.value)} className={inputClass} />
          </div>
          <div>
            <label htmlFor="admin-record-out" className="mb-1 block text-sm text-gray-700 dark:text-gray-300">Check-out</label>
            <input id="admin-record-out" type="time" required value={checkOut} disabled={saving} onChange={(event) => setCheckOut(event.target.value)} className={inputClass} />
          </div>
        </div> : date && !error && <p role="status" className="text-sm text-gray-500">Loading punch times…</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={props.onClose} disabled={saving} className="h-10 rounded-lg border border-gray-200 px-4 text-sm dark:border-gray-700 dark:text-white">Cancel</button>
          <button type="submit" disabled={saving || !punchesReady} className="h-10 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white disabled:opacity-50">{saving ? "Saving…" : isApproval ? "Approve attendance" : "Save attendance"}</button>
        </div>
      </form>
    </div>
  );
}
