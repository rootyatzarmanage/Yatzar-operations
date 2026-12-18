import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Filter } from "lucide-react";
import SearchableTagPicker from "@/components/records/SearchableTagPicker";

export type FilterOption = {
  value: string;
  label: string;
  color?: string;
};

export type FilterField = {
  id: string;
  label: string;
  value: string | string[];
  options?: FilterOption[];
  type?: "date" | "select" | "tags";
  min?: string;
  max?: string;
};

type FilterMenuProps = {
  fields: FilterField[];
  onChange: (id: string, value: string | string[]) => void;
  onClear: () => void;
};

export function FilterMenu({ fields, onChange, onClear }: FilterMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const dialogId = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const activeCount = fields.filter((field) => Array.isArray(field.value) ? field.value.length > 0 : field.value !== "").length;
  useEffect(() => {
    if (!isOpen) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setIsOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, [isOpen]);

  if (!fields.length) return null;

  return (
    <div ref={rootRef} className={`relative ${isOpen ? "z-[10000]" : ""}`}>
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={dialogId}
        onClick={() => setIsOpen((open) => !open)}
        className="flex h-10 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:bg-transparent dark:text-gray-300 dark:hover:bg-white/5"
      >
        <Filter size={15} aria-hidden="true" />
        Filter
        {activeCount > 0 && <span className="rounded-full bg-brand-50 px-1.5 py-0.5 text-xs text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">{activeCount}</span>}
      </button>
      {isOpen && (
        <div id={dialogId} role="dialog" aria-label="Filter records" className="absolute end-0 top-12 z-[10000] w-64 space-y-3 rounded-xl border border-gray-200 bg-white p-4 shadow-theme-lg dark:border-gray-800 dark:bg-gray-dark">
          {fields.map((field) => (
            <div key={field.id}>
              <label htmlFor={`${dialogId}-filter-${field.id}`} className="mb-1 block text-xs text-gray-500 dark:text-gray-400">{field.label}</label>
              {field.type === "tags" ? (
                <SearchableTagPicker
                  options={(field.options ?? []).map((option) => ({ id: option.value, name: option.label, color: option.color }))}
                  value={Array.isArray(field.value) ? field.value : field.value ? [field.value] : []}
                  onChange={(value) => onChange(field.id, value)}
                  multiple
                  showCheckboxes
                  showSelectAll
                  label={field.label.toLowerCase()}
                />
              ) : field.type === "date" ? (
                <input
                  id={`${dialogId}-filter-${field.id}`}
                  type="date"
                  value={field.value}
                  min={field.min}
                  max={field.max}
                  onChange={(event) => onChange(field.id, event.target.value)}
                  className="h-9 w-full rounded-lg border border-gray-200 bg-transparent px-2 text-sm text-gray-700 dark:border-gray-700 dark:text-gray-300"
                />
              ) : (
                <select
                  id={`${dialogId}-filter-${field.id}`}
                  value={field.value}
                  onChange={(event) => onChange(field.id, event.target.value)}
                  className="h-9 w-full rounded-lg border border-gray-200 bg-transparent px-2 text-sm text-gray-700 dark:border-gray-700 dark:bg-gray-dark dark:text-gray-300"
                >
                  <option value="">All</option>
                  {(field.options ?? []).map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              )}
            </div>
          ))}
          <div className="flex gap-2">
            <button type="button" onClick={onClear} className="flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5">
              Clear filters
            </button>
            <button type="button" onClick={() => setIsOpen(false)} className="flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5">
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

type SortDirection = "asc" | "desc";

type SortableTableHeaderProps = {
  children: ReactNode;
  className: string;
  direction?: SortDirection;
  onSort: () => void;
};

export function SortableTableHeader({
  children,
  className,
  direction,
  onSort,
}: SortableTableHeaderProps) {
  return (
    <th scope="col" aria-sort={direction === "asc" ? "ascending" : direction === "desc" ? "descending" : "none"} className={className}>
      <button type="button" onClick={onSort} className="inline-flex items-center gap-1.5 text-start hover:text-brand-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 dark:hover:text-brand-400">
        {children}
        {direction === "asc"
          ? <ArrowUp size={14} aria-hidden="true" />
          : direction === "desc"
            ? <ArrowDown size={14} aria-hidden="true" />
            : <ArrowUpDown size={14} className="text-gray-400 dark:text-gray-500" aria-hidden="true" />}
      </button>
    </th>
  );
}
