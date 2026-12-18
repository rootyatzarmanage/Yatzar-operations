import { useEffect, useState } from "react";
import { Activity, Search } from "lucide-react";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import PageMeta from "@/components/common/PageMeta";
import { listActivityLogs, type ActivityLog } from "@/api/activityLogs";
import { getVisiblePageNumbers } from "@/utils/pagination";

const inputClass = "h-10 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700 outline-none focus:border-brand-300 focus:ring-2 focus:ring-brand-500/10 dark:border-gray-800 dark:bg-gray-dark dark:text-gray-200";

function formatAuditValue(value: unknown) {
  if (value === null || value === undefined) return "null";
  if (value === "") return '""';
  if (typeof value === "string") return value;
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function formatFieldName(field: string) {
  const labels: Record<string, string> = {
    first_name: "First name", last_name: "Last name", email_opt_out: "Email opt out",
    mailing_zip: "Mailing pincode", mailing_building: "Mailing building",
    mailing_street: "Mailing street", other_zip: "Other pincode",
    other_building: "Other building", other_street: "Other street",
  };
  return labels[field] ?? field.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function displayFieldChange(values: { old?: unknown; new?: unknown }, action: string) {
  const hasOld = Object.hasOwn(values, "old");
  const hasNew = Object.hasOwn(values, "new");
  return {
    before: hasOld ? formatAuditValue(values.old) : action === "created" ? "null" : "Not recorded",
    after: hasNew ? formatAuditValue(values.new) : "Not recorded",
  };
}

function FieldChange({ field, values, action }: {
  field: string;
  values?: { old?: unknown; new?: unknown };
  action: string;
}) {
  const label = formatFieldName(field);
  const change = values ? displayFieldChange(values, action) : null;
  const valueClass = "mt-0.5 max-h-28 overflow-auto whitespace-pre-wrap break-words rounded bg-gray-50 px-1.5 py-1 text-gray-600 dark:bg-white/[0.03] dark:text-gray-300";
  return <div className="leading-4">
    <span className="font-semibold text-gray-700 dark:text-gray-200">{label}</span>
    {change && <div className="mt-0.5 space-y-0.5 break-words text-gray-500 dark:text-gray-400">
      <div><span className="font-medium text-gray-400 dark:text-gray-500">Before {label}</span><div className={valueClass}>{change.before}</div></div>
      <div><span className="font-medium text-brand-600 dark:text-brand-300">After {label}</span><div className={valueClass}>{change.after}</div></div>
    </div>}
  </div>;
}

export default function ActivityLogs() {
  const [items, setItems] = useState<ActivityLog[]>([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(25);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const pageNumbers = getVisiblePageNumbers(page, totalPages);
  const startIndex = (page - 1) * perPage;

  useEffect(() => {
    let active = true;
    setLoading(true);
    const timer = window.setTimeout(() => {
      void listActivityLogs(search, page, perPage).then((result) => {
        if (!active) return;
        setItems(result.items);
        setTotal(result.total);
        setError("");
      }).catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Unable to load activity logs.");
      }).finally(() => { if (active) setLoading(false); });
    }, 180);
    return () => { active = false; window.clearTimeout(timer); };
  }, [search, page, perPage]);

  return <>
    <PageMeta title="Activity Logs | Yatzar Operations" description="Review administrative activity across Yatzar Operations." />
    <PageBreadcrumb pageTitle="Activity Logs" />
    <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-gray-dark">
      <div className="flex flex-col gap-4 border-b border-gray-200 p-5 sm:flex-row sm:items-center sm:justify-between dark:border-gray-800">
        <div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300"><Activity size={20} className="text-brand-500"/></span><div><h2 className="text-base font-semibold text-gray-800 dark:text-white/90">Activity Logs</h2><p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Audit history across workspaces and modules.</p></div></div>
        <div className="relative w-full sm:w-80"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"/><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search user, module, action, or record" className={`${inputClass} w-full pl-9`}/></div>
      </div>
      {error && <div role="alert" className="m-5 rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300">{error}</div>}
      <div className="flex items-center justify-between gap-3 p-4 sm:p-5"><label className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">Show<select value={perPage} onChange={(event) => { setPerPage(Number(event.target.value)); setPage(1); }} className={inputClass}>{[10, 25, 50, 100].map((size) => <option key={size} value={size}>{size}</option>)}</select>entries</label><span className="text-sm text-gray-500 dark:text-gray-400">{total} total events</span></div>
      <div className="custom-scrollbar overflow-x-auto">
        <table className="w-full min-w-[950px] text-left">
          <thead className="border-y border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-white/[0.02]"><tr>{["Time", "User", "Workspace", "Module", "Action", "Activity", "Changes"].map((heading) => <th key={heading} className="px-4 py-3 text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">{heading}</th>)}</tr></thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
            {loading ? <tr><td colSpan={7} className="px-4 py-12 text-center text-sm text-gray-500">Loading activity logs…</td></tr> : items.length ? items.map((item) => <tr key={item.id} className="align-top hover:bg-gray-50/70 dark:hover:bg-white/[0.02]">
              <td className="whitespace-nowrap px-4 py-4 text-xs text-gray-500 dark:text-gray-400">{new Date(item.event_at).toLocaleString()}</td>
              <td className="px-4 py-4 text-sm font-medium text-gray-800 dark:text-gray-200">{item.actor_name}</td>
              <td className="px-4 py-4 text-sm text-gray-600 dark:text-gray-300">{item.workspace_name || "—"}</td>
              <td className="px-4 py-4 text-sm text-gray-600 dark:text-gray-300">{item.menu_name}</td>
              <td className="px-4 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${item.outcome === "success" ? "bg-success-50 text-success-700 dark:bg-success-500/10 dark:text-success-300" : "bg-error-50 text-error-700 dark:bg-error-500/10 dark:text-error-300"}`}>{item.action}</span></td>
              <td className="max-w-sm px-4 py-4 text-sm text-gray-700 dark:text-gray-300">{item.summary}{item.entity_label && <span className="mt-1 block truncate text-xs text-gray-400">{item.entity_type.replace(/s$/, "")}</span>}</td>
              <td className="max-w-sm px-4 py-3 text-xs text-gray-600 dark:text-gray-300">{item.changed_fields.length ? <div className="space-y-1.5">{item.changed_fields.slice(0, 3).map((field) => {
                const values = item.changed_values?.[field];
                return <FieldChange key={field} field={field} values={values} action={item.action} />;
              })}{item.changed_fields.length > 3 && <details className="pt-0.5">
                <summary className="w-fit cursor-pointer select-none font-medium text-brand-600 hover:text-brand-700 dark:text-brand-300">+{item.changed_fields.length - 3} more changes</summary>
                <div className="mt-2 space-y-1.5">{item.changed_fields.slice(3).map((field) => {
                  const values = item.changed_values?.[field];
                  return <FieldChange key={field} field={field} values={values} action={item.action} />;
                })}</div>
              </details>}</div> : <span className="text-gray-400">No field changes recorded</span>}</td>
            </tr>) : <tr><td colSpan={7} className="px-4 py-14 text-center text-sm text-gray-500">No activity logs found.</td></tr>}
          </tbody>
        </table>
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 px-5 py-4 dark:border-gray-800">
        <span className="text-sm text-gray-500 dark:text-gray-400">
          Showing {total ? startIndex + 1 : 0} to {Math.min(startIndex + perPage, total)} of {total}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={page === 1 || loading} onClick={() => setPage((current) => Math.max(1, current - 1))} className="h-9 rounded-lg border border-gray-200 px-3 text-sm text-gray-600 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-800 dark:text-gray-300">Previous</button>
          {pageNumbers.map((pageNumber) => (
            <button key={pageNumber} type="button" disabled={loading} onClick={() => setPage(pageNumber)} aria-current={page === pageNumber ? "page" : undefined} className={`size-9 rounded-lg border text-sm font-medium disabled:cursor-not-allowed ${page === pageNumber ? "border-brand-500 bg-brand-500 text-white" : "border-gray-200 text-gray-600 dark:border-gray-800 dark:text-gray-300"}`}>
              {pageNumber}
            </button>
          ))}
          <button type="button" disabled={page === totalPages || loading} onClick={() => setPage((current) => Math.min(totalPages, current + 1))} className="h-9 rounded-lg border border-gray-200 px-3 text-sm text-gray-600 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-800 dark:text-gray-300">Next</button>
        </div>
      </footer>
    </section>
  </>;
}
