import { useState } from "react";
import { ArrowDown, ArrowUp, Settings2, Trash2 } from "lucide-react";
import type { ColumnGroup, ColumnType, ColumnValues, InventoryColumn, InventoryColumns as ColumnSettings } from "@/api/inventory";
import { Field, Flag, InventoryMessage, NumberField, TextField, buttonClass, inputClass, primaryClass } from "./InventoryFields";
import InventoryDialog from "./InventoryDialog";

const types: Record<ColumnType, string> = { text: "Text", number: "Number", percent: "Percent", yesno: "Yes / No", date: "Date", status: "Status" };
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
export const columnValue = (row: Record<string, unknown> & { extra?: ColumnValues }, key: string) => key.startsWith("custom_") ? row.extra?.[key] : row[key];
export const displayColumn = (column: InventoryColumn, value: unknown) => {
  if (value === null || value === undefined || value === "") return "—";
  if (column.type === "status") return value ? "Active" : "Inactive";
  if (column.type === "yesno") return value === true || value === "Y" ? "Yes" : "No";
  if (column.type === "percent") return `${Math.round(Number(value) * 10000) / 100}%`;
  return String(value);
};

export function ColumnInput({ column, value, onChange, labelled = true }: {
  column: InventoryColumn; value: unknown; onChange: (value: string | number | boolean) => void; labelled?: boolean;
}) {
  const { key, label, type } = column;
  if (type === "yesno" || type === "status") return <Flag label={label} checked={value === "Y" || value === true}
    onChange={(checked) => onChange(type === "yesno" && !key.startsWith("custom_") ? (checked ? "Y" : "N") : checked)} />;
  if (type === "number" || type === "percent") {
    const amount = Number(value) || 0;
    const numeric = type === "percent" ? Math.round(amount * 10000) / 100 : amount;
    const update = (next: number) => onChange(type === "percent" ? next / 100 : next);
    if (labelled) return <NumberField label={label} value={numeric} onChange={update} step={type === "percent" ? 0.01 : 1} />;
    return <input aria-label={label} type="number" className={inputClass} min={0} step={type === "percent" ? 0.01 : "any"}
      value={numeric} onChange={(event) => update(Number(event.target.value))} />;
  }
  if (labelled) return <TextField label={label} type={type === "date" ? "date" : "text"} value={String(value ?? "")} onChange={onChange} />;
  return <input aria-label={label} className={inputClass} type={type === "date" ? "date" : "text"}
    value={String(value ?? "")} onChange={(event) => onChange(event.target.value)} />;
}

export function ManageColumns({ group, title, current, onSave }: {
  group: ColumnGroup; title: string; current: InventoryColumn[]; onSave: (columns: InventoryColumn[]) => Promise<void>;
}) {
  const [draft, setDraft] = useState<InventoryColumn[]>();
  const [restore, setRestore] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const required = ["products", "plans", "years", "vol", "optional"].includes(group) ? baseColumns[group][0].key : "";
  const hidden = baseColumns[group].filter((column) => !draft?.some(({ key }) => key === column.key));
  const change = (index: number, patch: Partial<InventoryColumn>) => setDraft(draft?.map((column, i) => i === index ? { ...column, ...patch } : column));
  const move = (index: number, delta: number) => {
    if (!draft) return;
    const next = [...draft];
    [next[index], next[index + delta]] = [next[index + delta], next[index]];
    setDraft(next);
  };
  return <>
    <button type="button" className={buttonClass} onClick={() => { setError(""); setRestore(""); setDraft(current); }}>
      <Settings2 size={16} /> Manage columns
    </button>
    {draft && <InventoryDialog title={`${title} columns`} wide onClose={() => { if (!busy) setDraft(undefined); }}>
      <form className="space-y-4" onSubmit={async (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (busy) return;
        setBusy(true);
        setError("");
        try { await onSave(draft.map((column) => ({ ...column, label: column.label.trim() }))); setDraft(undefined); }
        catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to save columns."); }
        finally { setBusy(false); }
      }}>
        <h2 className="text-lg font-semibold">{title} columns</h2>
        <InventoryMessage error={error} />
        <div className="space-y-2">
          {draft.map((column, index) => {
            const custom = column.key.startsWith("custom_");
            return <div key={column.key} className="grid items-center gap-2 rounded-lg border border-gray-200 p-2 sm:grid-cols-[minmax(0,1fr)_10rem_auto] dark:border-gray-700">
              <input aria-label={`Column name ${index + 1}`} className={inputClass} value={column.label} required maxLength={80}
                onChange={(event) => change(index, { label: event.target.value })} />
              <select aria-label={`Type for ${column.label}`} className={inputClass} value={column.type} disabled={!custom}
                onChange={(event) => change(index, { type: event.target.value as ColumnType })}>
                {Object.entries(types).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
              </select>
              <div className="flex gap-1">
                <button type="button" className={buttonClass} aria-label={`Move ${column.label} up`} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp size={15} /></button>
                <button type="button" className={buttonClass} aria-label={`Move ${column.label} down`} disabled={index === draft.length - 1} onClick={() => move(index, 1)}><ArrowDown size={15} /></button>
                <button type="button" className={buttonClass} aria-label={`Remove ${column.label} column`} disabled={column.key === required}
                  onClick={() => setDraft(draft.filter((item) => item.key !== column.key))}><Trash2 size={15} /></button>
              </div>
            </div>;
          })}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <button type="button" className={buttonClass} disabled={draft.length >= 40} onClick={() => setDraft([...draft, {
            key: `custom_${crypto.randomUUID()}`, label: "New column", type: "text",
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
          <button type="button" className={buttonClass} disabled={busy} onClick={() => setDraft(undefined)}>Cancel</button>
          <button type="submit" className={primaryClass} disabled={busy}>Save columns</button>
        </div>
      </form>
    </InventoryDialog>}
  </>;
}
