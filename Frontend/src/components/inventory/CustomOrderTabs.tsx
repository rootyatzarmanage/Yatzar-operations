import { useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Plus, Trash2 } from "lucide-react";
import type { ColumnType, ColumnValues, CustomOrderTab, Rate } from "@/api/inventory";
import InventoryDialog from "./InventoryDialog";
import { ColumnInput, displayColumn } from "./InventoryColumns";
import { Field, Flag, InventoryMessage, TextField, buttonClass, inputClass, inventoryCard, pricingTableClass, primaryClass } from "./InventoryFields";
import PricingFormulaDialog from "./PricingFormulaDialog";
import { pricingFieldKey } from "./pricingFormulaSettings";
import { orderTabFieldNames, orderTabTemplates } from "./orderTabSettings";

const targets = { volume: "Volume adjustment", creation: "Creation total", onboarding: "Onboarding total", hosting: "Hosting total", optional: "Optional subtotal" };
const selections = { all: "Apply every matching row", highest: "Use highest-ranked match", lowest: "Use lowest-ranked match" };
const fieldTypes: Record<ColumnType, string> = { text: "Text", number: "Number", percent: "Percent", date: "Date", yesno: "Yes / No", status: "Status" };

const fieldKey = (fields: CustomOrderTab["fields"]) => {
  let number = fields.length + 1;
  while (fields.some(({ key }) => key === `ROW_FIELD_${number}`)) number++;
  return `ROW_FIELD_${number}`;
};

export function NewOrderTabDialog({ initialTemplate = "blank", onAdd, onClose }: {
  initialTemplate?: keyof typeof orderTabTemplates; onAdd: (tab: CustomOrderTab) => void; onClose: () => void;
}) {
  const [template, setTemplate] = useState(initialTemplate);
  const [name, setName] = useState(initialTemplate === "blank" ? "" : orderTabTemplates[initialTemplate].label);
  return <InventoryDialog title="Add order options tab" onClose={onClose}>
    <form className="space-y-4" onSubmit={(event) => {
      event.preventDefault();
      if (!name.trim()) return;
      const { label: _label, ...defaults } = orderTabTemplates[template];
      onAdd({ ...defaults, key: `tab_${crypto.randomUUID().replaceAll("-", "")}`, name: name.trim(), enabled: false, rows: [] });
    }}>
      <h2 className="font-semibold">Add order options tab</h2>
      <Field label="Start from"><select className={inputClass} value={template} onChange={(event) => {
        const next = event.target.value as typeof template;
        setTemplate(next);
        if (!name.trim() || name === orderTabTemplates[template].label) setName(next === "blank" ? "" : orderTabTemplates[next].label);
      }}>
        {Object.entries(orderTabTemplates).map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}
      </select></Field>
      <TextField label="Tab name" value={name} onChange={(value) => setName(value.slice(0, 100))} />
      <div className="flex justify-end gap-2">
        <button className={buttonClass} type="button" onClick={onClose}>Cancel</button>
        <button className={primaryClass} type="submit" disabled={!name.trim()}>Add tab</button>
      </div>
    </form>
  </InventoryDialog>;
}

export function CustomOrderTabPanel({ tab, rate, onChange, onRemove, onMove, onDuplicate, canEdit, save, feedback }: {
  tab: CustomOrderTab; rate: Rate; onChange: (tab: CustomOrderTab) => void; onRemove: () => void;
  onMove: (offset: number) => void; onDuplicate: () => void;
  canEdit: boolean; save: ReactNode; feedback: ReactNode;
}) {
  const tabs = rate.customOrderTabs ?? [];
  const position = tabs.findIndex(({ key }) => key === tab.key);
  const [editor, setEditor] = useState<"fields" | "condition" | "priority" | "formula" | "remove">();
  const [draftFields, setDraftFields] = useState(tab.fields);
  const [fieldError, setFieldError] = useState("");
  const [restore, setRestore] = useState("");
  const modalTitles = { condition: "Row eligibility formula", priority: "Row ranking formula", formula: "Pricing formula" };
  const applyFields = () => {
    if (draftFields.some(({ label }) => !label.trim())) {
      setFieldError("Enter a name for every field.");
      return;
    }
    if (new Set(draftFields.map(({ label }) => label.trim().toLowerCase())).size !== draftFields.length) {
      setFieldError("Use a different name for each field.");
      return;
    }
    const existingKeys = new Set(tab.fields.map(({ key }) => key));
    const reserved = [{ key: "COL_SELECTED_QUANTITY" }, ...tab.fields.map(({ key }) => ({ key: "COL_" + key.slice(4) }))];
    const fields = draftFields.map((field) => {
      if (existingKeys.has(field.key)) return { ...field, label: field.label.trim() };
      const key = pricingFieldKey(field.label, reserved);
      reserved.push({ key });
      return { ...field, key: "ROW_" + key.slice(4), label: field.label.trim() };
    });
    const fieldsByKey = new Map(fields.map((field) => [field.key, field]));
    try {
      const rows = tab.rows.map((row) => ({
        ...row, values: Object.fromEntries(Object.entries(row.values).flatMap<[string, ColumnValues[string]]>(([key, value]) => {
          const field = fieldsByKey.get(key);
          if (!field) return [];
          if (field.type === "number" || field.type === "percent") {
            if (typeof value === "number") return [[key, value]];
            if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) return [[key, Number(value)]];
          } else if (field.type === "yesno" || field.type === "status") {
            if (typeof value === "boolean") return [[key, value]];
          } else if (field.type === "text" || (typeof value === "string" && (value === "" || /^\d{4}-\d{2}-\d{2}$/.test(value)))) {
            return [[key, String(value)]];
          }
          if (value === "") return [];
          throw new Error(`Clear or change incompatible row values before changing the type of ${field.label}.`);
        })),
      }));
      onChange({ ...tab, rows, fields });
    } catch (reason) {
      setFieldError(reason instanceof Error ? reason.message : "Check the field types.");
      return;
    }
    setEditor(undefined);
  };
  const removed = tab.fields.filter(({ key }) => !draftFields.some((field) => field.key === key));
  return <section className={inventoryCard}>
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-semibold">{tab.name}</h2>
      <div className="flex flex-wrap items-center gap-3">
        <Flag label="Enabled" checked={tab.enabled} disabled={!canEdit} onChange={(enabled) => onChange({ ...tab, enabled })} />
        {canEdit && <button type="button" className={buttonClass} onClick={() => {
          setDraftFields(tab.fields); setFieldError(""); setRestore(""); setEditor("fields");
        }}>Manage fields</button>}
        {save}
      </div>
    </header>
    {feedback}
    <div className="grid gap-3 sm:grid-cols-3">
      <TextField label="Tab name" value={tab.name} disabled={!canEdit} onChange={(name) => onChange({ ...tab, name: name.slice(0, 100) })} />
      <Field label="Apply to"><select className={inputClass} disabled={!canEdit} value={tab.target}
        onChange={(event) => onChange({ ...tab, target: event.target.value as CustomOrderTab["target"],
          customerQuantity: event.target.value === "optional" && tab.customerQuantity })}>
        {Object.entries(targets).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select></Field>
      <Field label="Matching rows"><select className={inputClass} disabled={!canEdit} value={tab.selection}
        onChange={(event) => onChange({ ...tab, selection: event.target.value as CustomOrderTab["selection"] })}>
        {Object.entries(selections).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select></Field>
    </div>
    {tab.target === "optional" && <Flag label="Use quantity selected in customer pricing" checked={tab.customerQuantity === true}
      disabled={!canEdit} onChange={(customerQuantity) => onChange({ ...tab, customerQuantity })} />}
    <dl className="divide-y divide-gray-200 rounded-lg border border-gray-200 text-sm dark:divide-gray-800 dark:border-gray-800">
      {(["condition", ...(tab.selection !== "all" ? ["priority"] as const : []), "formula"] as const).map((key) =>
        <div key={key} className="grid items-center gap-2 px-3 py-2 sm:grid-cols-[11rem_1fr_auto]">
          <dt className="font-medium">{modalTitles[key]}</dt>
          <dd className="min-w-0 break-words"><code className="text-xs">{tab[key] || "Set a formula"}</code></dd>
          {canEdit && <button type="button" className={buttonClass} onClick={() => setEditor(key)} aria-label={`Edit ${modalTitles[key]}`}>Edit</button>}
        </div>)}
    </dl>
    <div className="overflow-x-auto">
      <table aria-label={`${tab.name} rows`} className={pricingTableClass}>
        <thead><tr>{tab.fields.map(({ key, label }) => <th key={key} scope="col">{label}</th>)}
          <th scope="col">Enabled</th>{canEdit && <th scope="col">Actions</th>}</tr></thead>
        <tbody>{tab.rows.map((row) => <tr key={row.key}>
          {tab.fields.map((field) => <td key={field.key} className="min-w-32">
            {canEdit ? <ColumnInput column={field} labelled={false} value={row.values[field.key]}
              onChange={(value) => onChange({ ...tab, rows: tab.rows.map((item) => item.key === row.key
                ? { ...item, values: { ...item.values, [field.key]: field.type === "yesno" || field.type === "status" ? value === true || value === "Y" : value } } : item) })} />
              : displayColumn(field, row.values[field.key])}
          </td>)}
          <td><Flag label="Enabled" checked={row.enabled} disabled={!canEdit}
            onChange={(enabled) => onChange({ ...tab, rows: tab.rows.map((item) => item.key === row.key ? { ...item, enabled } : item) })} /></td>
          {canEdit && <td><button type="button" className={buttonClass} aria-label="Remove row"
            onClick={() => onChange({ ...tab, rows: tab.rows.filter((item) => item.key !== row.key) })}><Trash2 size={15} className="text-error-500" /></button></td>}
        </tr>)}
        {!tab.rows.length && <tr><td colSpan={tab.fields.length + (canEdit ? 2 : 1)} className="text-gray-500">No rows yet.</td></tr>}</tbody>
      </table>
    </div>
    {canEdit && <div className="flex flex-wrap justify-between gap-2">
      <button type="button" className={buttonClass} disabled={!tab.fields.length || tab.rows.length >= 100}
        onClick={() => onChange({ ...tab, rows: [...tab.rows, { key: crypto.randomUUID(), enabled: true, values: {} }] })}><Plus size={15} /> Add row</button>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={buttonClass} aria-label="Move tab left" disabled={position <= 0}
          onClick={() => onMove(-1)}><ArrowLeft size={15} /></button>
        <button type="button" className={buttonClass} aria-label="Move tab right" disabled={position >= tabs.length - 1}
          onClick={() => onMove(1)}><ArrowRight size={15} /></button>
        <button type="button" className={buttonClass} disabled={tabs.length >= 12} onClick={onDuplicate}>Duplicate tab</button>
        <button type="button" className={`${buttonClass} text-error-600`} onClick={() => setEditor("remove")}>Remove tab</button>
      </div>
    </div>}
    {editor === "fields" && <InventoryDialog title="Manage order tab fields" onClose={() => setEditor(undefined)} wide>
      <div className="space-y-4">
        <h3 className="font-semibold">Manage fields</h3>
        <InventoryMessage error={fieldError} />
        {draftFields.map((field, index) => <div key={field.key} className="grid items-end gap-2 sm:grid-cols-[1fr_10rem_11rem_auto]">
          <TextField label="Field name" value={field.label} onChange={(label) => setDraftFields(draftFields.map((item, i) =>
            i === index ? { ...item, label: label.slice(0, 100) } : item))} />
          <Field label="Type"><select className={inputClass} value={field.type} onChange={(event) =>
            setDraftFields(draftFields.map((item, i) => i === index ? { ...item, type: event.target.value as ColumnType } : item))}>
            {Object.entries(fieldTypes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></Field>
          <Field label="Formula key"><input className={inputClass} value={tab.fields.some(({ key }) => key === field.key) ? field.key : field.label.trim() ? "ROW_" + pricingFieldKey(field.label, [{ key: "COL_SELECTED_QUANTITY" }, ...tab.fields.map(({ key }) => ({ key: "COL_" + key.slice(4) }))]).slice(4) : ""} readOnly /></Field>
          <button type="button" className={buttonClass} aria-label={`Remove field ${field.label}`}
            onClick={() => setDraftFields(draftFields.filter((item) => item.key !== field.key))}><Trash2 size={15} className="text-error-500" /></button>
        </div>)}
        <div className="flex flex-wrap items-end gap-2">
          <button type="button" className={buttonClass} disabled={draftFields.length >= 20} onClick={() =>
            setDraftFields([...draftFields, { key: fieldKey([...draftFields, ...removed]), label: "", type: "number" }])}><Plus size={15} /> Add field</button>
          {!!removed.length && <>
            <Field label="Restore field"><select className={inputClass} value={restore} onChange={(event) => setRestore(event.target.value)}>
              <option value="">Choose a field</option>{removed.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
            </select></Field>
            <button type="button" className={buttonClass} disabled={!restore} onClick={() => {
              const field = removed.find(({ key }) => key === restore);
              if (field) setDraftFields([...draftFields, field]);
              setRestore("");
            }}>Restore</button>
          </>}
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className={buttonClass} onClick={() => setEditor(undefined)}>Cancel</button>
          <button type="button" className={primaryClass} onClick={applyFields}>Apply fields</button>
        </div>
      </div>
    </InventoryDialog>}
    {editor === "remove" && <InventoryDialog title="Remove order options tab" onClose={() => setEditor(undefined)}>
      <div className="space-y-4">
        <h3 className="font-semibold">Remove {tab.name}?</h3>
        <p className="text-sm text-gray-500">The tab, its rows, and its calculation will be removed when you save the rate card.</p>
        <div className="flex justify-end gap-2">
          <button type="button" className={buttonClass} onClick={() => setEditor(undefined)}>Cancel</button>
          <button type="button" className={`${buttonClass} text-error-600`} onClick={onRemove}>Remove tab</button>
        </div>
      </div>
    </InventoryDialog>}
    {(editor === "formula" || editor === "condition" || editor === "priority") && <PricingFormulaDialog
      title={modalTitles[editor]} fields={orderTabFieldNames(rate, tab)} formula={tab[editor] ?? ""}
      formulaHelp={editor === "condition" ? "A nonzero result makes the row eligible."
        : editor === "priority" ? "Rank the eligible rows using a numeric result." : "A negative result subtracts from the selected total."}
      onSave={({ formula }) => { onChange({ ...tab, [editor]: formula }); setEditor(undefined); }}
      onClose={() => setEditor(undefined)} />}
  </section>;
}
