const months = Array.from({ length: 12 }, (_, index) =>
  new Date(2000, index, 1).toLocaleDateString("en-US", { month: "long" }),
);
const firstYear = 1900;
const lastYear = 2100;
const selectClass = "h-10 rounded-lg border border-gray-200 bg-white px-2 text-sm text-gray-700 outline-none focus:border-brand-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200";

export default function CalendarMonthYear({ date, onChange }: {
  date: Date;
  onChange: (date: Date, changed: "month" | "year") => void;
}) {
  const year = date.getFullYear();
  const month = date.getMonth();
  const start = Math.min(firstYear, year);
  const end = Math.max(lastYear, year);
  const choose = (nextYear: number, nextMonth: number, changed: "month" | "year") => {
    const next = new Date(date);
    next.setFullYear(nextYear, nextMonth, 1);
    const endOfMonth = new Date(next);
    endOfMonth.setMonth(nextMonth + 1, 0);
    next.setDate(Math.min(date.getDate(), endOfMonth.getDate()));
    onChange(next, changed);
  };

  return <div className="inline-flex flex-wrap items-center gap-2">
    <select aria-label="Calendar month" value={month} className={selectClass}
      onChange={(event) => choose(year, Number(event.target.value), "month")}>
      {months.map((name, index) => <option key={name} value={index}>{name}</option>)}
    </select>
    <select aria-label="Calendar year" value={year} className={selectClass}
      onChange={(event) => choose(Number(event.target.value), month, "year")}>
      {Array.from({ length: end - start + 1 }, (_, index) => end - index)
        .map((value) => <option key={value} value={value}>{value}</option>)}
    </select>
  </div>;
}
