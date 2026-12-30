import { useEffect, useState, type FormEvent } from "react";
import { Calendar, ChevronLeft, ChevronRight, Plus, Save, Trash2 } from "lucide-react";
import {
  createAttendanceHoliday,
  deleteAttendanceHoliday,
  getAttendanceHolidayCalendar,
  getShiftAndLocations,
  getMonthlyLeavePolicy,
  getYearlyLeavePolicy,
  saveAttendanceSaturdayPolicy,
  saveMonthlyLeavePolicy,
  saveYearlyLeavePolicy,
  type MonthlyLeavePolicyPayload,
  type YearlyLeavePolicyPayload,
  type AttendanceHoliday,
  type OfficeShiftPolicy,
} from "@/api/attendance";
import { leaveLabels, paidLeaveAllowances } from "@/components/attendance/leaveTypes";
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

const inputClass =
  "h-10 w-full min-w-0 rounded-lg border border-gray-200 bg-transparent px-3 text-sm text-gray-800 outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-500/15 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90";

export default function LeaveAndHolidayPolicyTab() {
  const now = new Date();
  const [mode, setMode] = useState<PolicyPeriodMode>("year");
  const [year, setYear] = useState<number>(now.getFullYear());
  const [month, setMonth] = useState<number>(now.getMonth() + 1); // 1-12

  const [yearlyForm, setYearlyForm] = useState<Record<keyof YearlyLeavePolicyPayload, string>>({
    on_duty_days: "20",
    casual_leave_days: "12",
    sick_leave_days: "12",
    privilege_leave_days: "15",
    paternity_leave_days: "0",
    maternity_leave_days: "0",
    sabbatical_leave_days: "0",
  });

  const [monthlyForm, setMonthlyForm] = useState<Record<keyof MonthlyLeavePolicyPayload, string>>({
    max_on_duty_days: "4",
    max_casual_leave_days: "1",
    max_sick_leave_days: "1",
    max_privilege_leave_days: "3",
    max_paternity_leave_days: "31",
    max_maternity_leave_days: "31",
    max_sabbatical_leave_days: "31",
  });
  const [loading, setLoading] = useState(true);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [offices, setOffices] = useState<OfficeShiftPolicy[]>([]);
  const [officeId, setOfficeId] = useState("");
  const [holidayMonth, setHolidayMonth] = useState(new Date(now.getFullYear(), now.getMonth(), 1));
  const [holidays, setHolidays] = useState<AttendanceHoliday[]>([]);
  const [saturdayHolidayWeeks, setSaturdayHolidayWeeks] = useState<number[]>([]);
  const [saturdaySelectorOpen, setSaturdaySelectorOpen] = useState(false);
  const [holidayDate, setHolidayDate] = useState("");
  const [holidayName, setHolidayName] = useState("");
  const [savingHoliday, setSavingHoliday] = useState(false);

  useAutoDismissMessage(success, setSuccess);

  useEffect(() => {
    let active = true;
    void getShiftAndLocations().then((data) => {
      if (!active) return;
      setOffices(data.offices);
      setOfficeId((current) => current || data.offices[0]?.location_id || "");
    }).catch((reason) => {
      if (active) setError(reason instanceof Error ? reason.message : "Unable to load offices.");
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!officeId) return;
    let active = true;
    void getAttendanceHolidayCalendar(holidayMonth.getFullYear(), officeId).then((data) => {
      if (!active) return;
      setHolidays(data.holidays);
      setSaturdayHolidayWeeks(data.saturday_holiday_weeks);
      setSaturdaySelectorOpen(data.saturday_holiday_weeks.length > 0);
    }).catch((reason) => {
      if (active) setError(reason instanceof Error ? reason.message : "Unable to load the holiday calendar.");
    });
    return () => { active = false; };
  }, [officeId, holidayMonth]);

  const refreshHolidayCalendar = async () => {
    if (!officeId) return;
    const data = await getAttendanceHolidayCalendar(holidayMonth.getFullYear(), officeId);
    setHolidays(data.holidays);
    setSaturdayHolidayWeeks(data.saturday_holiday_weeks);
    setSaturdaySelectorOpen(data.saturday_holiday_weeks.length > 0);
  };

  const saveSaturdayRules = async (weeks: number[]) => {
    if (!officeId) return;
    setError("");
    try {
      const data = await saveAttendanceSaturdayPolicy(officeId, { saturday_holiday_weeks: weeks });
      setSaturdayHolidayWeeks(data.saturday_holiday_weeks);
      setSuccess("Recurring Saturday holidays saved for this office.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save Saturday holidays.");
    }
  };

  const addHoliday = async (event: FormEvent) => {
    event.preventDefault();
    if (!officeId || !holidayDate || !holidayName.trim()) return;
    setSavingHoliday(true);
    setError("");
    try {
      await createAttendanceHoliday({ holiday_date: holidayDate, name: holidayName.trim(), location_id: officeId });
      setHolidayDate("");
      setHolidayName("");
      await refreshHolidayCalendar();
      setSuccess("Holiday added to this office calendar.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to add holiday.");
    } finally {
      setSavingHoliday(false);
    }
  };

  const removeHoliday = async (holidayId: string) => {
    setError("");
    try {
      await deleteAttendanceHoliday(holidayId);
      setHolidays((items) => items.filter((item) => item.id !== holidayId));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to remove holiday.");
    }
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        if (mode === "year") {
          const data = await getYearlyLeavePolicy(year);
          if (!active) return;
          setYearlyForm({
            on_duty_days: String(data.on_duty_days),
            casual_leave_days: String(data.casual_leave_days),
            sick_leave_days: String(data.sick_leave_days),
            privilege_leave_days: String(data.privilege_leave_days),
            paternity_leave_days: String(data.paternity_leave_days),
            maternity_leave_days: String(data.maternity_leave_days),
            sabbatical_leave_days: String(data.sabbatical_leave_days),
          });
        } else {
          const data = await getMonthlyLeavePolicy(year, month);
          if (!active) return;
          setMonthlyForm({
            max_on_duty_days: String(data.max_on_duty_days),
            max_casual_leave_days: String(data.max_casual_leave_days),
            max_sick_leave_days: String(data.max_sick_leave_days),
            max_privilege_leave_days: String(data.max_privilege_leave_days),
            max_paternity_leave_days: String(data.max_paternity_leave_days),
            max_maternity_leave_days: String(data.max_maternity_leave_days),
            max_sabbatical_leave_days: String(data.max_sabbatical_leave_days),
          });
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

  const stepPeriod = (delta: number) => {
    const next = new Date(year + (mode === "year" ? delta : 0), month - 1 + (mode === "month" ? delta : 0), 1);
    if (next.getFullYear() < 2000 || next.getFullYear() > 2100) return;
    setLoading(true);
    setError("");
    setYear(next.getFullYear());
    setMonth(next.getMonth() + 1);
  };

  const switchMode = (nextMode: PolicyPeriodMode) => {
    if (nextMode === mode) return;
    setLoading(true);
    setError("");
    setMode(nextMode);
  };

  const handleSaveYearly = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setSuccess("");
    const keys = paidLeaveAllowances.map((field) => field.annualKey);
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
      await saveYearlyLeavePolicy(year, payload);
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
    const keys = paidLeaveAllowances.map((field) => field.monthlyKey);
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

  const periodTitle = mode === "year" ? String(year) : `${MONTHS[month - 1]} ${year}`;

  const yearlyFields = paidLeaveAllowances.map((field) => ({
    key: field.annualKey,
    label: field.key === "priv" ? "Earned Leave (yearly usage limit)" : `${leaveLabels[field.key]} (days per year)`,
    fixedNote: field.key === "casual" ? "One day per month. Unused days become Earned Leave next year."
      : field.key === "priv" ? "Use only unused Casual Leave from the prior year, up to this limit."
      : field.key === "sick" ? "One day accrues per month after one year of employment." : undefined,
  }));
  const monthlyFields = paidLeaveAllowances.map((field) => ({
    key: field.monthlyKey,
    label: `${leaveLabels[field.key]} (${field.key === "sick" ? "days earned per month" : "days per month"})`,
    fixedNote: field.key === "casual" ? "Unused days become Earned Leave next year."
      : field.key === "sick" ? "Unused days carry forward across months and years." : undefined,
  }));
  const unpaidLeave = (
    <div className="rounded-xl border border-gray-200 p-3.5 dark:border-gray-800">
      <h4 className="text-xs font-medium text-gray-700 dark:text-gray-300">Leave Without Pay</h4>
      <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">Approved unpaid days reduce payroll. Casual Leave beyond the monthly balance is unpaid. Full-day Casual Leave on both sides of a holiday block makes the entire block unpaid.</p>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Header & Period switcher */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 className="flex items-center gap-2 text-base font-semibold text-gray-800 dark:text-white/90">
            <Calendar size={18} className="text-brand-500" />
            Leave policy
          </h3>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            {mode === "year"
              ? "Yearly allowances by leave type."
              : "Monthly limits by leave type."}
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
                  readOnly={Boolean(field.fixedNote)}
                  onChange={(event) =>
                    setYearlyForm({ ...yearlyForm, [field.key]: event.target.value })
                  }
                  className={inputClass}
                />
                {field.fixedNote && <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">{field.fixedNote}</p>}
              </div>
            ))}
            {unpaidLeave}
          </div>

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
                    readOnly={Boolean(field.fixedNote)}
                    onChange={(event) =>
                      setMonthlyForm({ ...monthlyForm, [field.key]: event.target.value })
                    }
                    className={inputClass}
                  />
                  {field.fixedNote && <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">{field.fixedNote}</p>}
                </div>
              ))}
              {unpaidLeave}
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

        </div>
      )}

      <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-theme-xs dark:border-gray-800 dark:bg-gray-900 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-base font-semibold text-gray-800 dark:text-white/90">
              <Calendar size={18} className="text-brand-500" /> Office holidays
            </h3>
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Holidays apply to attendance and weekly hour totals for the selected office.</p>
          </div>
          <select aria-label="Holiday office" value={officeId} onChange={(event) => setOfficeId(event.target.value)} className={`${inputClass} w-64`}>
            {offices.map((office) => <option key={office.location_id} value={office.location_id}>{office.office_name}</option>)}
          </select>
        </div>

        <div className="mt-4 grid gap-3 rounded-xl border border-gray-200 p-3 dark:border-gray-800 sm:grid-cols-2">
          <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
            <input type="checkbox" checked={saturdaySelectorOpen} onChange={(event) => {
              if (event.target.checked) setSaturdaySelectorOpen(true);
              else {
                setSaturdaySelectorOpen(false);
                void saveSaturdayRules([]);
              }
            }} className="size-4 accent-brand-500" />
            Declare recurring Saturday holidays
          </label>
          {saturdaySelectorOpen && <div className="flex flex-wrap gap-2 sm:col-span-2">
            {[1, 2, 3, 4, 5].map((week) => <label key={week} className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium ${saturdayHolidayWeeks.includes(week) ? "border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300" : "border-gray-200 text-gray-600 dark:border-gray-700 dark:text-gray-300"}`}>
              <input type="checkbox" checked={saturdayHolidayWeeks.includes(week)} onChange={(event) => {
                const next = event.target.checked ? [...saturdayHolidayWeeks, week].sort() : saturdayHolidayWeeks.filter((item) => item !== week);
                void saveSaturdayRules(next);
              }} className="sr-only" />
              Week {week}
            </label>)}
          </div>}
        </div>

        <form onSubmit={(event) => void addHoliday(event)} className="mt-4 grid gap-3 sm:grid-cols-[1fr_1.5fr_auto]">
          <label className="text-xs font-medium text-gray-600 dark:text-gray-300">Date
            <input aria-label="Holiday date" type="date" required value={holidayDate} onChange={(event) => setHolidayDate(event.target.value)} className={`${inputClass} mt-1`} />
          </label>
          <label className="text-xs font-medium text-gray-600 dark:text-gray-300">Holiday name
            <input aria-label="Holiday name" required maxLength={150} value={holidayName} onChange={(event) => setHolidayName(event.target.value)} className={`${inputClass} mt-1`} />
          </label>
          <button type="submit" disabled={!officeId || savingHoliday} className="mt-auto inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-60">
            <Plus size={15} /> Add holiday
          </button>
        </form>

        <div className="mt-5 flex items-center justify-between">
          <button type="button" aria-label="Previous holiday month" onClick={() => setHolidayMonth((value) => new Date(value.getFullYear(), value.getMonth() - 1, 1))} className="grid size-9 place-items-center rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"><ChevronLeft size={16} /></button>
          <h4 className="text-sm font-semibold text-gray-800 dark:text-white/90">{holidayMonth.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</h4>
          <button type="button" aria-label="Next holiday month" onClick={() => setHolidayMonth((value) => new Date(value.getFullYear(), value.getMonth() + 1, 1))} className="grid size-9 place-items-center rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"><ChevronRight size={16} /></button>
        </div>
        <div className="mt-2 grid grid-cols-7 overflow-hidden rounded-lg border border-gray-200 dark:border-gray-800">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => <div key={day} className="border-b border-gray-200 bg-gray-50 px-2 py-2 text-center text-xs font-semibold text-gray-500 dark:border-gray-800 dark:bg-gray-800 dark:text-gray-300">{day}</div>)}
          {Array.from({ length: new Date(holidayMonth.getFullYear(), holidayMonth.getMonth(), 1).getDay() }, (_, index) => <div key={`empty-${index}`} className="min-h-20 border-b border-r border-gray-100 bg-gray-50/60 dark:border-gray-800 dark:bg-gray-900" />)}
          {Array.from({ length: new Date(holidayMonth.getFullYear(), holidayMonth.getMonth() + 1, 0).getDate() }, (_, index) => {
            const day = index + 1;
            const iso = `${holidayMonth.getFullYear()}-${String(holidayMonth.getMonth() + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
            const dayHolidays = holidays.filter((item) => item.holiday_date === iso);
            const ordinal = Math.ceil(day / 7);
            const isRecurring = new Date(holidayMonth.getFullYear(), holidayMonth.getMonth(), day).getDay() === 6 && saturdayHolidayWeeks.includes(ordinal);
            return <div role="button" tabIndex={0} key={iso} aria-label={`Select ${holidayMonth.toLocaleDateString(undefined, { month: "long" })} ${day}`} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { setHolidayDate(iso); setHolidayName(dayHolidays.find((item) => item.location_id === officeId)?.name || ""); } }} onClick={() => {
              setHolidayDate(iso);
              setHolidayName(dayHolidays.find((item) => item.location_id === officeId)?.name || "");
            }} className={`min-h-20 border-b border-r border-gray-100 p-1.5 text-left dark:border-gray-800 ${holidayDate === iso ? "bg-brand-50 ring-1 ring-inset ring-brand-500 dark:bg-brand-500/10" : "hover:bg-gray-50 dark:hover:bg-white/5"}`}>
              <span className="text-xs font-medium text-gray-700 dark:text-gray-300">{day}</span>
              {isRecurring && <div className="mt-1 rounded bg-amber-50 px-1 py-0.5 text-[10px] leading-tight text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">Saturday holiday</div>}
              {dayHolidays.map((holiday) => <div key={holiday.id} className="mt-1 flex items-start justify-between gap-1 rounded bg-brand-50 px-1 py-0.5 text-[10px] leading-tight text-brand-700 dark:bg-brand-500/10 dark:text-brand-300"><span className="break-words">{holiday.name}</span>{holiday.location_id === officeId && <button type="button" aria-label={`Remove ${holiday.name}`} onClick={() => void removeHoliday(holiday.id)} className="shrink-0 text-gray-500 hover:text-error-600"><Trash2 size={12} /></button>}</div>)}
            </div>;
          })}
        </div>
      </section>
    </div>
  );
}
