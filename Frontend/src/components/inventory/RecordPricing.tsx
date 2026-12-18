import { useState } from "react";
import type { Company, InventoryColumns, Product, Profile, Rate } from "@/api/inventory";
import { calc, CURRENCIES, inr, OUTCOMES, STAGES, STATES, STEPS } from "./documentEngine";
import { Field, Flag, NumberField, TextField, buttonClass, inputClass, inventoryCard, tableClass } from "./InventoryFields";
import { ColumnInput, columnValue, columnsFor, displayColumn } from "./InventoryColumns";
import { downloadCsv } from "./DocumentPreview";

export function makeClient(profile: Profile, defaults: Record<string, string>, docs: {
  code: string; reference: string; revision: number; status: string; issued_at: string; versioned: boolean; meta: Record<string, string | boolean>;
}[], customerId: string): Record<string, unknown> & {
  products: Product[]; opt: Profile["options"]; steps: Profile["steps"]; batches: Profile["batches"]; params: Profile["params"];
} {
  return {
    region: "TN", stateCode: "33", currency: "INR", ...defaults, ...profile.fields,
    sez: profile.fields.sez === "true", custNo: customerId,
    products: profile.products, opt: profile.options, steps: profile.steps, batches: profile.batches, params: profile.params,
    docs: (Array.isArray(docs) ? docs : []).filter((doc) => doc && typeof doc === "object").map((doc) => ({ ...doc, ref: doc.reference, rev: doc.revision,
      date: String(doc.issued_at ?? "").slice(0, 10) })),
  };
}

export function RecordPricing({ profile, setProfile, defaults, rate, company, products, columns, readOnly }: {
  profile: Profile; setProfile: (profile: Profile) => void; defaults: Record<string, string>;
  rate: Rate; company: Company; products: Product[]; columns?: InventoryColumns; readOnly: boolean;
}) {
  const [productId, setProductId] = useState("");
  const client = makeClient(profile, defaults, [], "");
  const result = calc(client, rate, company);
  const options = profile.options;
  const fields = { ...defaults, ...profile.fields };
  const patchOptions = (patch: Partial<Profile["options"]>) => setProfile({ ...profile, options: { ...options, ...patch } });
  const patchFields = (patch: Record<string, string>) => setProfile({ ...profile, fields: { ...profile.fields, ...patch } });
  const patchProduct = (id: string, patch: Partial<Product>) => setProfile({
    ...profile, products: profile.products.map((product) => product.id === id ? { ...product, ...patch } : product),
  });
  const available = products.filter((item) => item.active && !profile.products.some((selected) => selected.id === item.id));
  const region = fields.region ?? "TN";
  const productColumns = columnsFor("products", columns);
  const columnLabel = (group: "plans" | "years" | "optional", key: string, fallback: string) =>
    columnsFor(group, columns).find((column) => column.key === key)?.label ?? fallback;
  const planInfo = rate.plans.find((plan) => plan.name === options.plan);
  const termInfo = rate.years.find(([years]) => years === options.years)?.[2];
  const details = (group: "plans" | "years" | "optional", row: Parameters<typeof columnValue>[0]) =>
    columnsFor(group, columns).filter((column) => column.key.startsWith("custom_") && columnValue(row, column.key) != null)
      .map((column) => `${column.label}: ${displayColumn(column, columnValue(row, column.key))}`).join(" · ");
  return <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_19rem]">
    <fieldset disabled={readOnly} className="min-w-0 space-y-4">
      <section className={inventoryCard}>
        <h2 className="font-semibold">Selected products</h2>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Catalog product"><select className={inputClass} value={productId} onChange={(event) => setProductId(event.target.value)}>
            <option value="">Choose a product</option>{available.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
          </select></Field>
          <button type="button" className={buttonClass} disabled={!productId} onClick={() => {
            const item = available.find((product) => product.id === productId);
            if (item) setProfile({ ...profile, products: [...profile.products, item] });
            setProductId("");
          }}>Add to pricing</button>
        </div>
        <div className="overflow-x-auto"><table className={tableClass}>
          <thead><tr>{productColumns.map((column) => <th key={column.key}>{column.label}</th>)}<th>Tier</th><th>Line total</th><th>Actions</th></tr></thead>
          <tbody>{profile.products.map((product, index) => <tr key={product.id}>
            {productColumns.map((column) => <td key={column.key} className="min-w-24">
              {["q1", "q2", "skus", "formats"].includes(column.key)
                ? <ColumnInput column={{ ...column, label: `${product.name} ${column.label}` }} labelled={false} value={columnValue(product, column.key)}
                  onChange={(value) => patchProduct(product.id, { [column.key]: value })} />
                : displayColumn(column, columnValue(product, column.key))}
            </td>)}
            <td>{result.items[index]?.tier}</td>
            <td className="whitespace-nowrap">{inr(result.items[index]?.line ?? 0)}</td>
            <td><button type="button" className={buttonClass} aria-label={`Remove ${product.name}`}
              onClick={() => setProfile({ ...profile, products: profile.products.filter((item) => item.id !== product.id) })}>Remove</button></td>
          </tr>)}
          {!profile.products.length && <tr><td colSpan={productColumns.length + 3} className="text-gray-500">No products selected.</td></tr>}</tbody>
        </table></div>
      </section>
      <section className={inventoryCard}>
        <h2 className="font-semibold">Order options</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={columnLabel("plans", "name", "Hosting plan")}><select className={inputClass} value={options.plan} onChange={(event) => patchOptions({ plan: event.target.value })}>
            {rate.plans.map((plan) => <option key={plan.name}>{plan.name}</option>)}
          </select></Field>
          <Field label={columnLabel("years", "years", "Term (years)")}><select className={inputClass} value={options.years} onChange={(event) => patchOptions({ years: Number(event.target.value) })}>
            {rate.years.map(([years]) => <option key={years}>{years}</option>)}
          </select></Field>
          {rate.existingOn !== false && <NumberField label="Existing objects" value={options.existing} onChange={(existing) => patchOptions({ existing: Math.max(0, existing) })} />}
        </div>
        {rate.expressOn !== false && <Flag label="Express delivery" checked={options.express} onChange={(express) => patchOptions({ express })} />}
        {planInfo && details("plans", planInfo) && <p className="text-sm text-gray-500">{details("plans", planInfo)}</p>}
        {termInfo && details("years", { extra: termInfo }) && <p className="text-sm text-gray-500">{details("years", { extra: termInfo })}</p>}
        {rate.optional.length > 0 && <div className="grid gap-3 sm:grid-cols-2">
          {rate.optional.map((item) => <NumberField key={item.k} label={`${item.name} (${item.unit || "quantity"})${details("optional", item) ? ` · ${details("optional", item)}` : ""}`}
            value={options.optional[item.k] ?? 0} onChange={(value) => patchOptions({ optional: { ...options.optional, [item.k]: Math.max(0, value) } })} />)}
        </div>}
      </section>
      <section className={inventoryCard}>
        <h2 className="font-semibold">Region and tax</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Region"><select className={inputClass} value={region}
            onChange={(event) => patchFields({ region: event.target.value, stateCode: event.target.value === "TN" ? "33" : "" })}>
            <option value="TN">India · Tamil Nadu</option><option value="IN">India · Other state</option><option value="INTL">International</option>
          </select></Field>
          {region === "IN" && <Field label="State"><select className={inputClass} value={fields.stateCode ?? ""} onChange={(event) => patchFields({ stateCode: event.target.value })}>
            <option value="">Choose a state</option>{Object.entries(STATES).filter(([code]) => code !== "33").map(([code, state]) => <option value={code} key={code}>{state}</option>)}
          </select></Field>}
          {region === "INTL" ? <>
            <TextField label="Country" value={fields.country ?? ""} onChange={(country) => patchFields({ country })} />
            <TextField label="Tax or registration ID" value={fields.taxId ?? ""} onChange={(taxId) => patchFields({ taxId })} />
          </> : <TextField label="GSTIN" value={fields.gstin ?? ""} onChange={(gstin) => patchFields({ gstin })} />}
          <Field label="Currency"><select className={inputClass} value={fields.currency ?? "INR"} onChange={(event) => patchFields({ currency: event.target.value })}>
            {CURRENCIES.map((currency) => <option key={currency}>{currency}</option>)}
          </select></Field>
          {fields.currency && fields.currency !== "INR" && <NumberField label="INR per unit" value={Number(fields.fx) || 0} step={0.0001}
            onChange={(value) => patchFields({ fx: String(Math.max(0, value)) })} />}
          {region !== "INTL" && <Flag label="SEZ unit" checked={fields.sez === "true"} onChange={(sez) => patchFields({ sez: String(sez) })} />}
        </div>
      </section>
    </fieldset>
    <section className={inventoryCard}>
      <h2 className="font-semibold">Quote summary</h2>
      {result.overPlan && <p className="text-sm text-warning-700 dark:text-warning-300">Plan capacity exceeded. Suggested plan {result.suggested}.</p>}
      <dl className="space-y-2 text-sm">
        {([
          ["Content creation", result.creation], ["Onboarding", result.onboarding], ["Hosting", result.hosting],
          ["Subtotal", result.subtotal], ...result.taxLines.map((line) => [line.label, line.amt] as const),
          ["Total", result.total], ["Optional items", result.optTotal],
          ["Milestone 1", result.m1], ["Milestone 2", result.m2], ["Milestone 3", result.m3],
        ] as const).map(([label, value]) => <div key={label} className={`flex justify-between gap-3 ${label === "Total" ? "border-t pt-2 font-semibold dark:border-gray-800" : ""}`}><dt>{label}</dt><dd>{inr(value)}</dd></div>)}
      </dl>
      <p className="text-sm text-gray-500">{result.n} products · {result.skus} SKUs · {result.batches} batches · {result.days} working days</p>
      <button type="button" className={buttonClass} onClick={() => downloadCsv([
        ["Product", "Tier", "SKUs", "Extra formats", "Amount (INR)"], ...result.items.map((item) => [item.name, item.tier, item.skus, item.formats, item.line]),
        ["Creation", "", "", "", result.creation], ["Onboarding", "", "", "", result.onboarding], ["Hosting", "", "", "", result.hosting],
        ["Subtotal", "", "", "", result.subtotal], ...result.taxLines.map((item) => [item.label, "", "", "", item.amt]),
        ["Total", "", "", "", result.total],
      ], "inventory-quote")}>Export pricing</button>
    </section>
  </div>;
}

export function RecordProgress({ profile, setProfile, readOnly, openDocument, documentCodes, batchTotal }: {
  profile: Profile; setProfile: (profile: Profile) => void; readOnly: boolean;
  openDocument: (code: string) => void; documentCodes: string[]; batchTotal: number;
}) {
  const applicable = STEPS.filter((step) => !profile.steps[step.k]?.na);
  const done = applicable.filter((step) => profile.steps[step.k]?.done).length;
  const percent = Math.round((done / (applicable.length || 1)) * 100);
  const next = applicable.find((step) => !profile.steps[step.k]?.done);
  const change = (key: string, patch: Profile["steps"][string]) => setProfile({
    ...profile, steps: { ...profile.steps, [key]: { ...profile.steps[key], ...patch } },
  });
  return <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_17rem]">
    <div className="space-y-4">
      {STAGES.map((stage) => <section className={inventoryCard} key={stage}>
        <h2 className="font-semibold">{stage}</h2>
        {STEPS.filter((step) => step.ph === stage).map((step) => {
          const value = profile.steps[step.k] ?? {};
          return <div key={step.k} className="space-y-2 border-t border-gray-100 pt-3 dark:border-gray-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Flag label={step.t} checked={Boolean(value.done)} disabled={readOnly || value.na}
                onChange={(active) => change(step.k, { done: active, date: active ? new Date().toISOString().slice(0, 10) : "" })} />
              {step.optional && <Flag label="Not applicable" checked={Boolean(value.na)} disabled={readOnly}
                onChange={(na) => change(step.k, { na, ...(na ? { done: false, date: "" } : {}) })} />}
              {step.doc && documentCodes.includes(step.doc) && <button type="button" className={buttonClass} onClick={() => openDocument(step.doc!)}>Open template</button>}
            </div>
            {value.date && <p className="text-xs text-gray-500">Completed {value.date}</p>}
            <TextField label="Note" value={value.note ?? ""} disabled={readOnly} onChange={(note) => change(step.k, { note })} />
            {step.batches && <fieldset disabled={readOnly} className="grid gap-2 sm:grid-cols-2">
              <NumberField label={`Delivered batches (${batchTotal} planned)`} value={profile.batches.delivered}
                onChange={(delivered) => setProfile({ ...profile, batches: { ...profile.batches, delivered: Math.max(0, delivered) } })} />
              <NumberField label="Approved batches" value={profile.batches.approved}
                onChange={(approved) => setProfile({ ...profile, batches: { ...profile.batches, approved: Math.max(0, approved) } })} />
            </fieldset>}
          </div>;
        })}
      </section>)}
    </div>
    <section className={inventoryCard}>
      <h2 className="font-semibold">{percent}% complete</h2>
      <progress className="w-full accent-brand-500" max={100} value={percent} aria-label="Workflow completion" />
      {next && <p className="text-sm text-gray-500">Next · {next.t}</p>}
      <Field label="Outcome"><select className={inputClass} value={profile.outcome} disabled={readOnly} onChange={(event) => setProfile({ ...profile, outcome: event.target.value })}>
        <option value="">Choose an outcome</option>{OUTCOMES.map((outcome) => <option key={outcome}>{outcome}</option>)}
      </select></Field>
    </section>
  </div>;
}
