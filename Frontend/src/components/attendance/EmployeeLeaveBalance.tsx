import { useEffect, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import {
  getEmployeeLeavePolicy,
  type EmployeeLeavePolicy,
} from "@/api/attendance";

type PolicyTab = "yearly" | "monthly";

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

const YEARLY_BALANCE_CARDS = [
  {
    key: "duty",
    title: "On Duty",
    annualKey: "on_duty_days",
    monthlyKey: "max_on_duty_days",
    verb: "Used",
  },
  {
    key: "casual",
    title: "Casual leave",
    annualKey: "casual_leave_days",
    monthlyKey: "max_casual_leave_days",
    verb: "Taken",
  },
  {
    key: "sick",
    title: "Sick leave",
    annualKey: "sick_leave_days",
    monthlyKey: "max_sick_leave_days",
    verb: "Taken",
  },
  {
    key: "priv",
    title: "Privilege leave",
    annualKey: "privilege_leave_days",
    monthlyKey: "max_privilege_leave_days",
    verb: "Taken",
  },
] as const;

const MONTHLY_CARDS = [
  { key: "duty", title: "Max On Duty days", monthlyKey: "max_on_duty_days" },
  { key: "casual", title: "Max casual leave", monthlyKey: "max_casual_leave_days" },
  { key: "sick", title: "Max sick leave", monthlyKey: "max_sick_leave_days" },
  { key: "priv", title: "Max privilege leave", monthlyKey: "max_privilege_leave_days" },
] as const;

function formatDays(value: number) {
  return Number.isInteger(value) ? `${value}` : value.toFixed(1);
}

function progressPercent(used: number, total: number) {
  if (total <= 0) return 0;
  return Math.max(0, Math.min(100, (used / total) * 100));
}

function formatHolidayDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  const weekday = date.toLocaleDateString(undefined, { weekday: "short" });
  return `${weekday} ${day} ${MONTHS[month - 1]} ${year}`;
}

export default function EmployeeLeaveBalance() {
  const now = new Date();
  const [tab, setTab] = useState<PolicyTab>("yearly");
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [policy, setPolicy] = useState<EmployeeLeavePolicy | null>(null);
  const [loadedKey, setLoadedKey] = useState("");
  const [loadError, setLoadError] = useState<{ key: string; message: string } | null>(
    null,
  );
  const queryKey = `${year}-${month}`;
  const loading = loadedKey !== queryKey;
  const error = loadError?.key === queryKey ? loadError.message : "";

  useEffect(() => {
    let active = true;
    getEmployeeLeavePolicy(year, month)
      .then((data) => {
        if (!active) return;
        setPolicy(data);
        setLoadError(null);
      })
      .catch((reason: unknown) => {
        if (!active) return;
        setLoadError({
          key: queryKey,
          message:
            reason instanceof Error
              ? reason.message
              : "Unable to load your leave policies.",
        });
      })
      .finally(() => {
        if (active) setLoadedKey(queryKey);
      });
    return () => {
      active = false;
    };
  }, [year, month, queryKey]);

  const stepPeriod = (step: number) => {
    if (tab === "yearly") {
      setYear((value) => Math.max(2000, Math.min(2100, value + step)));
      return;
    }
    const next = new Date(year, month - 1 + step, 1);
    if (next.getFullYear() < 2000 || next.getFullYear() > 2100) return;
    setYear(next.getFullYear());
    setMonth(next.getMonth() + 1);
  };

  const yearlyPolicy = policy?.yearly;
  const monthlyPolicy = policy?.monthly;

  const periodTitle = tab === "yearly" ? String(year) : `${MONTHS[month - 1]} ${year}`;
  const today = new Date();
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const passedHolidayCount = Math.min(
    policy?.holidays.filter((holiday) => holiday.holiday_date < todayKey).length ?? 0,
    yearlyPolicy?.paid_holidays ?? 0,
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:flex-nowrap lg:items-start lg:justify-between">
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-2 text-base font-semibold text-gray-800 dark:text-white/90">
            <Calendar size={18} className="text-brand-500" />
            My leave balance
          </h3>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            {tab === "yearly"
              ? `Yearly allowances and monthly limits for ${MONTHS[month - 1]} ${year}. Pending requests are shown separately until approved.`
              : "Monthly limits and paid holiday dates configured by your Super Admin."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap lg:shrink-0">
          <div
            className="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-0.5 dark:border-gray-700 dark:bg-gray-900"
            role="group"
            aria-label="Leave policy period"
          >
            {(["yearly", "monthly"] as const).map((period) => (
              <button
                key={period}
                id={`employee-leave-tab-${period}`}
                type="button"
                aria-pressed={tab === period}
                onClick={() => setTab(period)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  tab === period
                    ? "bg-white text-gray-900 shadow-xs dark:bg-gray-800 dark:text-white"
                    : "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
                }`}
              >
                {period === "yearly" ? "Yearly" : "Monthly"}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label={tab === "yearly" ? "Previous year" : "Previous month"}
              onClick={() => stepPeriod(-1)}
              disabled={
                tab === "yearly"
                  ? year <= 2000
                  : year === 2000 && month === 1
              }
              className="grid size-8 place-items-center rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-40 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"
            >
              <ChevronLeft size={16} />
            </button>
            <span className="min-w-[82px] text-center text-sm font-semibold text-gray-800 dark:text-white/90">
              {periodTitle}
            </span>
            <button
              type="button"
              aria-label={tab === "yearly" ? "Next year" : "Next month"}
              onClick={() => stepPeriod(1)}
              disabled={
                tab === "yearly"
                  ? year >= 2100
                  : year === 2100 && month === 12
              }
              className="grid size-8 place-items-center rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-40 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>

      <div
        id="employee-leave-policy-panel"
        role="tabpanel"
        aria-labelledby={`employee-leave-tab-${tab}`}
      >
        {loading ? (
          <p className="py-8 text-sm text-gray-500 dark:text-gray-400">
            Loading your leave policy…
          </p>
        ) : error ? (
          <p
            role="alert"
            className="rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300"
          >
            {error}
          </p>
        ) : tab === "yearly" && yearlyPolicy ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <article className="rounded-2xl border border-gray-200 p-5 dark:border-gray-800">
              <h4 className="text-xs font-medium text-gray-700 dark:text-gray-300">
                Paid holidays
              </h4>
              <p className="mt-2 text-sm font-semibold text-gray-900 dark:text-white">
                {formatDays(Math.max(0, yearlyPolicy.paid_holidays - passedHolidayCount))}
                <span className="ml-1.5 text-xs font-normal text-gray-500 dark:text-gray-400">
                  left
                </span>
              </p>
              <div
                className="mt-4 h-2 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800"
                role="progressbar"
                aria-label="Paid holidays passed"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progressPercent(
                  passedHolidayCount,
                  yearlyPolicy.paid_holidays,
                )}
                aria-valuetext={`${formatDays(passedHolidayCount)} of ${formatDays(yearlyPolicy.paid_holidays)} passed`}
              >
                <div
                  className="h-full rounded-full bg-brand-500 transition-all"
                  style={{
                    width: `${progressPercent(
                      passedHolidayCount,
                      yearlyPolicy.paid_holidays,
                    )}%`,
                  }}
                />
              </div>
              <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
                Passed {formatDays(passedHolidayCount)} of{" "}
                {formatDays(yearlyPolicy.paid_holidays)} days this year
              </p>
            </article>
            {YEARLY_BALANCE_CARDS.map((card) => {
              const total = yearlyPolicy[card.annualKey];
              const used = policy?.yearly_used[card.key] ?? 0;
              const pending = policy?.yearly_pending[card.key] ?? 0;
              const remaining = Math.max(0, total - used);
              const percentage = progressPercent(used, total);
              return (
                <article
                  key={card.annualKey}
                  className="rounded-2xl border border-gray-200 p-5 dark:border-gray-800"
                >
                  <h4 className="text-xs font-medium text-gray-700 dark:text-gray-300">
                    {card.title}
                  </h4>
                  <p className="mt-2 text-sm font-semibold text-gray-900 dark:text-white">
                    {formatDays(remaining)}
                    <span className="ml-1.5 text-xs font-normal text-gray-500 dark:text-gray-400">
                      left
                    </span>
                  </p>
                  <div
                    className="mt-4 h-2 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800"
                    role="progressbar"
                    aria-label={`${card.title} used`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={percentage}
                    aria-valuetext={`${formatDays(used)} of ${formatDays(total)} used`}
                  >
                    <div
                      className="h-full rounded-full bg-brand-500 transition-all"
                      style={{ width: `${percentage}%` }}
                    />
                  </div>
                  <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
                    {card.verb} {formatDays(used)} of {formatDays(total)} days this year
                    {pending > 0 ? ` · ${formatDays(pending)} pending` : ""}
                  </p>
                </article>
              );
            })}
          </div>
        ) : tab === "monthly" && monthlyPolicy ? (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {MONTHLY_CARDS.map((card) => {
                const limit = monthlyPolicy[card.monthlyKey];
                const used = policy?.monthly_used[card.key] ?? 0;
                const pending = policy?.monthly_pending[card.key] ?? 0;
                const percentage = progressPercent(used, limit);
                return (
                  <article
                    key={card.monthlyKey}
                    className="rounded-xl border border-gray-200 p-3.5 dark:border-gray-800"
                  >
                    <h4 className="text-xs font-medium text-gray-700 dark:text-gray-300">
                      {card.title}
                    </h4>
                    <p className="mt-2 text-sm font-semibold text-gray-900 dark:text-white">
                      {formatDays(limit)}
                      <span className="ml-1.5 text-xs font-normal text-gray-500 dark:text-gray-400">
                        days
                      </span>
                    </p>
                    <div
                      className="mt-3 h-2 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800"
                      role="progressbar"
                      aria-label={`${card.title} used this month`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={percentage}
                      aria-valuetext={`${formatDays(used)} of ${formatDays(limit)} days used this month`}
                    >
                      <div
                        className="h-full rounded-full bg-brand-500 transition-all"
                        style={{ width: `${percentage}%` }}
                      />
                    </div>
                    <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                      Used {formatDays(used)} of {formatDays(limit)} days this month
                      {pending > 0 ? ` · ${formatDays(pending)} pending` : ""}
                    </p>
                  </article>
                );
              })}
            </div>

            <section className="rounded-xl border border-gray-200 p-5 dark:border-gray-800">
              <div className="mb-3 flex items-center gap-2">
                <h4 className="text-sm font-semibold text-gray-800 dark:text-white/90">
                  Paid holidays in {periodTitle}
                </h4>
                <span className="rounded-full bg-success-50 px-2.5 py-0.5 text-xs font-semibold text-success-700 dark:bg-success-500/15 dark:text-success-300">
                  {monthlyPolicy.holidays.length}
                </span>
              </div>
              {monthlyPolicy.holidays.length ? (
                <div className="divide-y divide-gray-100 rounded-xl border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
                  {monthlyPolicy.holidays.map((holiday) => (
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
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-gray-300 p-5 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
                  No paid holidays in this month yet.
                </div>
              )}
            </section>
          </div>
        ) : null}
      </div>
    </div>
  );
}
