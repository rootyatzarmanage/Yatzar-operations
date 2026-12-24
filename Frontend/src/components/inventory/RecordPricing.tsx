import { useState } from "react";
import { ChevronDown, Download, Plus, Trash2 } from "lucide-react";
import type { ColumnGroup, Company, InventoryColumn, InventoryColumns, OrderOptionTitles, Product, Profile, Rate } from "@/api/inventory";
import { adjustmentOperation, calc, CURRENCIES, DEFAULT_RATE, inr, pct, STATES, unitQuantities, ruleCondition, adjustmentBases, isPercentage } from "./documentEngine";
import { Field, Flag, NumberField, TextField, buttonClass, inputClass, inventoryCard, pricingTableClass, primaryClass } from "./InventoryFields";
import { ColumnInput, columnValue, columnsFor, displayColumn, inventoryColumnLabel, orderOptionTitles, rateColumnValue } from "./InventoryColumns";
import { effectivePricingRates } from "./pricingFormulaSettings";
import { downloadCsv } from "./DocumentPreview";

export function enabledPricingRate(rate?: Rate | null): Rate {
  if (!rate || rate.enabled === false) {
    return { ...DEFAULT_RATE, ...rate, enabled: false, plans: [], vol: [], years: [], optional: [] };
  }
  return effectivePricingRates({
    ...rate,
    plans: rate.plans.filter((plan) => plan.enabled !== false),
    years: rate.years.filter(([, , extra]) => extra?.enabled !== false),
    vol: rate.vol.filter(([, , extra]) => extra?.enabled !== false),
    optional: rate.optional.filter((item) => item.enabled !== false),
  });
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
  const [newName, setNewName] = useState("");
  const atLimit = profile.products.length >= 500;
  const result = calc(makeClient(profile, defaults, [], ""), rate, company);
  const options = profile.options;
  const { hostingEnabled, termsEnabled } = result;
  const volumeEnabled = rate.groupsEnabled?.vol !== false;
  const optionalEnabled = rate.groupsEnabled?.optional !== false && !rate.disabledPricingRules?.includes("optional");
  const fields = { ...defaults, ...profile.fields };
  const patchOptions = (patch: Partial<Profile["options"]>) => setProfile({ ...profile, options: { ...options, ...patch } });
  const patchFields = (patch: Record<string, string>) => setProfile({ ...profile, fields: { ...profile.fields, ...patch } });
  const patchProduct = (id: string, patch: Partial<Product>) => setProfile({
    ...profile, products: profile.products.map((product) => product.id === id ? { ...product, ...patch } : product),
  });
  const catalogIds = new Set(products.map((item) => item.id));
  const productsById = new Map(profile.products.map((product) => [product.id, product]));
  const available = products.filter((item) => item.active !== false && !productsById.has(item.id));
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
  const customHostingTerm = !termsEnabled && rate.customOrderTabs?.some((tab) => tab.enabled && tab.target === "hosting");
  const selectableTabs = (rate.customOrderTabs ?? []).filter((tab) => tab.enabled && tab.target === "optional" && tab.customerQuantity);
  const planName = planColumns.find(({ key }) => key === "name");
  const termYears = termColumns.find(({ key }) => key === "years");
  const itemName = optionalColumns.find(({ key }) => key === "name");
  const plan = result.plan;
  const onboardingColumn = planColumns.find(({ key }) => key === "onb");
  const discountColumn = termColumns.find(({ key }) => key === "discount");
  const selectedExtras = result.optional.filter((item) => item.selected);
  const activeRules = rate.adjustments?.filter((rule) => rule.enabled !== false) ?? [];
  const appliedAmounts = new Map(result.adjustments.filter((row) => row.index !== undefined).map((row) => [row.index!, row.amount]));
  const term = rate.years.find(([years]) => years === options.years);
  const showExisting = rate.existingOn !== false && rateColumns.some(({ key }) => key === "existing");
  const showExpress = rate.expressOn !== false && rateColumns.some(({ key }) => key === "expressPct");
  const title = (group: keyof OrderOptionTitles) => titles?.[group] ?? orderOptionTitles[group];
  const label = (group: ColumnGroup, key: string, fallback: string) => inventoryColumnLabel(columns, group, key, fallback);
  const skuLabel = label("products", "skus", result.skus === 1 ? "SKU" : "SKUs");
  const showSkuSummary = productColumns.some(({ key }) => key === "skus");
  const showBatchSummary = rateColumns.some(({ key }) => key === "batch");
  const productExportColumns = productColumns.map((column) => column.label);
  const quoteLines: [string, number][] = [
    ["Product tiers", result.tiers],
  ];
  if (result.skuAmt && rate.pricingFormulas?.sku) quoteLines.push([label("rate", "sku", "Extra SKUs") + " · Formula", result.skuAmt]);
  else if (!rate.pricingFormulas?.sku && result.extraSkus) quoteLines.push([`${rate.skuMode === "once" ? "SKU surcharge" : label("rate", "sku", "Extra " + label("products", "skus", "SKUs"))} · ${result.skuUnits} × ${inr(rate.sku)}`, result.skuAmt]);
  if (result.fmtAmt && rate.pricingFormulas?.formats) quoteLines.push([label("products", "formats", "Extra formats") + " · Formula", result.fmtAmt]);
  else if (!rate.pricingFormulas?.formats && result.fmtCount) quoteLines.push([`${label("products", "formats", "Extra formats")} × ${result.fmtCount} (${pct(rate.fmtPct)})`, result.fmtAmt]);
  const customVolumeLines = result.customOrderLines.filter(({ target }) => target === "volume");
  if (result.disc || customVolumeLines.length) quoteLines.push(["Creation subtotal", result.creationSub]);
  if (result.disc) quoteLines.push([`${title("vol")} (${rate.pricingFormulas?.volume ? "Formula" : pct(result.discPct) + " of " + inr(result.volumeBase)})`, -result.disc]);
  for (const line of customVolumeLines) quoteLines.push([line.label, line.amount]);
  if (result.express) quoteLines.push([`Express (${rate.pricingFormulas?.express ? "Formula" : pct(rate.expressPct) + " of " + inr(result.expressBase)})`, result.express]);
  if (result.existing) quoteLines.push([label("rate", "existing", "Existing files"), result.existing]);
  for (const rule of result.adjustments) quoteLines.push([rule.base === undefined ? `${rule.label} · ${rule.basis}` : `${rule.label} · ${rule.base.toLocaleString("en-IN", { maximumFractionDigits: 2 })} × ${rule.rate} · ${rule.basis}`, rule.amount]);
  quoteLines.push(["Content creation", result.creation]);
  if (hostingEnabled) {
    quoteLines.push([`${label("plans", "onb", "Onboarding")} · ${result.onboardingPlan?.name}`, result.baseOnboarding],
      [`${label("plans", "host", title("plans"))} · ${plan?.name}`, result.hostingGross]);
    if (result.hostingDisc) quoteLines.push([`${adjustmentOperation(rate, "term") === "add" ? "Hosting term surcharge" : "Hosting discount"} (${rate.pricingFormulas?.term ? "Formula" : pct(result.yDisc)})`, -result.hostingDisc]);
  }
  for (const line of result.customOrderLines) {
    if (line.target === "hosting" || line.target === "onboarding") quoteLines.push([line.label, line.amount]);
  }
  const customOptionalItems = result.customOrderLines.filter(({ target }) => target === "optional");
  quoteLines.push(["Subtotal", result.subtotal]);
  for (const line of result.taxLines) quoteLines.push([line.label, line.amt]);
  const milestones: [string, number][] = [["Milestone 1", result.m1], ["Milestone 2", result.m2]];
  if (result.hostingPayable) milestones.push(["Milestone 3", result.m3]);

  return <div className="space-y-4">
    {pricingEnabled && result.formulaErrors.length > 0 && <div role="alert"
      className="rounded-lg border border-error-200 bg-error-50 p-3 text-sm text-error-700 dark:border-error-800 dark:bg-error-500/10 dark:text-error-300">
      <p className="font-medium">Check the pricing formulas before issuing documents.</p>
      <ul className="ml-5 list-disc">{result.formulaErrors.map((message) => <li key={message}>{message}</li>)}</ul>
    </div>}
    <fieldset disabled={readOnly} className={`${inventoryCard} min-w-0`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-medium">Selected products ({profile.products.length})</h2>
        {pricingEnabled && <span className="text-sm font-medium tabular-nums text-brand-700 dark:text-brand-300">
          Net creation {inr(result.creation)} · Total {inr(result.total)}
        </span>}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-full sm:max-w-xs">
          <Field label="Catalog product"><select className={inputClass} value={productId} onChange={(event) => setProductId(event.target.value)}>
            <option value="">Choose a product</option>{available.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
          </select></Field>
        </div>
        <button type="button" className={primaryClass} disabled={!productId || atLimit} onClick={() => {
          const item = available.find((product) => product.id === productId);
          if (item) setProfile({ ...profile, products: [...profile.products, item] });
          setProductId("");
        }}><Plus size={16} />{pricingEnabled ? "Add to pricing" : "Add product"}</button>
        {available.length > 1 && available.length + profile.products.length <= 500 &&
          <button type="button" className={buttonClass} onClick={() => {
            setProfile({ ...profile, products: [...profile.products, ...available] });
            setProductId("");
          }}>Add all remaining ({available.length})</button>}
      </div>
      {!readOnly && !atLimit && <details>
        <summary className="cursor-pointer text-sm font-medium text-brand-600 dark:text-brand-400">Add a product just for this record</summary>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <Field label={label("products", "name", "Product name")}>
            <input className={inputClass} value={newName} maxLength={150} onChange={(event) => setNewName(event.target.value)} />
          </Field>
          <button type="button" className={buttonClass} disabled={!newName.trim()} onClick={() => {
            const product: Product = { id: crypto.randomUUID(), name: newName.trim(), model: "", category: "", description: "",
              skus: 1, formats: 0, q1: "N", q2: "N", active: true };
            setProfile({ ...profile, products: [...profile.products, product] });
            setNewName("");
          }}><Plus size={16} />Add product</button>
        </div>
      </details>}
      <div className="max-h-[30rem] overflow-auto"><table className={`${pricingTableClass} [&_thead]:sticky [&_thead]:top-0 dark:[&_thead]:bg-gray-900`} aria-label="Selected products">
        <thead><tr>{productColumns.map((column) => <th key={column.key} scope="col">{column.label}</th>)}
          {pricingEnabled && <><th scope="col">Tier</th><th scope="col" className="whitespace-nowrap text-right">Line total</th></>}
          <th scope="col" className="w-1 text-center">Actions</th>
        </tr></thead>
        <tbody>{profile.products.map((product, index) => <tr key={product.id}>
          {productColumns.map((column) => <td key={column.key} className={column.type === "yesno" ? "text-center" : undefined}>
            {["model", "category"].includes(column.key) && !catalogIds.has(product.id)
              ? <input className={`${inputClass} min-w-32`} maxLength={150} aria-label={`${product.name} ${column.label}`}
                  value={String(columnValue(product, column.key) ?? "")} onChange={(event) => patchProduct(product.id, { [column.key]: event.target.value })} />
              : ["q1", "q2", "skus", "formats"].includes(column.key)
              ? <div className={column.type === "number" ? "w-16" : undefined}>
                <ColumnInput column={{ ...column, label: `${product.name} ${column.label}` }} labelled={false} value={columnValue(product, column.key)}
                  onChange={(value) => patchProduct(product.id, { [column.key]: column.type === "number"
                    ? Math.min(column.key === "formats" ? 1000 : 100000, Math.max(0, Math.trunc(Number(value)))) : value })} />
              </div> : displayColumn(column, columnValue(product, column.key))}
          </td>)}
          {pricingEnabled && <><td>
            {productColumns.some(({ key }) => key === "q1" || key === "q2") ?
              <select className={`${inputClass} min-w-32`} aria-label={`${product.name} tier`} value={result.items[index]?.tier}
                onChange={({ target: { value } }) => patchProduct(product.id, {
                  q1: value === "Complex" ? "Y" : "N", q2: value === "Standard" ? "Y" : "N",
                })}>
                {Object.keys(rate.tiers).map((tier) => <option key={tier}>{tier}</option>)}
              </select> : result.items[index]?.tier}
          </td>
          <td className="whitespace-nowrap text-right tabular-nums">
            {inr(result.items[index]?.line ?? 0)}
            {!!(result.items[index]?.skuAmt || result.items[index]?.fmtAmt) && <div className="text-xs text-gray-500">
              {[result.items[index].rate, result.items[index].skuAmt, result.items[index].fmtAmt].filter(Boolean).map(inr).join(" + ")}
            </div>}
          </td></>}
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
        {(showPlans || showTerms || customHostingTerm) &&
          <div className="grid items-start gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr))]">
            {showPlans && <section className={inventoryCard}>
              <h2 className="font-medium">{title("plans")}</h2>
              {planName && <Field label={planName.label}><select className={inputClass} value={options.autoPlan ? "" : options.plan}
                onChange={(event) => patchOptions({ plan: event.target.value || result.suggested, autoPlan: !event.target.value })}>
                <option value="">Automatic · {result.suggested}</option>
                {rate.plans.map(({ name }) => <option key={name}>{name}</option>)}
              </select></Field>}
              {plan && <PricingValues columns={planColumns.filter(({ key }) => key !== "name" && key !== "onb")} read={(key) => columnValue(plan, key)} />}
            </section>}
            {showPlans && onboardingColumn && <section className={inventoryCard}>
              <h2 className="font-medium">Onboarding</h2>
              <Field label="Onboarding plan">
                <select className={inputClass} value={rate.plans.some((entry) => entry.name === options.onboardingPlan) ? options.onboardingPlan : ""}
                  onChange={(event) => patchOptions({ onboardingPlan: event.target.value })}>
                  <option value="">Match hosting · {plan?.name}</option>
                  {rate.plans.map((entry) => <option key={entry.name} value={entry.name}>{entry.name} · {inr(entry.onb)}</option>)}
                </select>
              </Field>
              <div className="rounded-lg bg-gray-50 p-3 dark:bg-white/5">
                <p className="text-xs text-gray-500">{onboardingColumn.label} · One time</p>
                <p className="text-sm font-medium tabular-nums">{inr(result.onboarding)}</p>
              </div>
            </section>}
            {customHostingTerm && <section className={inventoryCard}>
              <h2 className="font-medium">{title("years")}</h2>
              <Field label="Hosting term (years)"><input type="number" min={1} max={100} step={1} className={inputClass}
                value={options.years} onChange={(event) => patchOptions({ years: Math.min(100, Math.max(1, Math.trunc(Number(event.target.value)))) })} /></Field>
            </section>}
            {showTerms && <section className={inventoryCard}>
              <h2 className="font-medium">{title("years")}</h2>
              {termYears && <Field label={termYears.label}><select className={inputClass} value={options.years} onChange={(event) => patchOptions({ years: Number(event.target.value) })}>
                {rate.years.map(([years]) => <option key={years}>{years}</option>)}
              </select></Field>}
              {term && discountColumn && <div className="space-y-2">
                <Field label={`${discountColumn.label} · This record only`}>
                  <input className={inputClass} type="number" min={0} max={100} step={0.01}
                    value={Math.round(result.yDisc * 10000) / 100}
                    onChange={(event) => patchOptions({ termDiscounts: { ...options.termDiscounts,
                      [term[0]]: Math.min(10000, Math.max(0, Math.round(Number(event.target.value) * 100))) / 10000 } })} />
                </Field>
                <div className="flex flex-wrap justify-between gap-2 text-xs text-gray-500">
                  <span>Workspace default {pct(term[1])}</span>
                  {options.termDiscounts?.[term[0]] !== undefined && <button className="font-medium text-brand-600" type="button"
                    onClick={() => {
                      const termDiscounts = { ...options.termDiscounts };
                      delete termDiscounts[term[0]];
                      patchOptions({ termDiscounts });
                    }}>Reset to default</button>}
                </div>
              </div>}
              {term && <PricingValues columns={termColumns.filter(({ key }) => key !== "years" && key !== "discount")}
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
          {activeRules.length > 0 && <div className="space-y-2 text-sm">
            <h3 className="font-medium">Creation adjustments</h3>
            {activeRules.map((rule, i) => <div key={i} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-gray-50 p-3 dark:bg-white/5">
              <div><span className="font-medium">{rule.name}</span>
                <p className="text-xs text-gray-500">{ruleCondition(rule, rate.pricingConditions)} · {rule.signedFormula ? "Formula" : `${rule.operation === "add" ? "Add" : "Subtract"} ${rule.formula
                  ? "formula result" : `${isPercentage(rule.basis) ? pct(rule.value) : inr(rule.value)} · ${adjustmentBases[rule.basis]}`}`}</p>
              </div>
              <span className="tabular-nums">{appliedAmounts.has(i) ? inr(appliedAmounts.get(i)!) : "Does not apply"}</span>
            </div>)}
          </div>}
          {result.formulaColumns.length > 0 && <div className="overflow-x-auto">
            <table aria-label="Calculated pricing fields" className={pricingTableClass}>
              <thead><tr>{result.formulaColumns.map((column) => <th key={column.key} scope="col">{column.name}</th>)}</tr></thead>
              <tbody><tr>{result.formulaColumns.map((column) => <td key={column.key} className="tabular-nums">
                {column.value.toLocaleString("en-IN", { maximumFractionDigits: 4 })}
              </td>)}</tr></tbody>
            </table>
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
              {itemName && <><th scope="col" className="w-32">Quantity</th><th scope="col">Amount</th></>}
            </tr></thead>
            <tbody>{result.optional.map((item) => <tr key={item.k}>
              {optionalColumns.map((column) => <td key={column.key}>{displayColumn(column, columnValue(item, column.key))}</td>)}
              {itemName && <><td>
                {item.quantity === "manual" ?
                  <input type="number" min={0} max={100000} step={1} aria-label={`${item.name} quantity`} className={`${inputClass} min-w-20`}
                    value={item.qty}
                    onChange={(event) => patchOptions({ optional: { ...options.optional,
                      [item.k]: Math.min(100000, Math.max(0, Math.trunc(Number(event.target.value)))) } })} />
                  : <label className="flex items-center gap-2 text-xs">
                    <input type="checkbox" aria-label={`Include ${item.name}`} checked={!!options.optional[item.k]}
                      onChange={(event) => patchOptions({ optional: { ...options.optional, [item.k]: event.target.checked ? 1 : 0 } })} />
                    {unitQuantities[item.quantity]} · {item.qty}
                  </label>}
              </td><td className="tabular-nums">{item.selected ? inr(item.amt) : "—"}</td></>}
            </tr>)}</tbody>
          </table></div>
        </section>}
        {selectableTabs.map((tab) => <section className={inventoryCard} key={tab.key}>
          <h2 className="font-medium">{tab.name}</h2>
          <div className="overflow-x-auto"><table aria-label={tab.name} className={pricingTableClass}>
            <thead><tr>{tab.fields.map((field) => <th key={field.key} scope="col">{field.label}</th>)}
              <th scope="col">Quantity</th><th scope="col">Amount</th></tr></thead>
            <tbody>{tab.rows.filter((row) => row.enabled).map((row) => {
              const key = `${tab.key}:${row.key}`;
              const amount = customOptionalItems.find((item) => item.key === key)?.amount;
              const nameField = tab.fields.find(({ type }) => type === "text");
              const name = nameField ? row.values[nameField.key] || tab.name : tab.name;
              return <tr key={row.key}>{tab.fields.map((field) => <td key={field.key}>{displayColumn(field, row.values[field.key])}</td>)}
                <td><input type="number" min={0} max={100000} step={1} aria-label={`${name} quantity`} className={`${inputClass} min-w-20`}
                  value={options.customOptional?.[key] ?? 0} onChange={(event) => {
                    const next = { ...options.customOptional };
                    const quantity = Math.min(100000, Math.max(0, Math.trunc(Number(event.target.value))));
                    if (quantity) next[key] = quantity;
                    else delete next[key];
                    patchOptions({ customOptional: next });
                  }} /></td>
                <td>{amount == null ? "—" : inr(amount)}</td>
              </tr>;
            })}</tbody>
          </table></div>
        </section>)}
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
      <section className={`${inventoryCard} min-w-0 xl:sticky xl:top-24 xl:max-h-[calc(100dvh-10rem)] xl:overflow-y-auto`}>
        <h2 className="font-medium">Quote summary</h2>
        {result.overPlan && <p className="rounded-lg bg-warning-50 p-3 text-sm text-warning-700 dark:bg-warning-500/10 dark:text-warning-300">
          Plan capacity exceeded. Suggested plan {result.suggested}.
        </p>}
        <dl className="space-y-2 text-sm">
          {quoteLines.map(([label, amount], index) => <div key={index} className="flex justify-between gap-2">
            <dt className="text-gray-600 dark:text-gray-400">{label}</dt>
            <dd className="whitespace-nowrap tabular-nums">{amount < 0 ? "−" : ""}{inr(Math.abs(amount))}</dd>
          </div>)}
          <div className="flex items-center justify-between gap-2 border-t border-gray-200 pt-3 font-semibold dark:border-gray-800">
            <dt>Total</dt><dd className="text-lg tabular-nums">{inr(result.total)}</dd>
          </div>
        </dl>
        {(selectedExtras.length > 0 || customOptionalItems.length > 0) && <section className="space-y-2 rounded-lg bg-gray-50 p-3 text-sm dark:bg-white/5">
          <h3 className="font-medium">{title("optional")} · Quoted separately</h3>
          <p className="text-xs text-gray-500">Excluded from the quote total and payment milestones.</p>
          {selectedExtras.map((item) => <div key={item.k} className="flex justify-between gap-2">
            <div>{item.name}<p className="text-xs text-gray-500">{item.qty} × {inr(item.rate)} {item.unit}</p></div>
            <span className="tabular-nums">{inr(item.amt)}</span>
          </div>)}
          {customOptionalItems.map((item) => <div key={item.key} className="flex justify-between gap-2">
            <span>{item.label}</span><span className="tabular-nums">{inr(item.amount)}</span>
          </div>)}
          <div className="flex justify-between gap-2 border-t border-gray-200 pt-2 font-medium dark:border-gray-700">
            <span>Optional subtotal before tax</span><span className="tabular-nums">{inr(result.optTotal)}</span>
          </div>
        </section>}
        <dl className="space-y-2 border-t border-gray-200 pt-3 text-sm dark:border-gray-800">
          {milestones.map(([label, amount]) => <div key={label} className="flex justify-between gap-2">
            <dt className="text-gray-600 dark:text-gray-400">{label}</dt>
            <dd className="whitespace-nowrap tabular-nums">{amount < 0 ? "−" : ""}{inr(Math.abs(amount))}</dd>
          </div>)}
        </dl>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          {result.n} {result.n === 1 ? "product" : "products"}
          {showSkuSummary && ` · ${result.skus} ${skuLabel}`}
          {showBatchSummary && ` · ${result.batches} ${result.batches === 1 ? "batch" : "batches"}`}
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
          ...customOptionalItems.map((item) => [`Optional · ${item.label}`, ...productExportColumns.map(() => ""), item.amount]),
          ...selectedExtras.map((item) => [`Optional · ${item.name} · ${item.qty} × ${item.rate}`, ...productExportColumns.map(() => ""), item.amt]),
          ...((selectedExtras.length || customOptionalItems.length) ? [["Optional subtotal before tax (separate)", ...productExportColumns.map(() => ""), result.optTotal]] : []),
        ], "inventory-quote")}><Download size={16} />Export pricing</button>
      </section>
    </div> : <p className="px-1 text-sm text-gray-500">Enable a rate card in Products → Order options to calculate prices.</p>}
  </div>;
}
