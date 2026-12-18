import { Check, SlidersHorizontal, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

type ColumnOption = { id: string; label: string };

function readVisibleColumns(storageKey: string, columns: ColumnOption[]): string[] {
  const allIds = columns.map((column) => column.id);
  try {
    const stored = window.localStorage.getItem(storageKey);
    if (stored) {
      const parsed: unknown = JSON.parse(stored);
      if (Array.isArray(parsed)) {
        const selected = parsed.filter((id): id is string => typeof id === "string" && allIds.includes(id));
        return [...new Set([...selected, ...allIds.filter((id) => !parsed.includes(id))])];
      }
    }
  } catch {
    // Use the default columns when storage is unavailable or malformed.
  }
  return allIds;
}

export function usePersistentVisibleColumns(storageKey: string, columns: ColumnOption[]) {
  const columnIds = columns.map((column) => column.id);
  const columnIdsKey = columnIds.join("\u0000");
  const [savedState, setSavedState] = useState(() => ({
    storageKey,
    ids: readVisibleColumns(storageKey, columns),
  }));

  useEffect(() => {
    setSavedState({ storageKey, ids: readVisibleColumns(storageKey, columns) });
  }, [storageKey, columnIdsKey]);

  const visibleColumns = savedState.storageKey === storageKey
    ? savedState.ids
    : readVisibleColumns(storageKey, columns);

  const saveVisibleColumns = (ids: string[]) => {
    const validIds = ids.filter((id) => columnIds.includes(id));
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(validIds));
    } catch {
      // Keep the selection for this page session even if storage is unavailable.
    }
    setSavedState({ storageKey, ids: validIds });
  };

  return { visibleColumns, saveVisibleColumns };
}

type ManageColumnsProps = {
  columns: ColumnOption[];
  visibleColumns: string[];
  onSave: (ids: string[]) => void;
};

export default function ManageColumns({ columns, visibleColumns, onSave }: ManageColumnsProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string[]>(visibleColumns);
  const [search, setSearch] = useState("");
  const filteredColumns = useMemo(
    () => columns.filter((column) => column.label.toLowerCase().includes(search.trim().toLowerCase())),
    [columns, search],
  );

  useEffect(() => {
    if (open) {
      setDraft(visibleColumns);
      setSearch("");
    }
  }, [open, visibleColumns]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Manage columns"
        title="Manage columns"
        className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600 shadow-theme-xs transition hover:bg-gray-50 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 dark:border-gray-800 dark:bg-gray-dark dark:text-gray-300 dark:hover:bg-white/5"
      >
        <SlidersHorizontal size={17} />
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[100000] flex items-center justify-center bg-gray-900/45 p-4"
          onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="manage-columns-title"
            className="flex max-h-[min(80vh,700px)] w-full max-w-md flex-col overflow-hidden rounded-xl bg-white shadow-theme-lg dark:bg-gray-dark"
          >
            <header className="flex items-center justify-between border-b border-gray-200 px-6 py-5 dark:border-gray-800">
              <h2 id="manage-columns-title" className="text-lg font-semibold text-gray-800 dark:text-white/90">Manage Columns</h2>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close manage columns" className="rounded-md p-1.5 text-gray-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/15 dark:hover:text-red-300">
                <X size={18} />
              </button>
            </header>
            <div className="relative border-b border-gray-200 px-6 py-4 dark:border-gray-800">
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search columns"
                aria-label="Search columns"
                className="h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-800 outline-none focus:border-brand-300 focus:ring-2 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
              />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-2">
              {filteredColumns.map((column) => {
                const checked = draft.includes(column.id);
                return (
                  <label key={column.id} className="flex cursor-pointer items-center gap-2 border-b border-gray-100 py-2.5 text-sm text-gray-700 last:border-0 hover:text-gray-950 dark:border-gray-800 dark:text-gray-300 dark:hover:text-white">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => setDraft((current) => checked ? current.filter((id) => id !== column.id) : [...current, column.id])}
                      className="size-4 rounded accent-brand-500"
                    />
                    {column.label}
                  </label>
                );
              })}
              {filteredColumns.length === 0 && <p className="py-6 text-center text-sm text-gray-500">No columns match “{search}”.</p>}
            </div>
            <footer className="flex justify-end gap-2 border-t border-gray-200 px-6 py-4 dark:border-gray-800">
              <button type="button" onClick={() => setOpen(false)} className="h-10 rounded-lg border border-gray-200 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5">Cancel</button>
              <button type="button" onClick={() => { onSave(draft); setOpen(false); }} className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white hover:bg-brand-600">
                <Check size={15} /> Save
              </button>
            </footer>
          </section>
        </div>
      )}
    </>
  );
}
