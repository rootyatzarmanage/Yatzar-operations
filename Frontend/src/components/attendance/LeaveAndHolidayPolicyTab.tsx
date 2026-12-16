import { useEffect, useState, type FormEvent } from "react";
import { Calendar, ChevronLeft, ChevronRight, Plus, Save, Trash2 } from "lucide-react";
import {
  createAttendanceHoliday,
  deleteAttendanceHoliday,
  getMonthlyLeavePolicy,
  getYearlyLeavePolicy,
  saveMonthlyLeavePolicy,
  saveYearlyLeavePolicy,
  type AttendanceHoliday,
  type MonthlyLeavePolicyPayload,
  type YearlyLeavePolicyPayload,
} from "@/api/attendance";
import { useAutoDismissMessage } from "@/hooks/useAutoDismissMessage";

type PolicyPeriodMode = "year" | "month";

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

const inputClass =
  "h-10 w-full min-w-0 rounded-lg border border-gray-200 bg-transparent px-3 text-sm text-gray-800 outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-500/15 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90";

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatHolidayDate(isoDate: string): string {
  const parts = isoDate.split("-").map(Number);
  if (parts.length !== 3) return isoDate;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return `${DAYS[d.getDay()]} ${parts[2]} ${MONTHS[parts[1] - 1]} ${parts[0]}`;
}

export default function LeaveAndHolidayPolicyTab() {
  const now = new Date();
  const [mode, setMode] = useState<PolicyPeriodMode>("year");
  const [year, setYear] = useState<number>(now.getFullYear());
  const [month, setMonth] = useState<number>(now.getMonth() + 1); // 1-12

  const [yearlyForm, setYearlyForm] = useState<Record<keyof YearlyLeavePolicyPayload, string>>({
    paid_holidays: "12",
    on_duty_days: "20",
    casual_leave_days: "12",
    sick_leave_days: "8",
    privilege_leave_days: "15",
    carry_forward_days: "5",
    planned_leave_notice_days: "3",
  });
  const [listedHolidayCount, setListedHolidayCount] = useState(0);

  const [monthlyForm, setMonthlyForm] = useState<Record<keyof MonthlyLeavePolicyPayload, string>>({
    max_on_duty_days: "4",
    max_casual_leave_days: "2",
    max_sick_leave_days: "2",
    max_privilege_leave_days: "3",
  });
  const [holidays, setHolidays] = useState<AttendanceHoliday[]>([]);
  const [holidayDate, setHolidayDate] = useState(
    `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-01`,
  );
  const [holidayName, setHolidayName] = useState("");

  const [loading, setLoading] = useState(true);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [addingHoliday, setAddingHoliday] = useState(false);
  const [removingHolidayId, setRemovingHolidayId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useAutoDismissMessage(success, setSuccess);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        if (mode === "year") {
          const data = await getYearlyLeavePolicy(year);
          if (!active) return;
          setYearlyForm({
            paid_holidays: String(data.paid_holidays),
            on_duty_days: String(data.on_duty_days),
            casual_leave_days: String(data.casual_leave_days),
            sick_leave_days: String(data.sick_leave_days),
            privilege_leave_days: String(data.privilege_leave_days),
            carry_forward_days: String(data.carry_forward_days),
            planned_leave_notice_days: String(data.planned_leave_notice_days),
          });
          setListedHolidayCount(data.listed_holiday_count);
        } else {
          const data = await getMonthlyLeavePolicy(year, month);
          if (!active) return;
          setMonthlyForm({
            max_on_duty_days: String(data.max_on_duty_days),
            max_casual_leave_days: String(data.max_casual_leave_days),
            max_sick_leave_days: String(data.max_sick_leave_days),
            max_privilege_leave_days: String(data.max_privilege_leave_days),
          });
          setHolidays(data.holidays);
        }
        setError("");
      } catch (reason) {
        if (!active) return;
        setError(
          reason instanceof Error ? reason.message : "Unable to load leave policy.",
        );
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [mode, year, month]);

  const monthKey = `${year}-${pad2(month)}`;
  const lastDayOfMonth = new Date(year, month, 0).getDate();
  const monthMinDate = `${monthKey}-01`;
  const monthMaxDate = `${monthKey}-${pad2(lastDayOfMonth)}`;

  const syncHolidayDateToPeriod = (nextYear: number, nextMonth: number) => {
    setHolidayDate(`${nextYear}-${pad2(nextMonth)}-01`);
  };

  const stepPeriod = (delta: number) => {
    setLoading(true);
    setError("");
    if (mode === "year") {
      const nextYear = Math.min(2100, Math.max(2000, year + delta));
      setYear(nextYear);
      syncHolidayDateToPeriod(nextYear, month);
      return;
    }
    let nextMonth = month + delta;
    let nextYear = year;
    if (nextMonth < 1) {
      nextMonth = 12;
      nextYear = Math.max(2000, year - 1);
    } else if (nextMonth > 12) {
      nextMonth = 1;
      nextYear = Math.min(2100, year + 1);
    }
    setYear(nextYear);
    setMonth(nextMonth);
    syncHolidayDateToPeriod(nextYear, nextMonth);
  };

  const switchMode = (nextMode: PolicyPeriodMode) => {
    if (nextMode === mode) return;
    setLoading(true);
    setError("");
    setMode(nextMode);
    if (nextMode === "month") {
      syncHolidayDateToPeriod(year, month);
    }
  };

  const handleSaveYearly = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setSuccess("");
    const keys: Array<keyof YearlyLeavePolicyPayload> = [
      "paid_holidays",
      "on_duty_days",
      "casual_leave_days",
      "sick_leave_days",
      "privilege_leave_days",
      "carry_forward_days",
      "planned_leave_notice_days",
    ];
    const payload = {} as YearlyLeavePolicyPayload;
    for (const key of keys) {
      const val = Number(yearlyForm[key]);
      if (!Number.isFinite(val) || val < 0 || val > 366) {
        setError("Enter valid yearly values between 0 and 366 days.");
        return;
      }
      payload[key] = val;
    }

    setSavingPolicy(true);
    try {
      const saved = await saveYearlyLeavePolicy(year, payload);
      setListedHolidayCount(saved.listed_holiday_count);
      setSuccess(`Yearly policy saved for ${year}. Employees see the updated allowance now.`);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to save yearly policy.",
      );
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleSaveMonthly = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setSuccess("");
    const keys: Array<keyof MonthlyLeavePolicyPayload> = [
      "max_on_duty_days",
      "max_casual_leave_days",
      "max_sick_leave_days",
      "max_privilege_leave_days",
    ];
    const payload = {} as MonthlyLeavePolicyPayload;
    for (const key of keys) {
      const val = Number(monthlyForm[key]);
      if (!Number.isFinite(val) || val < 0 || val > 31) {
        setError("Enter valid monthly limits between 0 and 31 days.");
        return;
      }
      payload[key] = val;
    }

    setSavingPolicy(true);
    try {
      await saveMonthlyLeavePolicy(year, month, payload);
      setSuccess(`Monthly policy saved for ${MONTHS[month - 1]} ${year}.`);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to save monthly policy.",
      );
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleAddHoliday = async () => {
    setError("");
    setSuccess("");
    const trimmedName = holidayName.trim();
    if (!holidayDate || !trimmedName) {
      setError("Enter a holiday date and name.");
      return;
    }
    setAddingHoliday(true);
    try {
      const created = await createAttendanceHoliday({
        holiday_date: holidayDate,
        name: trimmedName,
      });
      setHolidayName("");
      if (created.holiday_date.startsWith(monthKey)) {
        setHolidays((prev) =>
          [...prev, created].sort((a, b) =>
            a.holiday_date.localeCompare(b.holiday_date),
          ),
        );
      }
      setSuccess(`Holiday added: ${created.name}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to add holiday.");
    } finally {
      setAddingHoliday(false);
    }
  };

  const handleRemoveHoliday = async (holiday: AttendanceHoliday) => {
    setError("");
    setSuccess("");
    setRemovingHolidayId(holiday.id);
    try {
      await deleteAttendanceHoliday(holiday.id);
      setHolidays((prev) => prev.filter((item) => item.id !== holiday.id));
      setSuccess(`Holiday removed: ${holiday.name}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to remove holiday.");
    } finally {
      setRemovingHolidayId(null);
    }
  };

  const periodTitle = mode === "year" ? String(year) : `${MONTHS[month - 1]} ${year}`;

  const yearlyFields: Array<{
    key: keyof YearlyLeavePolicyPayload;
    label: string;
  }> = [
    { key: "paid_holidays", label: "Paid holidays (days per year)" },
    { key: "on_duty_days", label: "On Duty days (per year)" },
    { key: "casual_leave_days", label: "Casual leave (per year)" },
    { key: "sick_leave_days", label: "Sick leave (per year)" },
    { key: "privilege_leave_days", label: "Privilege leave (per year)" },
    { key: "carry_forward_days", label: "Carry-forward limit (days)" },
    { key: "planned_leave_notice_days", label: "Notice for planned leave (days)" },
  ];

  const monthlyFields: Array<{
    key: keyof MonthlyLeavePolicyPayload;
    label: string;
  }> = [
    { key: "max_on_duty_days", label: "Max On Duty days" },
    { key: "max_casual_leave_days", label: "Max casual leave" },
    { key: "max_sick_leave_days", label: "Max sick leave" },
    { key: "max_privilege_leave_days", label: "Max privilege leave" },
  ];

  return (
    <div className="space-y-5">
      {/* Header & Period switcher */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 className="flex items-center gap-2 text-base font-semibold text-gray-800 dark:text-white/90">
            <Calendar size={18} className="text-brand-500" />
            Leave &amp; holiday policy
          </h3>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            {mode === "year"
              ? "Yearly totals for every employee. Change them any time and the new totals apply straight away."
              : "Monthly limits and paid holiday dates. The limits cap how much anyone can take in this month."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-0.5 dark:border-gray-700 dark:bg-gray-900"
            role="group"
            aria-label="Policy period"
          >
            <button
              type="button"
              aria-pressed={mode === "year"}
              onClick={() => switchMode("year")}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                mode === "year"
                  ? "bg-white text-gray-900 shadow-xs dark:bg-gray-800 dark:text-white"
                  : "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
              }`}
            >
              Yearly
            </button>
            <button
              type="button"
              aria-pressed={mode === "month"}
              onClick={() => switchMode("month")}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                mode === "month"
                  ? "bg-white text-gray-900 shadow-xs dark:bg-gray-800 dark:text-white"
                  : "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
              }`}
            >
              Monthly
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => stepPeriod(-1)}
              aria-label={mode === "year" ? "Previous year" : "Previous month"}
              className="grid size-8 place-items-center rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"
            >
              <ChevronLeft size={16} />
            </button>
            <span className="min-w-[82px] text-center text-sm font-semibold text-gray-800 dark:text-white/90">
              {periodTitle}
            </span>
            <button
              type="button"
              onClick={() => stepPeriod(1)}
              aria-label={mode === "year" ? "Next year" : "Next month"}
              className="grid size-8 place-items-center rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300"
        >
          {error}
        </p>
      )}
      {success && (
        <p
          role="status"
          className="rounded-lg border border-success-200 bg-success-50 px-4 py-3 text-sm text-success-700 dark:border-success-500/30 dark:bg-success-500/10 dark:text-success-300"
        >
          {success}
        </p>
      )}

      {loading ? (
        <p className="py-6 text-sm text-gray-500 dark:text-gray-400">
          Loading {mode === "year" ? "yearly" : "monthly"} policy…
        </p>
      ) : mode === "year" ? (
        <form onSubmit={(event) => void handleSaveYearly(event)} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {yearlyFields.map((field) => (
              <div
                key={field.key}
                className="rounded-xl border border-gray-200 p-3.5 dark:border-gray-800"
              >
                <label
                  htmlFor={`yearly-${field.key}`}
                  className="mb-1.5 block text-xs font-medium text-gray-700 dark:text-gray-300"
                >
                  {field.label}
                </label>
                <input
                  id={`yearly-${field.key}`}
                  type="number"
                  min={0}
                  max={366}
                  step={0.5}
                  value={yearlyForm[field.key]}
                  onChange={(event) =>
                    setYearlyForm({ ...yearlyForm, [field.key]: event.target.value })
                  }
                  className={inputClass}
                />
              </div>
            ))}
          </div>

          <p className="text-xs text-gray-500 dark:text-gray-400">
            {listedHolidayCount} paid holiday dates are listed for {year}.{" "}
            <button
              type="button"
              onClick={() => switchMode("month")}
              className="font-medium text-brand-600 hover:underline dark:text-brand-300"
            >
              Add or remove dates in the Monthly view.
            </button>
          </p>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingPolicy}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand-500 px-5 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-60"
            >
              <Save size={15} />
              {savingPolicy ? "Saving…" : "Save yearly policy"}
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-6">
          <form onSubmit={(event) => void handleSaveMonthly(event)} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {monthlyFields.map((field) => (
                <div
                  key={field.key}
                  className="rounded-xl border border-gray-200 p-3.5 dark:border-gray-800"
                >
                  <label
                    htmlFor={`monthly-${field.key}`}
                    className="mb-1.5 block text-xs font-medium text-gray-700 dark:text-gray-300"
                  >
                    {field.label}
                  </label>
                  <input
                    id={`monthly-${field.key}`}
                    type="number"
                    min={0}
                    max={31}
                    step={0.5}
                    value={monthlyForm[field.key]}
                    onChange={(event) =>
                      setMonthlyForm({ ...monthlyForm, [field.key]: event.target.value })
                    }
                    className={inputClass}
                  />
                </div>
              ))}
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingPolicy}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand-500 px-5 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-60"
              >
                <Save size={15} />
                {savingPolicy ? "Saving…" : "Save monthly policy"}
              </button>
            </div>
          </form>

          {/* Paid holidays in selected month */}
          <section className="rounded-xl border border-gray-200 p-5 dark:border-gray-800">
            <div className="mb-3 flex items-center gap-2">
              <h4 className="text-sm font-semibold text-gray-800 dark:text-white/90">
                Paid holidays in {periodTitle}
              </h4>
              <span className="rounded-full bg-success-50 px-2.5 py-0.5 text-xs font-semibold text-success-700 dark:bg-success-500/15 dark:text-success-300">
                {holidays.length}
              </span>
            </div>

            {holidays.length === 0 ? (
              <div className="rounded-xl border border-dashed border-gray-300 p-5 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
                No paid holidays in this month yet.
              </div>
            ) : (
              <div className="divide-y divide-gray-100 rounded-xl border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
                {holidays.map((holiday) => (
                  <div
                    key={holiday.id}
                    className="flex items-center justify-between gap-3 px-4 py-3"
                  >
                    <div>
                      <div className="text-sm font-semibold text-gray-800 dark:text-white/90">
                        {holiday.name}
                      </div>
                      <div className="text-xs text-gray-500 dark:text-gray-400">
                        {formatHolidayDate(holiday.holiday_date)}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={removingHolidayId === holiday.id}
                      onClick={() => void handleRemoveHoliday(holiday)}
                      aria-label={`Remove ${holiday.name}`}
                      title="Remove"
                      className="grid size-8 place-items-center rounded-lg border border-gray-200 text-gray-600 hover:bg-error-50 hover:text-error-600 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-error-500/10"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-4 grid gap-3 sm:grid-cols-[180px_minmax(0,1fr)_auto] sm:items-end">
              <div>
                <label
                  htmlFor="holiday-date"
                  className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300"
                >
                  Date
                </label>
                <input
                  id="holiday-date"
                  type="date"
                  min={monthMinDate}
                  max={monthMaxDate}
                  value={holidayDate}
                  onChange={(event) => setHolidayDate(event.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label
                  htmlFor="holiday-name"
                  className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300"
                >
                  Holiday name
                </label>
                <input
                  id="holiday-name"
                  type="text"
                  value={holidayName}
                  onChange={(event) => setHolidayName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      void handleAddHoliday();
                    }
                  }}
                  placeholder="e.g. Pongal"
                  className={inputClass}
                />
              </div>
              <button
                type="button"
                disabled={addingHoliday}
                onClick={() => void handleAddHoliday()}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-gray-200 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
              >
                <Plus size={15} />
                {addingHoliday ? "Adding…" : "Add holiday"}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
