import { useAutoDismissMessage } from "@/hooks/useAutoDismissMessage";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Settings2, Trash2 } from "lucide-react";
import type { ColumnGroup, ColumnType, ColumnValues, InventoryColumn, InventoryColumns as ColumnSettings, OrderOptionTitles, Rate } from "@/api/inventory";
import { Field, Flag, InventoryMessage, NumberField, TextField, buttonClass, inputClass, inventoryCard, pricingTableClass, primaryClass } from "./InventoryFields";

const types: Record<ColumnType, string> = { text: "Text", number: "Number", percent: "Percent", yesno: "Yes / No", date: "Date", status: "Status" };
const orderOptionGroups = new Set<ColumnGroup>(["rate", "vol", "plans", "years", "optional"]);
function compatibleTypes(group: ColumnGroup, key: string, type: ColumnType): ColumnType[] {
  if (key.startsWith("custom_")) return Object.keys(types) as ColumnType[];
  if (!orderOptionGroups.has(group)) return [type];
  if (type === "number" || type === "percent") return ["number", "percent"];
  if (type === "text" || type === "date") return ["text", "date"];
  return [type];
}
const columns = (values: [string, string, ColumnType][]): InventoryColumn[] => values.map(([key, label, type]) => ({ key, label, type }));
export const baseColumns: Record<ColumnGroup, InventoryColumn[]> = {
  products: columns([["name", "Product name", "text"], ["model", "Model / series", "text"], ["category", "Category", "text"], ["skus", "SKUs", "number"], ["q1", "Powered or configurable system", "yesno"], ["q2", "Moving, connecting, or multiple parts", "yesno"], ["formats", "Extra formats", "number"], ["active", "Status", "status"], ["description", "Description", "text"]]),
  rate: columns([["version", "Rate card version", "text"], ["date", "Effective date", "date"], ["tier_simple", "Simple tier (₹)", "number"], ["tier_standard", "Standard tier (₹)", "number"], ["tier_complex", "Complex tier (₹)", "number"], ["inclSku", "SKUs included", "number"], ["sku", "Extra SKU rate", "number"], ["existing", "Existing object rate", "number"], ["change", "Change request rate", "number"], ["batch", "Products per batch", "number"], ["validity", "Quote validity (days)", "number"], ["payDays", "Payment due (days)", "number"], ["gst", "GST (%)", "percent"], ["fmtPct", "Extra format surcharge (%)", "percent"], ["expressPct", "Express surcharge (%)", "percent"], ["renewCap", "Renewal cap (%)", "percent"]]),
  company: columns([["name", "Legal company name", "text"], ["addr", "Registered address", "text"], ["cin", "CIN", "text"], ["gstin", "GSTIN", "text"], ["pan", "PAN", "text"], ["email", "Document contact email", "text"], ["phone", "Phone", "text"], ["web", "Website", "text"], ["signatory", "Signatory", "text"], ["signTitle", "Signatory title", "text"], ["udyam", "Udyam number", "text"], ["sac", "SAC code", "text"], ["projectLead", "Project lead", "text"], ["lutArn", "LUT ARN", "text"], ["lutValidTo", "LUT valid to", "date"], ["bankHolder", "Bank account holder", "text"], ["bank", "Bank", "text"], ["branch", "Branch", "text"], ["account", "Account number", "text"], ["accType", "Account type", "text"], ["ifsc", "IFSC", "text"], ["micr", "MICR", "text"], ["swift", "SWIFT / BIC", "text"], ["bankAddress", "Bank address", "text"], ["intermediary", "Intermediary bank", "text"]]),
  plans: columns([["name", "Plan name", "text"], ["max", "Product limit", "number"], ["onb", "Onboarding (₹)", "number"], ["host", "Annual hosting (₹)", "number"], ["per", "Per-product hosting (₹)", "number"]]),
  years: columns([["years", "Years", "number"], ["discount", "Discount (%)", "percent"]]),
  vol: columns([["minimum", "Minimum products", "number"], ["discount", "Discount (%)", "percent"]]),
  optional: columns([["name", "Item", "text"], ["rate", "Rate (₹)", "number"], ["unit", "Unit", "text"]]),
};
export const columnsFor = (group: ColumnGroup, saved?: ColumnSettings) => saved?.[group] ?? baseColumns[group];
export function inventoryColumnLabel(saved: ColumnSettings | undefined, group: ColumnGroup, key: string, fallback: string) {
  const configured = saved?.[group]?.find((column) => column.key === key)?.label;
  return configured && configured !== baseColumns[group].find((column) => column.key === key)?.label ? configured : fallback;
}
export const inventoryLabels = (columns?: ColumnSettings, titles?: OrderOptionTitles) =>
  (group: ColumnGroup, key: string, fallback: string) => key
    ? inventoryColumnLabel(columns, group, key, fallback)
    : group === "company" || group === "products" ? fallback : titles?.[group] ?? fallback;
export const orderOptionTitles = {
  rate: "Rate card",
  plans: "Hosting plans",
  years: "Hosting terms",
  vol: "Volume discounts",
  optional: "Optional items",
};
export const rateTierKey = (key: string) => `${key.slice(5, 6).toUpperCase()}${key.slice(6)}` as keyof Rate["tiers"];
export const rateColumnValue = (rate: Rate, key: string) =>
  key.startsWith("tier_") ? rate.tiers[rateTierKey(key)] : columnValue(rate, key);
export const columnValue = (row: Record<string, unknown> & { extra?: ColumnValues }, key: string) => key.startsWith("custom_") ? row.extra?.[key] : row[key];
export const displayColumn = (column: InventoryColumn, value: unknown) => {
  if (value === null || value === undefined || value === "" || Number.isNaN(value)) return "—";
  if (column.type === "status") return value ? "Active" : "Inactive";
  if (column.type === "yesno") return value === true || value === "Y" ? "Yes" : "No";
  if (column.type === "percent") return `${Math.round(Number(value) * 10000) / 100}%`;
  return String(value);
};

export function ColumnInput({ column, value, onChange, labelled = true }: {
  column: InventoryColumn; value: unknown; onChange: (value: string | number | boolean) => void; labelled?: boolean;
}) {
  const { key, label, type } = column;
  if (type === "yesno" || type === "status") {
    const checked = value === "Y" || value === true;
    const update = (next: boolean) => onChange(type === "yesno" && !key.startsWith("custom_") ? (next ? "Y" : "N") : next);
    if (labelled) return <Flag label={label} checked={checked} onChange={update} />;
    return <input aria-label={label} type="checkbox" className="size-4 align-middle accent-brand-500"
      checked={checked} onChange={(event) => update(event.target.checked)} />;
  }
  if (type === "number" || type === "percent") {
    const amount = Number(value);
    const numeric = type === "percent" ? Math.round(amount * 10000) / 100 : amount;
    const update = (next: number) => onChange(type === "percent" ? next / 100 : next);
    if (labelled) return <NumberField label={label} value={numeric || 0} onChange={update} step={type === "percent" ? 0.01 : 1} />;
    return <input aria-label={label} type="number" className={inputClass} min={0} step={type === "percent" ? 0.01 : "any"}
      value={Number.isFinite(numeric) && value != null ? numeric : ""} onChange={(event) => update(Number(event.target.value))} />;
  }
  if (labelled) return <TextField label={label} type={type === "date" ? "date" : "text"} value={String(value ?? "")} onChange={onChange} />;
  return <input aria-label={label} className={inputClass} type={type === "date" ? "date" : "text"}
    value={String(value ?? "")} onChange={(event) => onChange(event.target.value)} />;
}

export function ManageColumnsButton({ onClick }: { onClick: () => void }) {
  return <button type="button" className={buttonClass} onClick={onClick}>
    <Settings2 size={16} /> Manage columns
  </button>;
}

export function InventoryColumnEditor({ group, title, current, backLabel, onSave, onClose, editableTitle }: {
  group: ColumnGroup; title: string; current: InventoryColumn[]; backLabel: string;
  onSave: (columns: InventoryColumn[], title?: string) => Promise<void>; onClose: () => void;
  editableTitle?: boolean;
}) {
  const [draft, setDraft] = useState(current);
  const [cardName, setCardName] = useState(title);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const [restore, setRestore] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useAutoDismissMessage(error, setError, 6000);
  const required = ["products", "plans", "years", "vol", "optional"].includes(group) ? baseColumns[group][0].key : "";
  const hidden = baseColumns[group].filter((column) => !draft.some(({ key }) => key === column.key));
  const change = (index: number, patch: Partial<InventoryColumn>) => setDraft(draft.map((column, i) => i === index ? { ...column, ...patch } : column));
  const move = (index: number, delta: number) => {
    const next = [...draft];
    [next[index], next[index + delta]] = [next[index + delta], next[index]];
    setDraft(next);
  };
  return <form className={inventoryCard} onSubmit={async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await onSave(draft.map((column) => ({ ...column, label: column.label.trim() })), editableTitle ? cardName.trim() : undefined);
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save columns.");
    } finally {
      setBusy(false);
    }
  }}>
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h2 ref={heading} tabIndex={-1} className="scroll-mt-24 font-semibold">{title} columns</h2>
      <button type="button" className={buttonClass} disabled={busy} onClick={onClose}>{backLabel}</button>
    </header>
    <fieldset disabled={busy} className="min-w-0 space-y-4">
      <InventoryMessage error={error} />
      {editableTitle && <div className="max-w-sm"><Field label="Card name">
        <input className={inputClass} value={cardName} required maxLength={80}
          onChange={(event) => setCardName(event.target.value)} />
      </Field></div>}
      <div className="overflow-x-auto">
        <table className={pricingTableClass} aria-label={`${title} columns`}>
          <thead><tr><th scope="col">Column name</th><th scope="col">Type</th>
            <th scope="col" className="text-center">Enabled in customer pricing</th>
            <th scope="col" className="text-center">Actions</th></tr></thead>
          <tbody>{draft.map((column, index) => {
              const availableTypes = compatibleTypes(group, column.key, column.type);
              return <tr key={column.key}>
                <td className="min-w-48">
                  <input aria-label={`Column name ${index + 1}`} className={inputClass} value={column.label} required maxLength={80}
                    onChange={(event) => change(index, { label: event.target.value })} />
                </td>
                <td className="w-40 min-w-28"><select aria-label={`Type for ${column.label}`} className={inputClass} value={column.type} disabled={availableTypes.length === 1}
                  onChange={(event) => change(index, { type: event.target.value as ColumnType })}>
                  {availableTypes.map((type) => <option key={type} value={type}>{types[type]}</option>)}
                </select></td>
                <td className="w-44 text-center">
                  <input type="checkbox" aria-label={`Show ${column.label} in customer pricing`}
                    className="size-4 accent-brand-500" checked={column.showInPricing !== false}
                    onChange={(event) => change(index, { showInPricing: event.target.checked })} />
                </td>
                <td className="w-1"><div className="flex justify-center gap-1">
                  <button type="button" className={buttonClass} aria-label={`Move ${column.label} up`} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp size={15} /></button>
                  <button type="button" className={buttonClass} aria-label={`Move ${column.label} down`} disabled={index === draft.length - 1} onClick={() => move(index, 1)}><ArrowDown size={15} /></button>
                  <button type="button" className={buttonClass} aria-label={`Remove ${column.label} column`} disabled={column.key === required}
                    onClick={() => setDraft(draft.filter((item) => item.key !== column.key))}><Trash2 size={15} /></button>
                </div></td>
              </tr>;
            })}</tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <button type="button" className={buttonClass} disabled={draft.length >= 40} onClick={() => setDraft([...draft, {
          key: `custom_${crypto.randomUUID()}`, label: "New column", type: "text", showInPricing: true,
        }])}>Add column</button>
        {!!hidden.length && <>
          <Field label="Restore field"><select className={inputClass} value={restore} onChange={(event) => setRestore(event.target.value)}>
            <option value="">Choose a field</option>{hidden.map((column) => <option key={column.key} value={column.key}>{column.label}</option>)}
          </select></Field>
          <button type="button" className={buttonClass} disabled={!restore} onClick={() => {
            const column = hidden.find((item) => item.key === restore);
            if (column) setDraft([...draft, column]);
            setRestore("");
          }}>Restore</button>
        </>}
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" className={buttonClass} disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className={primaryClass} disabled={busy || (editableTitle && !cardName.trim())}>Save columns</button>
      </div>
    </fieldset>
  </form>;
}
