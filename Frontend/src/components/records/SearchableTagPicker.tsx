import { Check, ChevronDown, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

export type TagPickerOption = { id: string; name: string; color?: string };

export default function SearchableTagPicker({
  options, value, onChange, multiple = false, label = "tag", showCheckboxes = false, showSelectAll = false,
}: {
  options: TagPickerOption[];
  value: string[];
  onChange: (ids: string[]) => void;
  multiple?: boolean;
  label?: string;
  showCheckboxes?: boolean;
  showSelectAll?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const rootRef = useRef<HTMLDivElement | null>(null);
  const selected = useMemo(() => options.filter((option) => value.includes(option.id)), [options, value]);
  const filtered = options.filter((option) => option.name.toLowerCase().includes(search.trim().toLowerCase()));
  useEffect(() => {
    if (!open) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, [open]);
  const toggle = (id: string) => {
    if (!multiple) {
      onChange(value.includes(id) ? [] : [id]);
      setSearch("");
      setOpen(false);
      return;
    }
    onChange(value.includes(id) ? value.filter((current) => current !== id) : [...value, id]);
  };

  return <div ref={rootRef} className={`relative ${open ? "z-[10001]" : ""}`}>
    <button type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((current) => !current)} className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-2 text-left text-sm text-gray-700 outline-none transition focus:border-brand-300 focus:bg-white focus:ring-2 focus:ring-brand-500/10 dark:border-gray-800 dark:bg-gray-dark dark:text-white/90">
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
        {selected.length ? selected.map((option) => <span key={option.id} className="inline-flex max-w-full items-center truncate rounded-full border px-2 py-0.5 text-xs font-medium" style={option.color ? { color: option.color, backgroundColor: `${option.color}1A`, borderColor: `${option.color}55` } : undefined}>{option.name}</span>) : <span className="text-gray-400">No tag</span>}
      </span><ChevronDown size={16} className="shrink-0 text-gray-500" />
    </button>
    {open && <div className="absolute z-[10002] mt-1 w-full overflow-hidden rounded-lg border border-gray-200 bg-white shadow-lg dark:border-gray-700 dark:bg-gray-dark">
      <div className="border-b border-gray-200 p-2 dark:border-gray-700"><div className="flex items-center gap-2 rounded-md border border-gray-200 px-2.5 dark:border-gray-700"><Search size={15} className="shrink-0 text-gray-400" /><input autoFocus value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") setOpen(false); }} placeholder="Search tags..." aria-label="Search tags" className="h-9 min-w-0 flex-1 bg-transparent text-sm text-gray-700 outline-none placeholder:text-gray-400 dark:text-gray-200" /></div>
        {multiple && showSelectAll && <div className="mt-2 flex items-center justify-between gap-2 px-1 text-xs"><button type="button" disabled={!filtered.length} onClick={() => onChange([...new Set([...value, ...filtered.map((option) => option.id)])])} className="font-medium text-brand-600 hover:text-brand-700 disabled:opacity-40 dark:text-brand-300">{search.trim() ? "Select matching tags" : "Select all tags"}</button><button type="button" disabled={!value.length} onClick={() => onChange([])} className="text-gray-500 hover:text-gray-700 disabled:opacity-40 dark:text-gray-400 dark:hover:text-gray-200">Clear all</button></div>}
      </div>
      <div role="listbox" aria-label={`Choose ${label}${multiple ? "s" : ""}`} aria-multiselectable={multiple} className="max-h-52 overflow-y-auto p-1">
        {!multiple && <button type="button" role="option" aria-selected={!value.length} onClick={() => { onChange([]); setOpen(false); setSearch(""); }} className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm text-gray-700 hover:bg-brand-50 dark:text-gray-200 dark:hover:bg-white/5">No tag{!value.length && <Check size={15} />}</button>}
        {filtered.map((option) => <button key={option.id} type="button" role="option" aria-selected={value.includes(option.id)} onClick={() => toggle(option.id)} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-gray-700 hover:bg-brand-50 dark:text-gray-200 dark:hover:bg-white/5">
          {showCheckboxes && <span aria-hidden="true" className={`grid size-4 shrink-0 place-items-center rounded border ${value.includes(option.id) ? "border-brand-500 bg-brand-500 text-white" : "border-gray-300 dark:border-gray-600"}`}>{value.includes(option.id) && <Check size={12} />}</span>}
          <span className="min-w-0 flex-1"><span className="inline-flex max-w-full truncate rounded-full border px-2 py-0.5 text-xs font-medium" style={option.color ? { color: option.color, backgroundColor: `${option.color}1A`, borderColor: `${option.color}55` } : undefined}>{option.name}</span></span>
          {!showCheckboxes && value.includes(option.id) && <Check size={15} className="text-brand-500" />}
        </button>)}
        {!filtered.length && <p className="px-3 py-2 text-sm text-gray-500">No matching tags.</p>}
      </div>
    </div>}
  </div>;
}
