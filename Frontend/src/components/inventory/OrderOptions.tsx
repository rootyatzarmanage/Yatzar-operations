import { Trash2 } from "lucide-react";
import type { ColumnGroup, ColumnValues, Company, DiscountRow, InventoryColumn, InventoryColumns, Rate } from "@/api/inventory";
import { Flag, buttonClass, inventoryCard, tableClass } from "./InventoryFields";
import { ColumnInput, ManageColumns, columnValue, columnsFor, displayColumn } from "./InventoryColumns";

function OptionsTable({ title, group, rows, current, canEdit, onSaveColumns, add, remove, update, addLabel }: {
  title: string; group: ColumnGroup; rows: (Record<string, unknown> & { extra?: ColumnValues })[];
  current?: InventoryColumns; canEdit: boolean; onSaveColumns: (group: ColumnGroup, columns: InventoryColumn[]) => Promise<void>;
  add: () => void; remove: (index: number) => void; update: (index: number, key: string, value: string | number | boolean) => void; addLabel: string;
}) {
  const columns = columnsFor(group, current);
  return <section className={inventoryCard}>
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold">{title}</h2>
      {canEdit && <ManageColumns group={group} title={title} current={columns} onSave={(next) => onSaveColumns(group, next)} />}
    </header>
    <div className="overflow-x-auto">
      <table className={tableClass}>
        <thead><tr>{columns.map((column) => <th key={column.key}>{column.label}</th>)}{canEdit && <th>Actions</th>}</tr></thead>
        <tbody>{rows.map((row, index) => <tr key={index}>
          {columns.map((column) => <td key={column.key} className="min-w-32">
            {canEdit ? <ColumnInput column={column} labelled={false} value={columnValue(row, column.key)}
              onChange={(value) => update(index, column.key, value)} /> : displayColumn(column, columnValue(row, column.key))}
          </td>)}
          {canEdit && <td className="w-14"><button type="button" className={buttonClass} onClick={() => remove(index)}
            disabled={["plans", "years"].includes(group) && rows.length <= 1} aria-label={`Remove ${title.toLowerCase()} row ${index + 1}`}><Trash2 size={16} /></button></td>}
        </tr>)}</tbody>
      </table>
    </div>
    {canEdit && <button type="button" className={buttonClass} onClick={add}>{addLabel}</button>}
  </section>;
}

export function OrderOptions({ rate, setRate, columns, saveColumns, canEdit }: {
  rate: Rate; setRate: (value: Rate) => void; columns?: InventoryColumns;
  saveColumns: (group: ColumnGroup, columns: InventoryColumn[]) => Promise<void>; canEdit: boolean;
}) {
  const setValue = <T extends { extra?: ColumnValues }>(row: T, key: string, value: string | number | boolean): T =>
    key.startsWith("custom_") ? { ...row, extra: { ...row.extra, [key]: value } } : { ...row, [key]: value };
  const tableProps = { current: columns, canEdit, onSaveColumns: saveColumns };
  const rateColumns = columnsFor("rate", columns);
  const readRate = (key: string) => key.startsWith("tier_") ? rate.tiers[`${key.slice(5, 6).toUpperCase()}${key.slice(6)}` as keyof Rate["tiers"]] : key.startsWith("custom_") ? rate.extra?.[key] : rate[key as keyof Rate];
  const writeRate = (key: string, value: string | number | boolean) => {
    if (key.startsWith("tier_")) { const tier = `${key.slice(5, 6).toUpperCase()}${key.slice(6)}` as keyof Rate["tiers"]; setRate({ ...rate, tiers: { ...rate.tiers, [tier]: Number(value) } }); }
    else if (key.startsWith("custom_")) setRate({ ...rate, extra: { ...rate.extra, [key]: value } });
    else setRate({ ...rate, [key]: value });
  };
  return <>
    <section className={inventoryCard}>
      <header className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Rate card</h2>
        {canEdit && <ManageColumns group="rate" title="Rate card" current={rateColumns} onSave={(next) => saveColumns("rate", next)} />}</header>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {rateColumns.map((column) => <ColumnInput key={column.key} column={column} value={readRate(column.key)} onChange={(value) => writeRate(column.key, value)} />)}
      </div>
      <div className="flex flex-wrap gap-4">
        <Flag label="Offer express delivery" checked={rate.expressOn !== false} onChange={(expressOn) => setRate({ ...rate, expressOn })} />
        <Flag label="Offer existing-file work" checked={rate.existingOn !== false} onChange={(existingOn) => setRate({ ...rate, existingOn })} />
      </div>
    </section>
    <OptionsTable {...tableProps} title="Hosting plans" group="plans" rows={rate.plans} addLabel="Add plan"
      add={() => setRate({ ...rate, plans: [...rate.plans, { name: "", max: 1, onb: 0, host: 0, per: 0 }] })}
      remove={(index) => setRate({ ...rate, plans: rate.plans.filter((_, i) => i !== index) })}
      update={(index, key, value) => setRate({ ...rate, plans: rate.plans.map((row, i) => i === index ? setValue(row, key, value) : row) })} />
    {(["years", "vol"] as const).map((group) => {
      const key = group === "years" ? "years" : "minimum";
      const rows = rate[group];
      return <OptionsTable key={group} {...tableProps} group={group} title={group === "years" ? "Hosting terms" : "Volume discounts"}
        rows={rows.map(([threshold, discount, extra]) => ({ [key]: threshold, discount, extra }))}
        addLabel={group === "years" ? "Add term" : "Add discount"}
        add={() => setRate({ ...rate, [group]: [...rows, [Math.max(group === "years" ? 0 : -1, ...rows.map(([threshold]) => threshold)) + 1, 0]] })}
        remove={(index) => setRate({ ...rate, [group]: rows.filter((_, i) => i !== index) })}
        update={(index, field, value) => setRate({ ...rate, [group]: rows.map((row, i): DiscountRow => {
          if (i !== index) return row;
          const [threshold, discount, extra] = row;
          if (field === key) return [Number(value), discount, extra ?? {}];
          if (field === "discount") return [threshold, Number(value), extra ?? {}];
          return [threshold, discount, { ...extra, [field]: value }];
        }) })} />;
    })}
    <OptionsTable {...tableProps} title="Optional items" group="optional" rows={rate.optional} addLabel="Add item"
      add={() => setRate({ ...rate, optional: [...rate.optional, { k: crypto.randomUUID(), name: "", rate: 0, unit: "" }] })}
      remove={(index) => setRate({ ...rate, optional: rate.optional.filter((_, i) => i !== index) })}
      update={(index, key, value) => setRate({ ...rate, optional: rate.optional.map((row, i) => i === index ? setValue(row, key, value) : row) })} />
  </>;
}

export function CompanySettings({ company, setCompany, columns, saveColumns, canEdit }: {
  company: Company; setCompany: (company: Company) => void; columns?: InventoryColumns;
  saveColumns: (group: ColumnGroup, columns: InventoryColumn[]) => Promise<void>; canEdit: boolean;
}) {
  const companyColumns = columnsFor("company", columns);
  return <section className={inventoryCard}>
    <header className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Document company details</h2>
      {canEdit && <ManageColumns group="company" title="Company details" current={companyColumns} onSave={(next) => saveColumns("company", next)} />}</header>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {companyColumns.map((column) => <ColumnInput key={column.key} column={column} value={company[column.key]} onChange={(value) => setCompany({ ...company, [column.key]: ["yesno", "status"].includes(column.type) ? value as boolean : String(value) })} />)}
    </div>
    <Flag label="Use LUT for eligible export and SEZ supplies" checked={company.lut === true} onChange={(lut) => setCompany({ ...company, lut })} />
  </section>;
}
