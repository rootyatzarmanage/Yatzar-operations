import { useState } from "react";
import { ChevronDown, Download, Plus, Trash2 } from "lucide-react";
import type { ColumnGroup, Company, InventoryColumn, InventoryColumns, OrderOptionTitles, Product, Profile, Rate } from "@/api/inventory";
import { calc, CURRENCIES, inr, OUTCOMES, STAGES, STATES, STEPS } from "./documentEngine";
import { Field, Flag, NumberField, TextField, buttonClass, inputClass, inventoryCard, pricingTableClass, primaryClass } from "./InventoryFields";
import { ColumnInput, columnValue, columnsFor, displayColumn, inventoryColumnLabel, orderOptionTitles, rateColumnValue } from "./InventoryColumns";
import { downloadCsv } from "./DocumentPreview";

export function enabledPricingRate(rate: Rate): Rate {
  return {
    ...rate,
    plans: rate.plans.filter((plan) => plan.enabled !== false),
    years: rate.years.filter(([, , extra]) => extra?.enabled !== false),
    vol: rate.vol.filter(([, , extra]) => extra?.enabled !== false),
    optional: rate.optional.filter((item) => item.enabled !== false),
  };
}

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

function PricingValues({ columns, read }: {
  columns: InventoryColumn[];
  read: (key: string) => unknown;
}) {
  if (!columns.length) return null;
  return <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-lg bg-gray-50 p-3 dark:bg-white/5">
    {columns.map((column) => <div key={column.key} className="min-w-0">
      <dt className="break-words text-xs text-gray-500 dark:text-gray-400">{column.label}</dt>
      <dd className="mt-0.5 break-words text-sm font-medium">{displayColumn(column, read(column.key))}</dd>
    </div>)}
  </dl>;
}

export function RecordPricing({ profile, setProfile, defaults, rate, company, products, columns, titles, readOnly, pricingEnabled }: {
  profile: Profile; setProfile: (profile: Profile) => void; defaults: Record<string, string>;
  rate: Rate; company: Company; products: Product[]; columns?: InventoryColumns;
  titles?: OrderOptionTitles; readOnly: boolean; pricingEnabled: boolean;
}) {
  const [productId, setProductId] = useState("");
  const result = calc(makeClient(profile, defaults, [], ""), rate, company);
  const options = profile.options;
  const { hostingEnabled, termsEnabled } = result;
  const volumeEnabled = rate.groupsEnabled?.vol !== false;
  const optionalEnabled = rate.groupsEnabled?.optional !== false;
  const fields = { ...defaults, ...profile.fields };
  const patchOptions = (patch: Partial<Profile["options"]>) => setProfile({ ...profile, options: { ...options, ...patch } });
  const patchFields = (patch: Record<string, string>) => setProfile({ ...profile, fields: { ...profile.fields, ...patch } });
  const patchProduct = (id: string, patch: Partial<Product>) => setProfile({
    ...profile, products: profile.products.map((product) => product.id === id ? { ...product, ...patch } : product),
  });
  const available = products.filter((item) => item.active !== false && !profile.products.some((selected) => selected.id === item.id));
  const region = fields.region ?? "TN";
  const visibleColumns = (group: ColumnGroup) => columnsFor(group, columns).filter((column) => column.showInPricing !== false);
  const productColumns = visibleColumns("products");
  const rateColumns = visibleColumns("rate");
  const planColumns = visibleColumns("plans");
  const termColumns = visibleColumns("years");
  const volumeColumns = visibleColumns("vol");
  const optionalColumns = visibleColumns("optional");
  const showPlans = hostingEnabled && planColumns.length > 0;
  const showTerms = termsEnabled && termColumns.length > 0;
  const planName = planColumns.find(({ key }) => key === "name");
  const termYears = termColumns.find(({ key }) => key === "years");
  const itemName = optionalColumns.find(({ key }) => key === "name");
  const plan = rate.plans.find(({ name }) => name === options.plan);
  const term = rate.years.find(([years]) => years === options.years);
  const showExisting = rate.existingOn !== false && rateColumns.some(({ key }) => key === "existing");
  const showExpress = rate.expressOn !== false && rateColumns.some(({ key }) => key === "expressPct");
  const title = (group: keyof OrderOptionTitles) => titles?.[group] ?? orderOptionTitles[group];
  const label = (group: ColumnGroup, key: string, fallback: string) => inventoryColumnLabel(columns, group, key, fallback);
  const showSkuSummary = productColumns.some(({ key }) => key === "skus");
  const showBatchSummary = rateColumns.some(({ key }) => key === "batch");
  const productExportColumns = productColumns.map((column) => column.label);
  const productsById = new Map(profile.products.map((product) => [product.id, product]));
  const quoteLines: [string, number][] = [
    ["Content creation", result.creation],
    ...(hostingEnabled ? [
      [label("plans", "onb", "Onboarding"), result.onboarding],
      [label("plans", "host", titles?.plans ?? "Hosting"), result.hosting],
    ] as [string, number][] : []),
    ["Subtotal", result.subtotal],
    ...result.taxLines.map(({ label, amt }): [string, number] => [label, amt]),
  ];
  const milestones: [string, number][] = [["Milestone 1", result.m1], ["Milestone 2", result.m2]];
  if (hostingEnabled) milestones.push(["Milestone 3", result.m3]);

  return <div className="space-y-4">
    <fieldset disabled={readOnly} className={`${inventoryCard} min-w-0`}>
      <h2 className="font-medium">Selected products</h2>
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-full sm:max-w-xs">
          <Field label="Catalog product"><select className={inputClass} value={productId} onChange={(event) => setProductId(event.target.value)}>
            <option value="">Choose a product</option>{available.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
          </select></Field>
        </div>
        <button type="button" className={primaryClass} disabled={!productId} onClick={() => {
          const item = available.find((product) => product.id === productId);
          if (item) setProfile({ ...profile, products: [...profile.products, item] });
          setProductId("");
        }}><Plus size={16} />{pricingEnabled ? "Add to pricing" : "Add product"}</button>
      </div>
      <div className="overflow-x-auto"><table className={pricingTableClass} aria-label="Selected products">
        <thead><tr>{productColumns.map((column) => <th key={column.key} scope="col">{column.label}</th>)}
          {pricingEnabled && <><th scope="col">Tier</th><th scope="col" className="whitespace-nowrap text-right">Line total</th></>}
          <th scope="col" className="w-1 text-center">Actions</th>
        </tr></thead>
        <tbody>{profile.products.map((product, index) => <tr key={product.id}>
          {productColumns.map((column) => <td key={column.key} className={column.type === "yesno" ? "text-center" : undefined}>
            {["q1", "q2", "skus", "formats"].includes(column.key)
              ? <div className={column.type === "number" ? "w-16" : undefined}>
                <ColumnInput column={{ ...column, label: `${product.name} ${column.label}` }} labelled={false} value={columnValue(product, column.key)}
                  onChange={(value) => patchProduct(product.id, { [column.key]: value })} />
              </div> : displayColumn(column, columnValue(product, column.key))}
          </td>)}
          {pricingEnabled && <><td>{result.items[index]?.tier}</td>
          <td className="whitespace-nowrap text-right tabular-nums">{inr(result.items[index]?.line ?? 0)}</td></>}
          <td className="text-center"><button type="button" className={buttonClass}
            aria-label={`Remove ${product.name}`} title={`Remove ${product.name}`}
            onClick={() => setProfile({ ...profile, products: profile.products.filter((item) => item.id !== product.id) })}>
            <Trash2 size={15} />
          </button></td>
        </tr>)}
        {!profile.products.length && <tr><td colSpan={productColumns.length + (pricingEnabled ? 3 : 1)} className="text-center text-gray-500">No products selected.</td></tr>}</tbody>
      </table></div>
    </fieldset>
    {pricingEnabled ? <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <fieldset disabled={readOnly} className="min-w-0 space-y-4">
        {(showPlans || showTerms) &&
          <div className={`grid items-start gap-4 ${showPlans && showTerms ? "md:grid-cols-2" : ""}`}>
            {showPlans && <section className={inventoryCard}>
              <h2 className="font-medium">{title("plans")}</h2>
              {planName && <Field label={planName.label}><select className={inputClass} value={options.plan} onChange={(event) => patchOptions({ plan: event.target.value })}>
                {rate.plans.map(({ name }) => <option key={name}>{name}</option>)}
              </select></Field>}
              {plan && <PricingValues columns={planColumns.filter(({ key }) => key !== "name")} read={(key) => columnValue(plan, key)} />}
            </section>}
            {showTerms && <section className={inventoryCard}>
              <h2 className="font-medium">{title("years")}</h2>
              {termYears && <Field label={termYears.label}><select className={inputClass} value={options.years} onChange={(event) => patchOptions({ years: Number(event.target.value) })}>
                {rate.years.map(([years]) => <option key={years}>{years}</option>)}
              </select></Field>}
              {term && <PricingValues columns={termColumns.filter(({ key }) => key !== "years")}
                read={(key) => columnValue({ discount: term[1], extra: term[2] }, key)} />}
            </section>}
          </div>}
        {rateColumns.length > 0 && <section className={inventoryCard}>
          <h2 className="font-medium">{title("rate")}</h2>
          {(showExisting || showExpress) && <div className="flex flex-wrap items-end gap-4">
            {showExisting && <div className="w-full sm:max-w-56"><NumberField label={label("rate", "existing", "Existing objects")} value={options.existing}
              onChange={(existing) => patchOptions({ existing: Math.max(0, existing) })} /></div>}
            {showExpress && <div className="py-2"><Flag label={label("rate", "expressPct", "Express delivery")} checked={options.express} onChange={(express) => patchOptions({ express })} /></div>}
          </div>}
          <details className="group">
            <summary className="mb-3 flex cursor-pointer list-none items-center gap-1 text-sm font-medium text-gray-700 dark:text-gray-300">
              <ChevronDown size={16} className="-rotate-90 group-open:rotate-0" />Rates and terms
            </summary>
            <PricingValues columns={rateColumns} read={(key) => rateColumnValue(rate, key)} />
          </details>
        </section>}
        {volumeEnabled && volumeColumns.length > 0 && rate.vol.length > 0 && <section className={inventoryCard}>
          <h2 className="font-medium">{title("vol")}</h2>
          <div className="overflow-x-auto"><table className={pricingTableClass} aria-label={title("vol")}>
            <thead><tr>{volumeColumns.map((column) => <th key={column.key} scope="col">{column.label}</th>)}</tr></thead>
            <tbody>{rate.vol.map(([minimum, discount, extra]) => <tr key={minimum}>
              {volumeColumns.map((column) => <td key={column.key}>{displayColumn(column, columnValue({ minimum, discount, extra }, column.key))}</td>)}
            </tr>)}</tbody>
          </table></div>
        </section>}
        {optionalEnabled && optionalColumns.length > 0 && rate.optional.length > 0 && <section className={inventoryCard}>
          <h2 className="font-medium">{title("optional")}</h2>
          <div className="overflow-x-auto"><table className={pricingTableClass} aria-label={title("optional")}>
            <thead><tr>{optionalColumns.map((column) => <th key={column.key} scope="col">{column.label}</th>)}
              {itemName && <th scope="col" className="w-24">Quantity</th>}
            </tr></thead>
            <tbody>{rate.optional.map((item) => <tr key={item.k}>
              {optionalColumns.map((column) => <td key={column.key}>{displayColumn(column, columnValue(item, column.key))}</td>)}
              {itemName && <td>
                <input type="number" min={0} step={1} aria-label={`${item.name} quantity`} className={`${inputClass} min-w-16`}
                  value={options.optional[item.k] ?? 0}
                  onChange={(event) => patchOptions({ optional: { ...options.optional, [item.k]: Math.max(0, Number(event.target.value)) } })} />
              </td>}
            </tr>)}</tbody>
          </table></div>
        </section>}
        <section className={inventoryCard}>
          <h2 className="font-medium">Region and tax</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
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
          </div>
          {region !== "INTL" && <Flag label="SEZ unit" checked={fields.sez === "true"} onChange={(sez) => patchFields({ sez: String(sez) })} />}
        </section>
      </fieldset>
      <section className={`${inventoryCard} min-w-0 xl:sticky xl:top-24`}>
        <h2 className="font-medium">Quote summary</h2>
        {result.overPlan && <p className="rounded-lg bg-warning-50 p-3 text-sm text-warning-700 dark:bg-warning-500/10 dark:text-warning-300">
          Plan capacity exceeded. Suggested plan {result.suggested}.
        </p>}
        <dl className="space-y-2 text-sm">
          {quoteLines.map(([label, amount]) => <div key={label} className="flex justify-between gap-2">
            <dt className="text-gray-600 dark:text-gray-400">{label}</dt><dd className="tabular-nums">{inr(amount)}</dd>
          </div>)}
          <div className="flex items-center justify-between gap-2 border-t border-gray-200 pt-3 font-semibold dark:border-gray-800">
            <dt>Total</dt><dd className="text-lg tabular-nums">{inr(result.total)}</dd>
          </div>
        </dl>
        {optionalEnabled && rate.optional.length > 0 && <p className="flex justify-between gap-2 rounded-lg bg-gray-50 p-3 text-sm dark:bg-white/5">
          <span>{title("optional")}</span><span className="tabular-nums">{inr(result.optTotal)}</span>
        </p>}
        <dl className="space-y-2 border-t border-gray-200 pt-3 text-sm dark:border-gray-800">
          {milestones.map(([label, amount]) => <div key={label} className="flex justify-between gap-2">
            <dt className="text-gray-600 dark:text-gray-400">{label}</dt><dd className="tabular-nums">{inr(amount)}</dd>
          </div>)}
        </dl>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          {result.n} products
          {showSkuSummary && ` · ${result.skus} ${label("products", "skus", "SKUs")}`}
          {showBatchSummary && ` · ${result.batches} batches`}
          {` · ${result.days} working days`}
        </p>
        <button type="button" className={buttonClass} onClick={() => downloadCsv([
          [...productExportColumns, "Tier", "Amount (INR)"],
          ...result.items.map((item) => {
            const product = productsById.get(item.id);
            const values = productColumns.map((column) => {
              const value = product && columnValue(product, column.key);
              return value == null ? "" : typeof value === "number" && column.type === "number" ? value : displayColumn(column, value);
            });
            return [...values, item.tier, item.line];
          }),
          ...quoteLines.map(([name, amount]) => [name, ...productExportColumns.map(() => ""), amount]),
          ["Total", ...productExportColumns.map(() => ""), result.total],
        ], "inventory-quote")}><Download size={16} />Export pricing</button>
      </section>
    </div> : <p className="px-1 text-sm text-gray-500">Enable a rate card in Products → Order options to calculate prices.</p>}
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
