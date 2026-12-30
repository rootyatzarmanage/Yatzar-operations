import { useEffect, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import {
  getEmployeeLeavePolicy,
  type EmployeeLeavePolicy,
} from "@/api/attendance";

import { casualDaysRemaining, earnedLeaveAllowance, earnedLeaveRemaining, formatLeaveDays, leaveLabels, paidLeaveAllowances } from "@/components/attendance/leaveTypes";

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

function formatDays(value: number) {
  return Number.isInteger(value) ? `${value}` : value.toFixed(1);
}

function progressPercent(used: number, total: number) {
  if (total <= 0) return 0;
  return Math.max(0, Math.min(100, (used / total) * 100));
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
  const casualRemaining = policy ? casualDaysRemaining(policy) : 0;

  const periodTitle = tab === "yearly" ? String(year) : `${MONTHS[month - 1]} ${year}`;
  const balanceCards = paidLeaveAllowances.filter((card) => card.key !== "sick" && policy?.eligible_leave_types.includes(card.key));
  const medicalCard = policy?.eligible_leave_types.includes("sick") ? (
    <article className="rounded-xl border border-gray-200 p-5 dark:border-gray-800">
      <h4 className="text-xs font-medium text-gray-700 dark:text-gray-300">{leaveLabels.sick}</h4>
      <p className="mt-2 text-sm font-semibold text-gray-900 dark:text-white">
        {formatLeaveDays(policy.medical_available_days)} available in {periodTitle}
      </p>
      <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
        One day accrues per month. Unused days carry into later months and years.
      </p>
    </article>
  ) : null;
  const unpaidUsed = (tab === "yearly" ? policy?.yearly_used.lwp : policy?.monthly_used.lwp) ?? 0;
  const unpaidPending = (tab === "yearly" ? policy?.yearly_pending.lwp : policy?.monthly_pending.lwp) ?? 0;
  const unpaidCard = (
    <article className="rounded-xl border border-gray-200 p-5 dark:border-gray-800">
      <h4 className="text-xs font-medium text-gray-700 dark:text-gray-300">{leaveLabels.lwp}</h4>
      <p className="mt-2 text-sm font-semibold text-gray-900 dark:text-white">
        {formatDays(unpaidUsed)} unpaid day(s)
      </p>
      <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
        Approved days reduce payroll{unpaidPending > 0 ? ` · ${formatDays(unpaidPending)} pending` : ""}.
      </p>
    </article>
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
              ? `Yearly allowances and monthly limits for ${year}. Pending requests are shown separately until approved.`
              : "Monthly limits and leave used in this period."}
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
            {unpaidCard}
            {medicalCard}
            {balanceCards.map((card) => {
              const total = card.key === "priv" && policy ? earnedLeaveAllowance(policy) : yearlyPolicy[card.annualKey];
              const used = policy?.yearly_used[card.key] ?? 0;
              const pending = policy?.yearly_pending[card.key] ?? 0;
              const remaining = card.key === "casual"
                ? casualRemaining
                : card.key === "priv" && policy
                  ? earnedLeaveRemaining(policy)
                  : Math.max(0, total - used);
              const percentage = progressPercent(used, total);
              return (
                <article
                  key={card.annualKey}
                  className="rounded-2xl border border-gray-200 p-5 dark:border-gray-800"
                >
                  <h4 className="text-xs font-medium text-gray-700 dark:text-gray-300">
                    {leaveLabels[card.key]}
                  </h4>
                  <p className="mt-2 text-sm font-semibold text-gray-900 dark:text-white">
                    {card.key === "casual" ? formatLeaveDays(remaining) : formatDays(remaining)}
                    <span className="ml-1.5 text-xs font-normal text-gray-500 dark:text-gray-400">
                      {card.key === "casual" ? `left in ${MONTHS[month - 1]}` : "left"}
                    </span>
                  </p>
                  <div
                    className="mt-4 h-2 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800"
                    role="progressbar"
                    aria-label={`${leaveLabels[card.key]} used`}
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
                    Used {formatDays(used)} of {formatDays(total)} days this year
                    {pending > 0 ? ` · ${formatDays(pending)} pending` : ""}
                  </p>
                  {card.key === "priv" && policy && (
                    <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                      {formatLeaveDays(policy.earned_leave_credit_days ?? 0)} from {year - 1} Casual Leave. Expires at the end of {year}.
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        ) : tab === "monthly" && monthlyPolicy ? (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {unpaidCard}
              {medicalCard}
              {balanceCards.map((card) => {
                const limit = card.key === "priv" && policy
                  ? Math.min(monthlyPolicy[card.monthlyKey], earnedLeaveAllowance(policy))
                  : monthlyPolicy[card.monthlyKey];
                const used = policy?.monthly_used[card.key] ?? 0;
                const pending = policy?.monthly_pending[card.key] ?? 0;
                const percentage = progressPercent(used, limit);
                return (
                  <article
                    key={card.monthlyKey}
                    className="rounded-xl border border-gray-200 p-3.5 dark:border-gray-800"
                  >
                    <h4 className="text-xs font-medium text-gray-700 dark:text-gray-300">
                      {leaveLabels[card.key]}
                    </h4>
                    <p className="mt-2 text-sm font-semibold text-gray-900 dark:text-white">
                      {card.key === "casual"
                        ? formatLeaveDays(casualRemaining)
                        : card.key === "priv" && policy ? formatLeaveDays(earnedLeaveRemaining(policy, true)) : formatLeaveDays(limit)}
                      {(card.key === "casual" || card.key === "priv") && (
                        <span className="ml-1.5 text-xs font-normal text-gray-500 dark:text-gray-400">left</span>
                      )}
                    </p>
                    <div
                      className="mt-3 h-2 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800"
                      role="progressbar"
                      aria-label={`${leaveLabels[card.key]} used this month`}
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
                      {card.key === "casual" ? " · Unused days become Earned Leave next year" : ""}
                    </p>
                  </article>
                );
              })}
            </div>

          </div>
        ) : null}
      </div>
    </div>
  );
}
