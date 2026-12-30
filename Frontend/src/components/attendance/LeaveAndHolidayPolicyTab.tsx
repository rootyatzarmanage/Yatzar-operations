import { useEffect, useState, type FormEvent } from "react";
import { Calendar, ChevronLeft, ChevronRight, Save } from "lucide-react";
import {
  getMonthlyLeavePolicy,
  getYearlyLeavePolicy,
  saveMonthlyLeavePolicy,
  saveYearlyLeavePolicy,
  type MonthlyLeavePolicyPayload,
  type YearlyLeavePolicyPayload,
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

  useAutoDismissMessage(success, setSuccess);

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
    </div>
  );
}
