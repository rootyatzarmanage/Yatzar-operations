import { useCallback, useEffect, useMemo, useState } from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import PageMeta from "@/components/common/PageMeta";
import { listDeletedContactStage, restoreDeletedContacts, type Contact, type ContactStage } from "@/api/contacts";
import { listTags, type Tag } from "@/api/tags";
import TagBadge from "@/components/common/TagBadge";
import { useWorkspace } from "@/context/WorkspaceContext";
import { hasPermission, useAuth } from "@/context/AuthContext";
import { getVisiblePageNumbers } from "@/utils/pagination";
import { useAutoDismissMessage } from "@/hooks/useAutoDismissMessage";

const stageLabels: Record<ContactStage, string> = {
  contact: "Contact",
  lead: "Lead",
  customer: "Customer",
};

export default function Trash() {
  const { currentWorkspace } = useWorkspace();
  const { user } = useAuth();
  const availableStages = useMemo(() => ([
    ...(hasPermission(user, "Contacts", "delete") ? ["contact" as const] : []),
    ...(hasPermission(user, "Leads", "delete") ? ["lead" as const] : []),
    ...(hasPermission(user, "Customers", "delete") ? ["customer" as const] : []),
  ]), [user]);
  const [stage, setStage] = useState<ContactStage | "all">("all");
  const [records, setRecords] = useState<Contact[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [entriesPerPage, setEntriesPerPage] = useState(5);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useAutoDismissMessage(notice, setNotice);

  useEffect(() => {
    void listTags(true).then(setTags).catch(() => setTags([]));
  }, [currentWorkspace?.id]);

  const loadRecords = useCallback(async () => {
    if (!currentWorkspace?.id) return;
    setLoading(true);
    setError("");
    try {
      const stages = stage === "all" ? availableStages : availableStages.filter((item) => item === stage);
      const results = await Promise.all(stages.map((item) =>
        listDeletedContactStage(item, currentWorkspace.id),
      ));
      setRecords(results.flat());
      setSelectedIds([]);
      setPage(1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load deleted records.");
    } finally {
      setLoading(false);
    }
  }, [availableStages, currentWorkspace?.id, stage]);

  useEffect(() => { void loadRecords(); }, [loadRecords]);

  const restore = async (ids: string[]) => {
    if (!currentWorkspace?.id || !ids.length) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await restoreDeletedContacts(currentWorkspace.id, ids);
      setNotice(`${result.restored} ${result.restored === 1 ? "record" : "records"} restored.`);
      await loadRecords();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to restore the selected records.");
    } finally {
      setBusy(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(records.length / entriesPerPage));
  const currentPage = Math.min(page, totalPages);
  const pageNumbers = getVisiblePageNumbers(currentPage, totalPages);
  const startIndex = (currentPage - 1) * entriesPerPage;
  const visibleRecords = records.slice(startIndex, startIndex + entriesPerPage);
  const allSelected = visibleRecords.length > 0 && visibleRecords.every((record) => selectedIds.includes(record.id));
  const toggleAll = () => setSelectedIds((current) => {
    const visibleIds = visibleRecords.map((record) => record.id);
    return allSelected
      ? current.filter((id) => !visibleIds.includes(id))
      : [...new Set([...current, ...visibleIds])];
  });
  const toggle = (id: string) => setSelectedIds((current) =>
    current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
  );

  return <>
    <PageMeta title="Trash | Yatzar Operations" description="Restore deleted workspace records" />
    <PageBreadcrumb pageTitle="Trash" />
    <section className="w-full overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-gray-dark">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-200 p-5 dark:border-gray-800">
        <div>
          <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">Deleted Records</h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Restore deleted contacts, leads, and customers in this workspace.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="sr-only" htmlFor="trash-stage">Record type</label>
          <select id="trash-stage" value={stage} onChange={(event) => { setStage(event.target.value as ContactStage | "all"); setPage(1); }} className="h-10 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300">
            <option value="all">All available types</option>
            {availableStages.map((item) => <option key={item} value={item}>{stageLabels[item]}s</option>)}
          </select>
          <button type="button" disabled={!selectedIds.length || busy} onClick={() => void restore(selectedIds)} className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50">
            <RotateCcw size={16} /> Restore selected{selectedIds.length ? ` (${selectedIds.length})` : ""}
          </button>
        </div>
      </header>
      {error && <p role="alert" className="m-5 rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-600">{error}</p>}
      {notice && <p role="status" className="m-5 rounded-lg border border-success-200 bg-success-50 px-4 py-3 text-sm text-success-600">{notice}</p>}
      <div className="flex items-center border-b border-gray-200 px-5 py-4 dark:border-gray-800">
        <label className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
          Show
          <select
            value={entriesPerPage}
            onChange={(event) => { setEntriesPerPage(Number(event.target.value)); setPage(1); }}
            className="h-9 rounded-lg border border-gray-200 bg-transparent px-2 text-sm text-gray-700 dark:border-[#303030] dark:bg-[#1f1f1f] dark:text-gray-300"
          >
            {[5, 10, 25, 50].map((size) => <option key={size} value={size}>{size}</option>)}
          </select>
          entries
        </label>
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-800">
          <thead className="bg-gray-50 dark:bg-white/[0.03]"><tr>
            <th className="w-12 px-5 py-3 text-start"><input aria-label="Select all deleted records on this page" type="checkbox" checked={allSelected} onChange={toggleAll} disabled={!visibleRecords.length || loading} className="h-4 w-4 rounded border-gray-300 text-brand-500 focus:ring-brand-500" /></th>
            {["Type", "Name", "Tags", "Company", "Email", "Last updated"].map((label) => <th key={label} className="px-5 py-3 text-start text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">{label}</th>)}
            <th className="px-5 py-3 text-end text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">Action</th>
          </tr></thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
            {visibleRecords.map((record) => <tr key={record.id}>
              <td className="px-5 py-3"><input aria-label={`Select ${record.first_name ?? "deleted record"}`} type="checkbox" checked={selectedIds.includes(record.id)} onChange={() => toggle(record.id)} className="h-4 w-4 rounded border-gray-300 text-brand-500 focus:ring-brand-500" /></td>
              <td className="px-5 py-3 text-sm text-gray-600 dark:text-gray-300">{stageLabels[record.stage]}</td>
              <td className="px-5 py-3 text-sm font-medium text-gray-800 dark:text-white/90">{[record.first_name, record.last_name].filter(Boolean).join(" ") || "—"}</td>
              <td className="px-5 py-3"><div className="flex max-w-64 flex-wrap gap-1.5">{record.tag_ids?.map((id) => tags.find((tag) => tag.id === id)).filter((tag): tag is Tag => Boolean(tag)).map((tag) => <TagBadge key={tag.id} name={tag.name} color={tag.color} size="sm" />)}{!record.tag_ids?.some((id) => tags.some((tag) => tag.id === id)) && <span className="text-sm text-gray-400">—</span>}</div></td>
              <td className="px-5 py-3 text-sm text-gray-600 dark:text-gray-300">{record.company || "—"}</td>
              <td className="px-5 py-3 text-sm text-gray-600 dark:text-gray-300">{record.email || "—"}</td>
              <td className="px-5 py-3 text-sm text-gray-600 dark:text-gray-300">{record.updated_at ? new Date(record.updated_at).toLocaleString() : "—"}</td>
              <td className="px-5 py-3 text-end"><button type="button" disabled={busy} onClick={() => void restore([record.id])} className="inline-flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"><RotateCcw size={15} /> Restore</button></td>
            </tr>)}
            {!loading && records.length === 0 && <tr><td colSpan={8} className="px-5 py-12 text-center text-sm text-gray-500 dark:text-gray-400"><Trash2 className="mx-auto mb-2 text-gray-400" size={22} />No deleted records found.</td></tr>}
            {loading && <tr><td colSpan={8} className="px-5 py-12 text-center text-sm text-gray-500 dark:text-gray-400">Loading deleted records…</td></tr>}
          </tbody>
        </table>
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 px-5 py-4 dark:border-gray-800">
        <span className="text-sm text-gray-500 dark:text-gray-400">
          Showing {records.length ? startIndex + 1 : 0} to {Math.min(startIndex + entriesPerPage, records.length)} of {records.length}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)} className="h-9 rounded-lg border border-gray-200 px-3 text-sm text-gray-600 disabled:opacity-40 dark:border-gray-800 dark:text-gray-300">Previous</button>
          {pageNumbers.map((pageNumber) => (
            <button key={pageNumber} type="button" onClick={() => setPage(pageNumber)} aria-current={currentPage === pageNumber ? "page" : undefined} className={`size-9 rounded-lg border text-sm ${currentPage === pageNumber ? "border-brand-500 bg-brand-500 text-white" : "border-gray-200 text-gray-600 dark:border-gray-800 dark:text-gray-300"}`}>
              {pageNumber}
            </button>
          ))}
          <button type="button" disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)} className="h-9 rounded-lg border border-gray-200 px-3 text-sm text-gray-600 disabled:opacity-40 dark:border-gray-800 dark:text-gray-300">Next</button>
        </div>
      </footer>
    </section>
  </>;
}
