import Chart from "react-apexcharts";
import type { ApexOptions } from "apexcharts";
import { BarChart3, ChartNoAxesColumn, ChartSpline, ChartPie, List, AreaChart, Columns3, MapPinned } from "lucide-react";
import { useMemo, useState } from "react";
import { useTheme } from "@/context/ThemeContext";

export type ChartField<T> = { label: string; get: (record: T) => unknown };
export type RecordChartType = "pie" | "bar" | "column" | "area" | "line";
const chartTypes: { id: RecordChartType; label: string; icon: typeof ChartPie }[] = [
  { id: "pie", label: "Pie chart", icon: ChartPie },
  { id: "bar", label: "Bar chart", icon: BarChart3 },
  { id: "column", label: "Column chart", icon: ChartNoAxesColumn },
  { id: "area", label: "Area chart", icon: AreaChart },
  { id: "line", label: "Line chart", icon: ChartSpline },
];

export function RecordViewSwitch({
  value,
  onChange,
  kanban = false,
  withMap = false,
}: {
  value: "list" | "chart" | "kanban" | "map";
  onChange: (value: "list" | "chart" | "kanban" | "map") => void;
  kanban?: boolean;
  withMap?: boolean;
}) {
  const options = [
    { id: "list" as const, label: "List", icon: List },
    ...(kanban ? [{ id: "kanban" as const, label: "Kanban", icon: Columns3 }] : []),
    { id: "chart" as const, label: "Chart", icon: BarChart3 },
    ...(withMap ? [{ id: "map" as const, label: "Map", icon: MapPinned }] : []),
  ];
  return (
    <div role="group" aria-label="Record view" className="inline-flex h-10 items-center rounded-lg border border-gray-200 bg-white p-1 dark:border-gray-800 dark:bg-transparent">
      {options.map(({ id, label, icon: Icon }) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}
          className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition ${value === id ? "bg-[#eaf8ff] text-[#00a6f4] dark:bg-[#00a6f4]/15 dark:text-[#42bdff]" : "text-gray-500 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-white/5"}`}>
          <Icon size={15} aria-hidden="true" />{label}
        </button>
      ))}
    </div>
  );
}

export default function RecordChartView<T>({ rows, fields, title = "Chart view" }: { rows: T[]; fields: ChartField<T>[]; title?: string }) {
  const [groupBy, setGroupBy] = useState("");
  const [chartType, setChartType] = useState<RecordChartType>("pie");
  const { theme } = useTheme();
  const usableFields = fields.length ? fields : [{ label: "Records", get: () => "All records" }];
  const selectedField = usableFields.find((field) => field.label === groupBy) ?? usableFields[0];
  const counts = useMemo(() => {
    const grouped = new Map<string, number>();
    rows.forEach((row) => {
      const raw = selectedField.get(row);
      const value = String(raw ?? "").trim();
      const parsedDate = raw instanceof Date ? raw : /^\d{4}-\d{2}-\d{2}/.test(value) ? new Date(value) : null;
      const label = parsedDate && !Number.isNaN(parsedDate.getTime())
        ? parsedDate.toLocaleDateString(undefined, { month: "short", year: "numeric" })
        : value || "None";
      grouped.set(label, (grouped.get(label) ?? 0) + 1);
    });
    return [...grouped.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20);
  }, [rows, selectedField]);
  const isPie = chartType === "pie";
  const isDark = theme === "dark";
  const lineColor = isDark ? "#42bdff" : "#0077b6";
  const options: ApexOptions = {
    chart: { type: chartType === "column" ? "bar" : chartType, toolbar: { show: false }, fontFamily: "inherit", foreColor: isDark ? "#98a2b3" : "#667085", background: isDark ? "#101828" : "#ffffff" },
    theme: { mode: theme },
    labels: counts.map(([label]) => label),
    xaxis: { categories: counts.map(([label]) => label), labels: { rotate: -30, trim: true } },
    yaxis: { min: 0, forceNiceScale: true, title: { text: "Records" } },
    plotOptions: { bar: { horizontal: chartType === "bar", borderRadius: 4, columnWidth: "52%" } },
    dataLabels: { enabled: isPie },
    legend: { position: isPie ? "bottom" : "top", horizontalAlign: "left" },
    stroke: { curve: "smooth", width: chartType === "line" ? 3 : 2, ...(chartType === "line" ? { colors: [lineColor] } : {}) },
    markers: { size: chartType === "line" ? 4 : 0, strokeColors: lineColor, hover: { sizeOffset: 2 } },
    fill: { opacity: chartType === "area" ? 0.3 : 1 },
    colors: chartType === "line" ? [lineColor] : ["#59d4d1", "#60a5fa", "#fbbf24", "#f87171", "#a78bfa", "#34d399", "#fb923c", "#38bdf8"],
    grid: { borderColor: isDark ? "#303030" : "#e5e7eb" },
    tooltip: { y: { formatter: (value) => `${value} record${value === 1 ? "" : "s"}` } },
    noData: { text: "No records match the current filters" },
  };
  const series = isPie ? counts.map(([, count]) => count) : [{ name: "Records", data: counts.map(([, count]) => count) }];
  return (
    <section className="border-t border-gray-200 p-4 sm:p-5 dark:border-gray-800" aria-label={title}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div><h4 className="text-sm font-semibold text-gray-800 dark:text-white/90">{title}</h4><p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Group the filtered records by a field from this table.</p></div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">Group by
            <select value={selectedField.label} onChange={(event) => setGroupBy(event.target.value)} className="h-10 max-w-52 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700 dark:border-gray-800 dark:bg-gray-dark dark:text-gray-200">
              {usableFields.map((field) => <option key={field.label} value={field.label}>{field.label}</option>)}
            </select>
          </label>
        </div>
      </div>
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Chart type">
        {chartTypes.map(({ id, label, icon: Icon }) => <button key={id} type="button" aria-pressed={chartType === id} onClick={() => setChartType(id)} title={label}
          className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-sm transition ${chartType === id ? "border-[#00a6f4] bg-[#eaf8ff] text-[#00a6f4] dark:border-[#00a6f4] dark:bg-[#00a6f4]/15 dark:text-[#42bdff]" : "border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-gray-800 dark:text-gray-300 dark:hover:bg-white/5"}`}>
          <Icon size={15} aria-hidden="true" />{label}
        </button>)}
      </div>
      <div className="rounded-xl border border-gray-100 bg-white p-3 dark:border-gray-800 dark:bg-gray-dark">
        {counts.length ? <Chart options={options} series={series} type={chartType === "column" ? "bar" : chartType} height={360} /> : <p className="py-20 text-center text-sm text-gray-500 dark:text-gray-400">No records match the current filters.</p>}
      </div>
      <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">{rows.length} records · {counts.length} groups shown</p>
    </section>
  );
}
