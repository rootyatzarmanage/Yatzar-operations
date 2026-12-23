import { ArrowDown, ArrowUp, Check, SlidersHorizontal, X } from "lucide-react";
import { useEffect, useState } from "react";

type ColumnOption = { id: string; label: string; defaultVisible?: boolean };
type ColumnLayout = { order: string[]; visible: string[] };

function readLayout(storageKey: string): Partial<ColumnLayout> {
  try {
    const stored = JSON.parse(window.localStorage.getItem(storageKey) ?? "null");
    // Older preferences stored only the visible IDs.
    if (Array.isArray(stored)) return { visible: stored };
    if (stored && Array.isArray(stored.order) && Array.isArray(stored.visible)) return stored;
  } catch {
    // Use the defaults when storage is unavailable or malformed.
  }
  return {};
}

export function usePersistentVisibleColumns(storageKey: string, columns: ColumnOption[]) {
  const [saved, setSaved] = useState(() => ({ storageKey, ...readLayout(storageKey) }));
  const preferences = saved.storageKey === storageKey ? saved : readLayout(storageKey);
  const ids = columns.map(({ id }) => id);
  const defaults = columns.filter(({ defaultVisible }) => defaultVisible !== false).map(({ id }) => id);
  const order = [...new Set([...(preferences.order ?? []), ...ids])].filter((id) => ids.includes(id));
  const layout = { order, visible: order.filter((id) => (preferences.visible ?? defaults).includes(id)) };

  const saveLayout = (next: ColumnLayout) => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Keep the selection for this page session.
    }
    setSaved({ storageKey, ...next });
  };

  return { layout, saveLayout };
}

type ManageColumnsProps = {
  columns: ColumnOption[];
  layout: ColumnLayout;
  onSave: (layout: ColumnLayout) => void;
};

export default function ManageColumns({ columns, layout, onSave }: ManageColumnsProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(layout);
  const [search, setSearch] = useState("");
  const byId = new Map(columns.map((column) => [column.id, column]));
  const filteredColumns = draft.order
    .map((id) => byId.get(id))
    .filter((column): column is ColumnOption => Boolean(column))
    .filter((column) => column.label.toLowerCase().includes(search.trim().toLowerCase()));

  const move = (id: string, targetId: string) => {
    setDraft((current) => {
      const order = [...current.order];
      const from = order.indexOf(id);
      const to = order.indexOf(targetId);
      if (from === -1 || to === -1) return current;
      [order[from], order[to]] = [order[to], order[from]];
      return { ...current, order };
    });
  };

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
        onClick={() => { setDraft(layout); setSearch(""); setOpen(true); }}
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
              {filteredColumns.map((column, index) => {
                const checked = draft.visible.includes(column.id);
                return (
                  <div key={column.id} className="flex items-center justify-between gap-2 border-b border-gray-100 py-2 text-sm text-gray-700 last:border-0 dark:border-gray-800 dark:text-gray-300">
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => setDraft((current) => ({
                          ...current,
                          visible: checked ? current.visible.filter((id) => id !== column.id) : [...current.visible, column.id],
                        }))}
                        className="size-4 shrink-0 rounded accent-brand-500"
                      />
                      {column.label}
                    </label>
                    <div className="flex shrink-0 gap-1">
                      {([-1, 1] as const).map((direction) => {
                        const target = filteredColumns[index + direction];
                        const Icon = direction === -1 ? ArrowUp : ArrowDown;
                        const label = `Move ${column.label} ${direction === -1 ? "up" : "down"}`;
                        return <button key={direction} type="button" aria-label={label} title={label}
                          disabled={!target} onClick={() => target && move(column.id, target.id)}
                          className="rounded p-1.5 hover:bg-gray-100 disabled:opacity-30 dark:hover:bg-white/10">
                          <Icon size={14} aria-hidden="true" />
                        </button>;
                      })}
                    </div>
                  </div>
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
