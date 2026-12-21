import { useState, type ReactNode } from "react";
import type { ColumnGroup, ColumnValues, Company, DiscountRow, InventoryColumns, OrderOptionGroup, OrderOptionTitles, Rate } from "@/api/inventory";
import { Flag, InventoryMessage, buttonClass, inventoryCard, pricingTableClass, primaryClass } from "./InventoryFields";
import { ColumnInput, ManageColumnsButton, columnValue, columnsFor, displayColumn, orderOptionTitles, rateColumnValue, rateTierKey } from "./InventoryColumns";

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

function OptionsTable({ title, group, rows, current, canEdit, onManageColumns, enabled, onToggle, add, update, addLabel, saveButton, feedback }: {
  title: string; group: OrderOptionGroup; rows: (Record<string, unknown> & { extra?: ColumnValues })[];
  current?: InventoryColumns; canEdit: boolean; onManageColumns: (group: ColumnGroup, title: string) => void;
  enabled: boolean; onToggle: (enabled: boolean) => void;
  add: () => void; update: (index: number, key: string, value: string | number | boolean) => void; addLabel: string;
  saveButton: ReactNode; feedback: ReactNode;
}) {
  const columns = columnsFor(group, current);
  return <section className={inventoryCard}>
    <OptionHeader title={title} enabled={enabled} onToggle={onToggle} canEdit={canEdit}
      onManageColumns={() => onManageColumns(group, title)} actions={saveButton} />
    {feedback}
    <div className="overflow-x-auto">
      <table className={pricingTableClass} aria-label={title}>
        <thead><tr>{columns.map((column) => <th key={column.key} scope="col">{column.label}</th>)}</tr></thead>
        <tbody>{rows.map((row, index) => <tr key={index}>
          {columns.map((column) => <td key={column.key} className="min-w-32">
            {canEdit ? <ColumnInput column={column} labelled={false} value={columnValue(row, column.key)}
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
  const rateColumns = columnsFor("rate", columns);
  const writeRate = (key: string, value: string | number | boolean) => {
    if (key.startsWith("tier_")) setRate({ ...rate, tiers: { ...rate.tiers, [rateTierKey(key)]: Number(value) } });
    else if (key.startsWith("custom_")) setRate({ ...rate, extra: { ...rate.extra, [key]: value } });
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
      <div className="flex flex-wrap gap-4">
        <Flag label="Offer express delivery" checked={rate.expressOn !== false} onChange={(expressOn) => setRate({ ...rate, expressOn })} />
        <Flag label="Offer existing-file work" checked={rate.existingOn !== false} onChange={(existingOn) => setRate({ ...rate, existingOn })} />
      </div>
    </section>
    <OptionsTable {...tableProps("plans")} rows={rate.plans} addLabel="Add plan"
      add={() => setRate({ ...rate, plans: [...rate.plans, { name: "", max: 1, onb: 0, host: 0, per: 0 }] })}
      update={(index, key, value) => setRate({ ...rate, plans: rate.plans.map((row, i) => i === index ? setValue(row, key, value) : row) })} />
    {(["years", "vol"] as const).map((group) => {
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
    <OptionsTable {...tableProps("optional")} rows={rate.optional} addLabel="Add item"
      add={() => setRate({ ...rate, optional: [...rate.optional, { k: crypto.randomUUID(), name: "", rate: 0, unit: "" }] })}
      update={(index, key, value) => setRate({ ...rate, optional: rate.optional.map((row, i) => i === index ? setValue(row, key, value) : row) })} />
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
