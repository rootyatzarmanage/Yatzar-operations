import { useState, type ReactNode } from "react";
import type { BuiltinAdjustment, ColumnGroup, ColumnValues, Company, CreationAdjustment, DiscountRow, InventoryColumns, OrderOptionGroup, OrderOptionTitles, OptionalUnit, Rate } from "@/api/inventory";
import { Plus, Trash2 } from "lucide-react";
import { adjustmentBases, adjustmentOperation, calculationBases, comparisons, isPercentage, ruleMetrics, tierBases, unitQuantities } from "./documentEngine";
import { Field, NumberField, inputClass, Flag, InventoryMessage, buttonClass, inventoryCard, pricingTableClass, primaryClass } from "./InventoryFields";
import { ColumnInput, inventoryColumnLabel, ManageColumnsButton, columnValue, columnsFor, displayColumn, orderOptionTitles, rateColumnValue, rateTierKey } from "./InventoryColumns";

function SettingsTable({ title, rows }: {
  title: string;
  rows: { key: string; label: string; control: ReactNode }[];
}) {
  return <div className="overflow-x-auto">
    <table className={`${pricingTableClass} table-fixed`} aria-label={title}>
      <thead><tr><th scope="col" className="w-1/3">Field</th><th scope="col">Value</th></tr></thead>
      <tbody>{rows.map(({ key, label, control }) => <tr key={key}>
        <td>{label}</td>
        <td>{control}</td>
      </tr>)}
      {!rows.length && <tr><td colSpan={2} className="text-gray-500">No fields configured.</td></tr>}</tbody>
    </table>
  </div>;
}

function OptionHeader({ title, enabled, onToggle, canEdit, onManageColumns, actions }: {
  title: string; enabled: boolean; onToggle: (enabled: boolean) => void;
  canEdit: boolean; onManageColumns: () => void; actions?: ReactNode;
}) {
  return <header className="flex flex-wrap items-center justify-between gap-2">
    <h2 className="font-semibold">{title}</h2>
    <div className="flex flex-wrap items-center gap-4">
      <button type="button" role="switch" aria-label={`${title} enabled`} aria-checked={enabled}
        disabled={!canEdit} onClick={() => onToggle(!enabled)}
        className="inline-flex items-center gap-2 rounded-lg px-1 py-1 text-sm focus-visible:outline-2 focus-visible:outline-brand-500 disabled:cursor-default">
        <span aria-hidden="true" className={`relative h-6 w-11 rounded-full transition-colors ${enabled ? "bg-brand-500" : "bg-gray-300 dark:bg-gray-700"}`}>
          <span className={`absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition-transform ${enabled ? "translate-x-5" : ""}`} />
        </span>
        {enabled ? "Enabled" : "Disabled"}
      </button>
      {canEdit && <ManageColumnsButton onClick={onManageColumns} />}
      {actions}
    </div>
  </header>;
}

function OptionsTable({ children, units, title, group, rows, current, canEdit, onManageColumns, enabled, onToggle, add, update, addLabel, saveButton, feedback }: {
  children?: ReactNode; units?: OptionalUnit[];
  title: string; group: OrderOptionGroup; rows: (Record<string, unknown> & { extra?: ColumnValues })[];
  current?: InventoryColumns; canEdit: boolean; onManageColumns: (group: ColumnGroup, title: string) => void;
  enabled: boolean; onToggle: (enabled: boolean) => void;
  add: () => void; update: (index: number, key: string, value: string | number | boolean) => void; addLabel: string;
  saveButton: ReactNode; feedback: ReactNode;
}) {
  const columns = columnsFor(group, current);
  return <section id={`order-options-${group}`} className={`${inventoryCard} scroll-mt-28`}>
    <OptionHeader title={title} enabled={enabled} onToggle={onToggle} canEdit={canEdit}
      onManageColumns={() => onManageColumns(group, title)} actions={saveButton} />
    {feedback}
    {children}
    <div className="overflow-x-auto">
      <table className={pricingTableClass} aria-label={title}>
        <thead><tr>{columns.map((column) => <th key={column.key} scope="col">{column.label}</th>)}</tr></thead>
        <tbody>{rows.map((row, index) => <tr key={index}>
          {columns.map((column) => <td key={column.key} className="min-w-32">
            {canEdit && units && column.key === "unit" ?
              <select className={inputClass} aria-label={`Unit for ${row.name || "new item"}`} value={String(row.unit ?? "")}
                onChange={(event) => update(index, "unit", event.target.value)}>
                <option value="">Choose a unit</option>
                {units.filter((unit) => unit.name).map((unit, i) => <option key={i} value={unit.name}>{unit.name} · {unitQuantities[unit.quantity]}</option>)}
              </select> : canEdit ? <ColumnInput column={column} labelled={false} value={columnValue(row, column.key)}
              onChange={(value) => update(index, column.key, value)} /> : displayColumn(column, columnValue(row, column.key))}
          </td>)}
        </tr>)}
        {!rows.length && <tr><td colSpan={columns.length} className="text-gray-500">No entries yet.</td></tr>}
        </tbody>
      </table>
    </div>
    {canEdit && <button type="button" className={buttonClass} onClick={add}>{addLabel}</button>}
  </section>;
}

function optionalUnits(rate: Rate): OptionalUnit[] {
  const units = [...(rate.optionalUnits ?? [])];
  for (const item of rate.optional) {
    if (item.unit && !units.some((unit) => unit.name === item.unit)) units.push({ name: item.unit, quantity: "manual" });
  }
  return units;
}

function UnitManager({ units, rate, setRate }: { units: OptionalUnit[]; rate: Rate; setRate: (value: Rate) => void }) {
  const [nameError, setNameError] = useState("");
  const update = (index: number, patch: Partial<OptionalUnit>) => {
    const previous = units[index].name;
    setRate({ ...rate,
      optionalUnits: units.map((unit, i) => i === index ? { ...unit, ...patch } : unit),
      optional: rate.optional.map((item) => patch.name !== undefined && previous && item.unit === previous
        ? { ...item, unit: patch.name } : item),
    });
  };
  return <details className="rounded-lg border border-gray-200 p-3 dark:border-gray-800">
    <summary className="cursor-pointer text-sm font-medium">Manage units and quantities ({units.length})</summary>
    <p className="my-3 text-xs text-gray-500">Choose how a selected item gets its quantity. The rate is multiplied by this quantity. Save Optional items to apply your changes.</p>
    <InventoryMessage error={nameError} />
    <div className="space-y-2">
      {units.map((unit, index) => {
        const inUse = rate.optional.some((item) => item.unit && item.unit === unit.name);
        return <div className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]" key={index}>
          <Field label="Unit name">
            <input key={unit.name} className={inputClass} defaultValue={unit.name} maxLength={100}
              onChange={() => setNameError("")}
              onBlur={(event) => {
                const name = event.target.value.trim();
                if (!name || units.some((entry, i) => i !== index && entry.name.toLowerCase() === name.toLowerCase())) {
                  event.target.value = unit.name;
                  setNameError("Enter a unique, non-empty unit name. The previous name was kept.");
                  return;
                }
                if (name !== unit.name) update(index, { name });
              }} />
          </Field>
          <Field label="Quantity source">
            <select className={inputClass} value={unit.quantity}
              onChange={(event) => update(index, { quantity: event.target.value as OptionalUnit["quantity"] })}>
              {Object.entries(unitQuantities).map(([key, text]) => <option value={key} key={key}>{text}</option>)}
            </select>
          </Field>
          <button type="button" className={buttonClass} disabled={inUse} aria-label={`Remove unit ${unit.name}`}
            title={inUse ? "Change the unit on linked items first" : "Remove unit"}
            onClick={() => setRate({ ...rate, optionalUnits: units.filter((_, i) => i !== index) })}><Trash2 size={16} /></button>
        </div>;
      })}
      <button type="button" className={buttonClass} disabled={units.length >= 100}
        onClick={() => setRate({ ...rate, optionalUnits: [...units, { name: "", quantity: "manual" }] })}><Plus size={16} />Add unit</button>
    </div>
  </details>;
}

const adjustmentRateFields = ["tier_simple", "tier_standard", "tier_complex", "inclSku", "sku", "fmtPct", "expressPct", "existing", "gst"];

function OperationSelect({ label, value, onChange }: {
  label: string; value: CreationAdjustment["operation"]; onChange: (value: CreationAdjustment["operation"]) => void;
}) {
  return <select aria-label={label} className={inputClass} value={value}
    onChange={(event) => onChange(event.target.value as CreationAdjustment["operation"])}>
    <option value="add">Add</option><option value="subtract">Subtract</option>
  </select>;
}

function CalculationRules({ rate, setRate, canEdit, columns, titles }: {
  titles?: OrderOptionTitles; columns?: InventoryColumns; rate: Rate; setRate: (value: Rate) => void; canEdit: boolean;
}) {
  const fields = columnsFor("rate", columns);
  const field = (key: string) => fields.find((column) => column.key === key)
    ?? columnsFor("rate").find((column) => column.key === key)!;
  const amount = (key: string) => <ColumnInput column={field(key)} labelled={false} value={rateColumnValue(rate, key)}
    onChange={(value) => key.startsWith("tier_")
      ? setRate({ ...rate, tiers: { ...rate.tiers, [rateTierKey(key)]: Number(value) } })
      : setRate({ ...rate, [key]: key === "inclSku" ? Math.max(0, Math.trunc(Number(value))) : value })} />;
  const skuLabel = inventoryColumnLabel(columns, "products", "skus", "SKUs");
  const sourceLink = (id: string, text: string) => <a href={`#order-options-${id}`}
    className="text-brand-700 underline underline-offset-2 dark:text-brand-300">{text}</a>;
  const groupTitle = (group: OrderOptionGroup) => titles?.[group] ?? orderOptionTitles[group];
  const groupLink = (group: OrderOptionGroup) => sourceLink(group, groupTitle(group));
  const fixedFormatTier = rate.formatBase && ["Simple", "Standard", "Complex"].includes(rate.formatBase)
    ? `tier_${rate.formatBase.toLowerCase()}` : undefined;
  const basis = <K extends keyof typeof calculationBases>(
    key: K, label: string, fallback: NonNullable<Rate[K]>,
  ) => <select aria-label={label} className={inputClass} value={rate[key] ?? fallback}
    onChange={(event) => setRate({ ...rate, [key]: event.target.value })}>
    {Object.entries<string>(calculationBases[key]).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
  </select>;
  type AdjustmentRow = { key: string; name: string; when: ReactNode; from: ReactNode; value: ReactNode;
    operation?: BuiltinAdjustment; enabled?: ReactNode };
  const productRates: AdjustmentRow[] = (["simple", "standard", "complex"] as const).map((tier) => ({
    key: tier, name: field(`tier_${tier}`).label,
    when: { simple: "Both tier questions are No", standard: "First tier question is No, second is Yes",
      complex: "First tier question is Yes" }[tier],
    from: <select aria-label={`Calculate ${tier} tier from`} className={inputClass}
      value={rate.tierBases?.[rateTierKey(`tier_${tier}`)] ?? "product"}
      onChange={(event) => setRate({ ...rate, tierBases: { ...rate.tierBases,
        [rateTierKey(`tier_${tier}`)]: event.target.value } })}>
      {Object.entries(tierBases).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
    </select>, value: amount(`tier_${tier}`),
  }));
  const creationCharges: AdjustmentRow[] = [
    { key: "sku", name: field("sku").label, operation: "sku",
      when: <div className="space-y-1"><span>{skuLabel} per product above</span>{amount("inclSku")}</div>,
      from: basis("skuMode", "Extra SKU basis", "excess"), value: amount("sku") },
    { key: "formats", name: field("fmtPct").label, operation: "formats", when: "Each extra format per product",
      from: <div className="space-y-1">
        {basis("formatBase", "Extra format basis", "tiers")}
        {fixedFormatTier
          ? <Field label={field(fixedFormatTier).label}>{amount(fixedFormatTier)}</Field>
          : sourceLink("tiers", "Edit product tier rates")}
      </div>,
      value: amount("fmtPct") },
    { key: "volume", name: groupTitle("vol"), operation: "volume",
      when: "Highest eligible product-count band",
      from: basis("volumeBase", "Volume discount basis", "creation"), value: groupLink("vol") },
    { key: "express", name: field("expressPct").label, operation: "express", when: "Express delivery selected",
      from: basis("expressBase", "Express basis", "afterDiscount"), value: amount("expressPct"),
      enabled: <Flag label="Offer express delivery" checked={rate.expressOn !== false} onChange={(expressOn) => setRate({ ...rate, expressOn })} /> },
    { key: "existing", name: field("existing").label, operation: "existing", when: "Existing files entered",
      from: basis("existingBase", "Existing-file basis", "files"), value: amount("existing"),
      enabled: <Flag label="Offer existing-file work" checked={rate.existingOn !== false} onChange={(existingOn) => setRate({ ...rate, existingOn })} /> },
  ];
  const hostingCharges: AdjustmentRow[] = [
    { key: "onboarding", name: "Onboarding", operation: "onboarding", when: "Hosting is active",
      from: basis("onboardingBase", "Onboarding basis", "order"), value: groupLink("plans") },
    { key: "hosting", name: "Hosting", operation: "hosting", when: "Hosting plan selected or suggested",
      from: basis("hostingBase", "Annual hosting basis", "plan"), value: groupLink("plans") },
    { key: "term", name: "Hosting term adjustment", operation: "term", when: "An enabled term applies",
      from: basis("termBase", "Hosting term basis", "gross"), value: groupLink("years") },
  ];
  const taxAndOptional: AdjustmentRow[] = [
    { key: "gst", name: field("gst").label, when: "Taxable supply",
      from: "Quote subtotal, split into CGST and SGST where applicable", value: amount("gst") },
    { key: "optional", name: groupTitle("optional"), operation: "optional", when: "Item selected",
      from: basis("optionalBase", "Optional-item quantity basis", "unit"), value: groupLink("optional") },
  ];
  const rules = rate.adjustments ?? [];
  const update = (index: number, patch: Partial<CreationAdjustment>) => setRate({
    ...rate, adjustments: rules.map((rule, i) => i === index ? { ...rule, ...patch } : rule),
  });
  const renderRow = ({ key, name, when, from, value, operation, enabled }: AdjustmentRow) => <tr key={key}>
    <th scope="row" className="min-w-36 text-left font-medium">{name}</th>
    <td className="min-w-44">{when}</td>
    <td className="min-w-28">{operation ? <OperationSelect label={`Operation for ${name}`}
      value={adjustmentOperation(rate, operation)}
      onChange={(value) => setRate({ ...rate, adjustmentOperations: { ...rate.adjustmentOperations, [operation]: value } })} /> : "Add"}</td>
    <td className="min-w-48">{from}</td>
    <td className="min-w-32">{value}</td>
    <td>{enabled ?? "—"}</td>
  </tr>;
  const heading = (text: string, id?: string) => <tr>
    <th id={id} colSpan={6} className="scroll-mt-28 bg-gray-50 text-left font-semibold dark:bg-gray-900">{text}</th>
  </tr>;
  return <div className="space-y-4 border-t border-gray-200 pt-4 dark:border-gray-800">
    <h3 className="font-medium">Adjustments</h3>
    <div className="overflow-x-auto">
      <table aria-label="Pricing adjustments" className={pricingTableClass}>
        <thead><tr>{["Adjustment", "Apply when", "Operation", "Calculate from", "Rate or amount", "Status"].map((heading) =>
          <th key={heading} scope="col">{heading}</th>)}</tr></thead>
        <tbody>
          {heading("Product tier rates", "order-options-tiers")}
          {productRates.map(renderRow)}
          {heading("Creation adjustments")}
          {creationCharges.map(renderRow)}
          {rules.map((rule, index) => <tr key={index}>
            <td><input aria-label="Adjustment name" className={inputClass} value={rule.name}
              onChange={(event) => update(index, { name: event.target.value })} /></td>
            <td><div className="space-y-2">
                <select aria-label="Apply when" className={inputClass} value={rule.metric ?? "always"} onChange={(event) => {
                  const metric = event.target.value as NonNullable<CreationAdjustment["metric"]>;
                  const reset = ["always", "subtotal"].includes(metric) && ["excess", "matched"].includes(rule.basis);
                  update(index, { metric, ...(reset ? { basis: "order" } : {}) });
                }}>
                  {Object.entries(ruleMetrics).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
                </select>
                {rule.metric && rule.metric !== "always" && <>
                  <Field label="Condition">
                    <select className={inputClass} value={rule.comparison ?? "gt"} onChange={(event) => {
                      const comparison = event.target.value as CreationAdjustment["comparison"];
                      const reset = rule.basis === "excess" && !["gt", "gte"].includes(event.target.value);
                      update(index, { comparison, ...(reset ? { basis: "matched" } : {}) });
                    }}>
                      {Object.entries(comparisons).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
                    </select>
                  </Field>
                  <NumberField label="Threshold" value={rule.threshold ?? 0}
                    onChange={(value) => update(index, { threshold: Math.max(0, Math.trunc(value)) })} />
                </>}
            </div></td>
            <td><OperationSelect label={`Operation for ${rule.name || "new adjustment"}`} value={rule.operation}
              onChange={(operation) => update(index, { operation })} /></td>
            <td>
              <select aria-label="Calculate from" className={inputClass} value={rule.basis} onChange={(event) => {
                const basis = event.target.value as CreationAdjustment["basis"];
                update(index, { basis, value: isPercentage(basis) === isPercentage(rule.basis) ? rule.value : 0 });
              }}>
                {Object.entries(adjustmentBases).filter(([key]) => {
                  if (key !== "excess" && key !== "matched") return true;
                  if (!rule.metric || ["always", "subtotal"].includes(rule.metric)) return false;
                  return key === "matched" || ["gt", "gte"].includes(rule.comparison ?? "gt");
                }).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
              </select>
            </td>
            <td><ColumnInput column={{ key: "value", label: isPercentage(rule.basis) ? "Percent (%)" : "Amount (₹)",
              type: isPercentage(rule.basis) ? "percent" : "number" }}
              value={rule.value} onChange={(value) => update(index, { value: Number(value) })} /></td>
            <td><div className="flex items-center gap-2">
              <Flag label="Enabled" checked={rule.enabled} onChange={(enabled) => update(index, { enabled })} />
              {canEdit && <button type="button" aria-label={`Remove ${rule.name || "adjustment"}`} className={buttonClass} onClick={() =>
                setRate({ ...rate, adjustments: rules.filter((_, i) => i !== index) })}><Trash2 className="text-error-500" size={16} /></button>}
            </div></td>
          </tr>)}
          {canEdit && <tr><td colSpan={6}>
            <button type="button" className={buttonClass} disabled={rules.length >= 30} onClick={() => setRate({
              ...rate, adjustments: [...rules, { name: "", enabled: true, operation: "add", basis: "tiers", value: 0 }],
            })}><Plus size={16} /> Add adjustment</button>
          </td></tr>}
          {heading("Hosting")}
          {hostingCharges.map(renderRow)}
          {heading("Tax and optional items")}
          {taxAndOptional.map(renderRow)}
        </tbody>
      </table>
    </div>
  </div>;
}

type OrderCard = "rate" | OrderOptionGroup;

export function OrderOptions({ rate, setRate, columns, titles, onManageColumns, canEdit, onSave }: {
  rate: Rate; setRate: (value: Rate) => void; columns?: InventoryColumns; titles?: OrderOptionTitles;
  onManageColumns: (group: ColumnGroup, title: string) => void; canEdit: boolean; onSave: (group: OrderCard) => Promise<void>;
}) {
  const [saving, setSaving] = useState<OrderCard>();
  const [result, setResult] = useState<{ group: OrderCard; error?: string }>();
  const save = async (group: OrderCard) => {
    if (!canEdit || saving) return;
    setSaving(group);
    setResult(undefined);
    try {
      await onSave(group);
      setResult({ group });
    } catch (error) {
      setResult({ group, error: error instanceof Error ? error.message : "Unable to save this card." });
    } finally {
      setSaving(undefined);
    }
  };
  const saveButton = (group: OrderCard) => canEdit && <button type="button" className={primaryClass}
    onClick={() => void save(group)}>{saving === group ? "Saving…" : "Save"}</button>;
  const feedback = (group: OrderCard) => result?.group === group
    && <InventoryMessage error={result.error} message={result.error ? undefined : "Saved."} />;
  const setValue = <T extends { extra?: ColumnValues }>(row: T, key: string, value: string | number | boolean): T =>
    key.startsWith("custom_") ? { ...row, extra: { ...row.extra, [key]: value } } : { ...row, [key]: value };
  const tableProps = (group: OrderOptionGroup) => ({
    group, current: columns, canEdit, onManageColumns,
    title: titles?.[group] ?? orderOptionTitles[group],
    enabled: rate.groupsEnabled?.[group] ?? rate[group].length > 0,
    onToggle: (enabled: boolean) => setRate({ ...rate, groupsEnabled: { ...rate.groupsEnabled, [group]: enabled } }),
    saveButton: saveButton(group), feedback: feedback(group),
  });
  const rateTitle = titles?.rate ?? orderOptionTitles.rate;
  const units = optionalUnits(rate);
  const rateColumns = columnsFor("rate", columns).filter(({ key }) => !adjustmentRateFields.includes(key));
  const writeRate = (key: string, value: string | number | boolean) => {
    if (key.startsWith("custom_")) setRate({ ...rate, extra: { ...rate.extra, [key]: value } });
    else setRate({ ...rate, [key]: value });
  };
  return <fieldset disabled={!canEdit || Boolean(saving)} className="min-w-0 space-y-4">
    <section className={inventoryCard}>
      <OptionHeader title={rateTitle} enabled={rate.enabled !== false} canEdit={canEdit}
        onToggle={(enabled) => setRate({ ...rate, enabled })} onManageColumns={() => onManageColumns("rate", rateTitle)}
        actions={saveButton("rate")} />
      {feedback("rate")}
      <SettingsTable title={rateTitle} rows={rateColumns.map((column) => ({
        key: column.key,
        label: column.label,
        control: canEdit
          ? <ColumnInput column={column} labelled={false} value={rateColumnValue(rate, column.key)} onChange={(value) => writeRate(column.key, value)} />
          : displayColumn(column, rateColumnValue(rate, column.key)),
      }))} />
      <CalculationRules titles={titles} columns={columns} rate={rate} setRate={setRate} canEdit={canEdit} />
    </section>
    {(["vol", "plans", "years"] as const).map((group) => {
      if (group === "plans") return <OptionsTable key={group} {...tableProps("plans")} rows={rate.plans} addLabel="Add plan"
        add={() => setRate({ ...rate, plans: [...rate.plans, { name: "", max: 1, onb: 0, host: 0, per: 0 }] })}
        update={(index, key, value) => setRate({ ...rate, plans: rate.plans.map((row, i) => i === index ? setValue(row, key, value) : row) })} />;
      const key = group === "years" ? "years" : "minimum";
      const rows = rate[group];
      return <OptionsTable key={group} {...tableProps(group)}
        rows={rows.map(([threshold, discount, extra]) => ({ [key]: threshold, discount, extra }))}
        addLabel={group === "years" ? "Add term" : "Add discount"}
        add={() => setRate({ ...rate, [group]: [...rows, [Math.max(group === "years" ? 0 : -1, ...rows.map(([threshold]) => threshold)) + 1, 0]] })}
        update={(index, field, value) => setRate({ ...rate, [group]: rows.map((row, i): DiscountRow => {
          if (i !== index) return row;
          const [threshold, discount, extra] = row;
          if (field === key) return [Number(value), discount, extra ?? {}];
          if (field === "discount") return [threshold, Number(value), extra ?? {}];
          return [threshold, discount, { ...extra, [field]: value }];
        }) })} />;
    })}
    <OptionsTable {...tableProps("optional")} units={units} rows={rate.optional} addLabel="Add item"
      add={() => setRate({ ...rate, optional: [...rate.optional, { k: crypto.randomUUID(), name: "", rate: 0, unit: "" }] })}
      update={(index, key, value) => setRate({ ...rate, optional: rate.optional.map((row, i) => i === index ? setValue(row, key, value) : row) })}>
      {canEdit && <UnitManager rate={rate} units={units} setRate={setRate} />}
    </OptionsTable>
  </fieldset>;
}

export function CompanySettings({ company, setCompany, columns, onManageColumns, canEdit }: {
  company: Company; setCompany: (company: Company) => void; columns?: InventoryColumns;
  onManageColumns: (group: ColumnGroup, title: string) => void; canEdit: boolean;
}) {
  const companyColumns = columnsFor("company", columns);
  return <section className={inventoryCard}>
    <header className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Document company details</h2>
      {canEdit && <ManageColumnsButton onClick={() => onManageColumns("company", "Company details")} />}</header>
    <SettingsTable title="Company details" rows={companyColumns.map((column) => ({
      key: column.key,
      label: column.label,
      control: canEdit
        ? <ColumnInput column={column} labelled={false} value={company[column.key]}
            onChange={(value) => setCompany({ ...company, [column.key]: typeof value === "boolean" ? value : String(value) })} />
        : displayColumn(column, company[column.key]),
    }))} />
    <Flag label="Use LUT for eligible export and SEZ supplies" checked={company.lut === true} onChange={(lut) => setCompany({ ...company, lut })} />
  </section>;
}
