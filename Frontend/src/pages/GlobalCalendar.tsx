import { usePageQuery } from "@/hooks/usePageQuery";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { getGlobalCalendar, type CalendarOverviewItem } from "@/api/notifications";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import PageMeta from "@/components/common/PageMeta";
import CalendarMonthYear from "@/components/common/CalendarMonthYear";

const localDate = (value: Date) => `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;

export default function GlobalCalendar() {
  const [pageQuery, updatePageQuery] = usePageQuery();
  const monthParam = pageQuery.get("month");
  const [defaultMonth] = useState(() => new Date());
  const month = monthParam && /^\d{4}-(0[1-9]|1[0-2])$/.test(monthParam)
    ? new Date(`${monthParam}-01T12:00:00`) : defaultMonth;
  const [items, setItems] = useState<CalendarOverviewItem[]>([]);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const year = month.getFullYear();
  const monthNumber = month.getMonth();

  useEffect(() => {
    let active = true;
    setError("");
    setItems([]);
    const first = new Date(year, monthNumber, 1);
    const last = new Date(year, monthNumber + 1, 0);
    void getGlobalCalendar(localDate(first), localDate(last)).then((next) => {
      if (active) setItems(next);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Unable to load calendar.");
    });
    return () => { active = false; };
  }, [year, monthNumber]);

  const firstDay = new Date(year, monthNumber, 1);
  const daysInMonth = new Date(year, monthNumber + 1, 0).getDate();
  const gridStart = new Date(year, monthNumber, 1 - firstDay.getDay());
  const days = Array.from({ length: Math.ceil((firstDay.getDay() + daysInMonth) / 7) * 7 }, (_, index) => {
    const date = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + index);
    return { date: localDate(date), day: date.getDate(), currentMonth: date.getMonth() === monthNumber };
  });
  const grouped = new Map<string, CalendarOverviewItem[]>();
  for (const item of items) grouped.set(item.date, [...(grouped.get(item.date) ?? []), item]);

  return <>
    <PageMeta title="Calendar | Yatzar Operations" description="Workspace activity calendar" />
    <PageBreadcrumb pageTitle="Calendar" />
    <section className="rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-[#303030] dark:bg-[#000]">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 p-5 dark:border-[#303030]">
        <div><h2 className="text-lg font-semibold">Calendar</h2><p className="mt-1 text-sm text-gray-500">Workspaces and activity totals by date.</p></div>
        <CalendarMonthYear date={month} onChange={(value) => updatePageQuery({ month: localDate(value).slice(0, 7) })} />
      </header>
      {error && <p role="alert" className="p-4 text-sm text-red-600">{error}</p>}
      <div className="grid grid-cols-7 border-b border-gray-200 text-center text-xs font-medium uppercase text-gray-500 dark:border-[#303030] dark:text-gray-400">{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => <div key={day} className="p-3">{day}</div>)}</div>
      <div className="grid grid-cols-7">
        {days.map((day) => <div key={day.date} className={`min-h-28 border-b border-r border-gray-100 p-2 dark:border-[#303030] ${day.currentMonth ? "bg-white dark:bg-gray-dark" : "bg-gray-50/70 text-gray-400 dark:bg-white/[0.02]"}`}>
          <span className="mb-2 block text-right text-xs">{day.day}</span>
          <div className="space-y-1">{(grouped.get(day.date) ?? []).map((item) => {
            const total = item.task_count + item.meeting_count + item.call_count;
            return <button key={item.workspace_id} type="button" onClick={() => navigate(`/workspace/${item.workspace_id}/calendar?date=${item.date}`)} title={`${item.workspace_name} (${total})`} className="block w-full truncate rounded-md bg-blue-light-50 px-2 py-1 text-left text-[11px] text-blue-light-700 hover:bg-blue-light-100 dark:bg-blue-light-500/10 dark:text-blue-light-300">{item.workspace_name} ({total})</button>;
          })}</div>
        </div>)}
      </div>
      {!error && items.length === 0 && <p className="p-4 text-center text-sm text-gray-500">No activities this month.</p>}
    </section>
  </>;
}
