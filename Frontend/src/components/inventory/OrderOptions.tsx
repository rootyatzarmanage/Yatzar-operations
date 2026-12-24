import { usePageView } from "@/hooks/usePageQuery";
import { useRef, useState, type ReactNode } from "react";
import type { ColumnGroup, ColumnValues, Company, CreationAdjustment, DiscountRow, InventoryColumns, OrderOptionGroup, OrderOptionTitles, OptionalUnit, PricingCondition, PricingFormulaKey, PricingGroup, Rate } from "@/api/inventory";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { calculationBases, comparisons, ruleCondition, ruleMetrics, tierBases, unitQuantities } from "./documentEngine";
import { Field, NumberField, TextField, inputClass, Flag, InventoryMessage, buttonClass, inventoryCard, pricingTableClass, primaryClass } from "./InventoryFields";
import { CustomOrderTabPanel, NewOrderTabDialog } from "./CustomOrderTabs";
import InventoryDialog from "./InventoryDialog";
import PricingFormulaDialog from "./PricingFormulaDialog";
import { builtInPricingRules, pricingGroupKey } from "./pricingRuleCatalog";
import { adjustmentFormulaLimit } from "./pricingFormula";
import { adjustmentFormula, adjustmentFormulaFields, defaultPricingGroups, pricingFieldDetails, pricingInputFields, pricingFormulaSpec, setPricingRuleFormula, signedPricingFormula, setPricingRuleRemoved, validatePricingFormulas } from "./pricingFormulaSettings";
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
    <div className="pt-3"><InventoryMessage error={nameError} /></div>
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

const adjustmentRateFields = new Set(["tier_simple", "tier_standard", "tier_complex", "inclSku", "sku", "fmtPct", "expressPct", "existing", "gst"]);
const orderSections = ["rate", "vol", "plans", "years", "optional"] as const;
type OrderCard = typeof orderSections[number];
type RuleGroup = "tiers" | "creation" | "onboarding" | "hosting" | "tax" | "optional";
type BasisKey = keyof typeof calculationBases;
type BuiltinRule = {
  key: PricingFormulaKey;
  name: string;
  group: RuleGroup;
  applies: string;
  basis: string;
  rateKey?: string;
  source?: OrderOptionGroup;
  enabled?: boolean;
  settings: ReactNode;
};

const newAdjustment: CreationAdjustment = { name: "", enabled: true, signedFormula: true, operation: "add", basis: "order", value: 0 };

function RuleGroupSelect({ groups, value, onChange }: { groups: PricingGroup[]; value: string; onChange: (value: string) => void }) {
  return <Field label="Pricing group"><select className={inputClass} value={value} onChange={(event) => onChange(event.target.value)}>
    {groups.map((group) => <option key={group.key} value={group.key}>{group.name}</option>)}
  </select></Field>;
}

function AdjustmentSettings({ rule, conditions, groups, group, onChange }: {
  rule: CreationAdjustment; conditions: PricingCondition[]; groups: PricingGroup[]; group: string;
  onChange: (patch: Partial<CreationAdjustment>) => void;
}) {
  return <div className="grid gap-3 sm:grid-cols-2">
    <TextField label="Adjustment name" value={rule.name} onChange={(name) => onChange({ name })} />
    <Field label="Apply when"><select className={inputClass} value={rule.conditionKey ?? rule.metric ?? "always"}
      onChange={(event) => {
        const value = event.target.value;
        if (conditions.some(({ key }) => key === value)) onChange({ conditionKey: value, metric: "always" });
        else onChange({ conditionKey: undefined, metric: value as NonNullable<CreationAdjustment["metric"]> });
      }}>
      <option value="always">Every order</option>
      {!rule.conditionKey && rule.metric && rule.metric !== "always" &&
        <option value={rule.metric}>{ruleMetrics[rule.metric]}</option>}
      {conditions.length > 0 && <optgroup label="Workspace conditions">
        {conditions.map(({ key, name }) => <option key={key} value={key}>{name}</option>)}
      </optgroup>}
    </select></Field>
    {!conditions.length && <p className="text-xs text-gray-500 sm:col-span-2">
      Create reusable conditions under Manage columns → Conditions.
    </p>}
    <RuleGroupSelect groups={groups} value={group} onChange={(groupKey) => onChange({ groupKey })} />
    {!rule.conditionKey && rule.metric && rule.metric !== "always" && <>
      <Field label="Condition"><select className={inputClass} value={rule.comparison ?? "gt"}
        onChange={(event) => onChange({ comparison: event.target.value as CreationAdjustment["comparison"] })}>
        {Object.entries(comparisons).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select></Field>
      <NumberField label="Threshold" value={rule.threshold ?? 0} onChange={(value) => onChange({ threshold: Math.max(0, Math.trunc(value)) })} />
    </>}
    <Flag label="Enabled" checked={rule.enabled} onChange={(enabled) => onChange({ enabled })} />
  </div>;
}

function CalculationRules({ rate, setRate, canEdit, columns, titles, onOpenGroup }: {
  titles?: OrderOptionTitles; columns?: InventoryColumns; rate: Rate; setRate: (value: Rate) => void; canEdit: boolean;
  onOpenGroup: (group: string) => void;
}) {
  const [editor, setEditor] = useState<
    { key: PricingFormulaKey; draft: Rate } | { rule: number; draft: CreationAdjustment } | null
  >(null);
  const [formulaError, setFormulaError] = useState("");
  const [removingRule, setRemovingRule] = useState<PricingFormulaKey>();
  const formulaColumns = rate.formulaColumns ?? [];
  const rules = rate.adjustments ?? [];
  const inputs = rate.pricingInputs ?? [];
  const conditions = rate.pricingConditions ?? [];
  const groups = rate.pricingGroups ?? defaultPricingGroups;
  const ruleGroup = (preferred: string) => pricingGroupKey(rate, preferred);
  const builtinGroup = (rule: BuiltinRule, configuration = rate) => ruleGroup(configuration.pricingRuleGroups?.[rule.key] ?? rule.group);
  const adjustmentGroup = (rule: CreationAdjustment) => ruleGroup(rule.groupKey ?? "creation");
  const activeRate = editor && "key" in editor ? editor.draft : rate;
  const writeRule = (next: Rate) => {
    if (editor && "key" in editor) setEditor({ ...editor, draft: next });
  };
  const apply = (next: Rate) => {
    validatePricingFormulas(next);
    setRate(next);
    setFormulaError("");
    setEditor(null);
  };

  const fields = columnsFor("rate", columns);
  const field = (key: string) => fields.find((column) => column.key === key)
    ?? columnsFor("rate").find((column) => column.key === key)!;
  const sourceRules: Partial<Record<string, PricingFormulaKey>> = {
    tier_simple: "Simple", tier_standard: "Standard", tier_complex: "Complex", sku: "sku",
    fmtPct: "formats", expressPct: "express", existing: "existing", gst: "gst",
  };
  const amount = (key: string) => {
    const ruleKey = sourceRules[key];
    if (ruleKey && activeRate.pricingRateSources?.[ruleKey]) return null;
    return <Field label={field(key).label}>
      <ColumnInput column={field(key)} labelled={false} value={rateColumnValue(activeRate, key)}
        onChange={(value) => key.startsWith("tier_")
          ? writeRule({ ...activeRate, tiers: { ...activeRate.tiers, [rateTierKey(key)]: Number(value) } })
          : writeRule({ ...activeRate, [key]: key === "inclSku" ? Math.max(0, Math.trunc(Number(value))) : value })} />
    </Field>;
  };
  const groupTitle = (group: OrderOptionGroup) => titles?.[group] ?? orderOptionTitles[group];
  const sourceButton = (group: OrderOptionGroup) => <button type="button" onClick={() => onOpenGroup(group)}
    className="text-left text-brand-700 hover:underline focus-visible:underline dark:text-brand-300">{groupTitle(group)}</button>;
  const basis = <K extends BasisKey>(key: K, fallback: NonNullable<Rate[K]>) =>
    calculationBases[key][(activeRate[key] ?? fallback) as NonNullable<Rate[K]>];
  const basisField = <K extends BasisKey>(key: K, fallback: NonNullable<Rate[K]>) => <Field label="Default calculation">
    <select className={inputClass} value={activeRate[key] ?? fallback}
      onChange={(event) => writeRule({ ...activeRate, [key]: event.target.value })}>
      {Object.entries<string>(calculationBases[key]).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
    </select>
  </Field>;
  const skuLabel = inventoryColumnLabel(columns, "products", "skus", "SKUs");
  const builtins: BuiltinRule[] = [
    ...(["Simple", "Standard", "Complex"] as const).map((tier): BuiltinRule => {
      const rateKey = `tier_${tier.toLowerCase()}`;
      const tierBasis = activeRate.tierBases?.[tier] ?? "product";
      return { key: tier, name: field(rateKey).label, group: "tiers",
        applies: { Simple: "Both tier questions are No", Standard: "Only the second tier question is Yes", Complex: "The first tier question is Yes" }[tier],
        basis: tierBases[tierBasis], rateKey, settings: <>
          <Field label="Default calculation"><select className={inputClass} value={tierBasis}
            onChange={(event) => writeRule({ ...activeRate, tierBases: { ...activeRate.tierBases, [tier]: event.target.value } })}>
            {Object.entries(tierBases).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
          </select></Field>
          {amount(rateKey)}
        </> };
    }),
    { key: "sku", name: field("sku").label, group: "creation",
      applies: `${skuLabel} per product above ${activeRate.inclSku}`, basis: basis("skuMode", "excess"), rateKey: "sku",
      settings: <>{amount("inclSku")}{basisField("skuMode", "excess")}{amount("sku")}</> },
    { key: "formats", name: field("fmtPct").label, group: "creation",
      applies: "Each extra format per product", basis: basis("formatBase", "tiers"), rateKey: "fmtPct",
      settings: <>{basisField("formatBase", "tiers")}{amount("fmtPct")}</> },
    { key: "volume", name: groupTitle("vol"), group: "creation",
      applies: "Highest eligible product-count band", basis: basis("volumeBase", "creation"), source: "vol",
      settings: basisField("volumeBase", "creation") },
    { key: "express", name: field("expressPct").label, group: "creation",
      applies: "Express delivery selected", basis: basis("expressBase", "afterDiscount"), rateKey: "expressPct",
      enabled: activeRate.expressOn !== false, settings: <>{basisField("expressBase", "afterDiscount")}{amount("expressPct")}
        <Flag label="Offer express delivery" checked={activeRate.expressOn !== false} onChange={(expressOn) => writeRule({ ...activeRate, expressOn })} /></> },
    { key: "existing", name: field("existing").label, group: "creation",
      applies: "Existing files entered", basis: basis("existingBase", "files"), rateKey: "existing",
      enabled: activeRate.existingOn !== false, settings: <>{basisField("existingBase", "files")}{amount("existing")}
        <Flag label="Offer existing-file work" checked={activeRate.existingOn !== false} onChange={(existingOn) => writeRule({ ...activeRate, existingOn })} /></> },
    { key: "creationTotal", name: "Creation total", group: "creation", applies: "After creation adjustments",
      basis: "Creation including adjustments", settings: null },
    { key: "onboarding", name: "Onboarding", group: "onboarding",
      applies: "Hosting is active", basis: basis("onboardingBase", "order"), source: "plans", settings: basisField("onboardingBase", "order") },
    { key: "hosting", name: "Hosting", group: "hosting",
      applies: "Hosting plan selected or suggested", basis: basis("hostingBase", "plan"), source: "plans", settings: basisField("hostingBase", "plan") },
    { key: "term", name: "Hosting term adjustment", group: "hosting",
      applies: "An enabled term applies", basis: basis("termBase", "gross"), source: "years", settings: basisField("termBase", "gross") },
    { key: "gst", name: field("gst").label, group: "tax",
      applies: "Taxable supply", basis: "Taxable subtotal", rateKey: "gst", settings: amount("gst") },
    { key: "optional", name: groupTitle("optional"), group: "optional",
      applies: "Item selected", basis: basis("optionalBase", "unit"), source: "optional", settings: basisField("optionalBase", "unit") },
  ];
  const catalog = new Map(builtInPricingRules(rate, columns, titles).map((rule) => [rule.key, rule]));
  const activeRule = editor && "key" in editor ? builtins.find((rule) => rule.key === editor.key) : undefined;
  const spec = activeRule && pricingFormulaSpec(activeRate, activeRule.key);
  const configuredFieldNames: Record<string, string> = {
    INCLUDED_SKUS: field("inclSku").label,
    SKU_RATE: field("sku").label,
    EXISTING_RATE: field("existing").label,
    FORMAT_RATE: `${field("fmtPct").label} as a decimal`,
    EXPRESS_RATE: `${field("expressPct").label} as a decimal`,
  };
  if (activeRule?.group === "tiers" && activeRule.rateKey) {
    configuredFieldNames.TIER_RATE = field(activeRule.rateKey).label;
  }
  const editorFields = (fields: Record<string, string>) => Object.fromEntries(
    Object.entries({ ...fields, ...pricingInputFields(inputs, activeRate) }).map(([key, label]) => [key, configuredFieldNames[key] ?? label]),
  );
  const editButton = (name: string, onClick: () => void) => <button type="button" className={buttonClass} aria-label={`Edit ${name}`} onClick={onClick}>
    <Pencil size={15} />
  </button>;
  const removeButton = (name: string, onClick: () => void) => <button type="button" className={buttonClass} aria-label={`Remove ${name}`} onClick={onClick}>
    <Trash2 size={15} className="text-error-500" />
  </button>;
  const actionColumn = canEdit ? 1 : 0;
  const formulaText = (formula: string) => <code className="whitespace-pre-wrap break-all text-xs text-gray-700 dark:text-gray-300">{formula}</code>;
  const renderBuiltin = (rule: BuiltinRule) => {
    const summary = catalog.get(rule.key)!;
    if (summary.removed) return null;
    const formula = summary.formula;
    const selectedSource = inputs.find(({ key }) => key === rate.pricingRateSources?.[rule.key]);
    const referencedInputs = inputs.filter(({ key }) => new RegExp(`\b${key}\b`, "i").test(formula));
    return <tr key={rule.key}>
      <td className="font-medium">{summary.name}{summary.enabled === false && <span className="ml-2 text-xs font-normal text-gray-500">Disabled</span>}</td>
      <td className="text-gray-600 dark:text-gray-400">{summary.applies}</td>
      <td>{formulaText(formula)}</td>
      <td className="tabular-nums">{selectedSource ? selectedSource.name
        : referencedInputs.length ? referencedInputs.map(({ name }) => name).join(", ")
        : rule.source ? sourceButton(rule.source) : rule.rateKey && displayColumn(field(rule.rateKey), rateColumnValue(rate, rule.rateKey))}</td>
      {canEdit && <td><div className="flex gap-1">
        {editButton(rule.name, () => setEditor({ key: rule.key, draft: rate }))}
        {removeButton(rule.name, () => setRemovingRule(rule.key))}
      </div></td>}
    </tr>;
  };

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h3 className="font-medium">Pricing rules</h3>
      {canEdit && <div className="flex flex-wrap gap-2">
        <button type="button" className={buttonClass} disabled={rules.length >= 30}
          onClick={() => setEditor({ rule: rules.length, draft: { ...newAdjustment } })}><Plus size={15} /> Add adjustment</button>
      </div>}
    </div>
    <div className="overflow-x-auto">
      <table aria-label="Pricing rules" className={`${pricingTableClass} min-w-[42rem]`}>
        <thead><tr>
          <th scope="col">Rule</th><th scope="col">Apply when</th><th scope="col">Calculation</th><th scope="col">Rate or source</th>
          {canEdit && <th scope="col" className="w-1">Actions</th>}
        </tr></thead>
        {groups.map((group) => <tbody key={group.key}>
          <tr className="bg-gray-50 dark:bg-white/5"><th scope="rowgroup" colSpan={4 + actionColumn}>{group.name}</th></tr>
          {builtins.filter((rule) => builtinGroup(rule) === group.key && rule.key !== "creationTotal").map(renderBuiltin)}
          {rules.map((rule, index) => adjustmentGroup(rule) === group.key && <tr key={index}>
            <td className="font-medium">{rule.name}{!rule.enabled && <span className="ml-2 text-xs font-normal text-gray-500">Disabled</span>}</td>
            <td className="text-gray-600 dark:text-gray-400">{ruleCondition(rule, conditions)}</td>
            <td>{formulaText(adjustmentFormula(rule))}</td>
            <td>—</td>
            {canEdit && <td><div className="flex gap-1">
              {editButton(rule.name, () => setEditor({ rule: index, draft: { ...rule } }))}
              {removeButton(rule.name, () => setRate({ ...rate, adjustments: rules.filter((_, i) => i !== index) }))}
            </div></td>}
          </tr>)}
          {(rate.customOrderTabs ?? []).filter((tab) => ruleGroup(tab.groupKey ?? (tab.target === "volume" ? "creation" : tab.target)) === group.key).map((tab) => <tr key={tab.key}>
            <td className="font-medium">{tab.name}{!tab.enabled && <span className="ml-2 text-xs text-gray-500">Disabled</span>}</td>
            <td>{formulaText(tab.condition)}</td><td>{formulaText(tab.formula)}</td>
            <td><button type="button" className="text-brand-700 hover:underline dark:text-brand-300" onClick={() => onOpenGroup(tab.key)}>{tab.name}</button></td>
            {canEdit && <td>{editButton(tab.name, () => onOpenGroup(tab.key))}</td>}
          </tr>)}
          {builtins.filter((rule) => builtinGroup(rule) === group.key && rule.key === "creationTotal").map(renderBuiltin)}
        </tbody>)}
      </table>
    </div>
    <InventoryMessage error={formulaError} />
    {removingRule && <InventoryDialog title="Remove pricing rule" onClose={() => setRemovingRule(undefined)}>
      <div className="space-y-3">
        <h3 className="font-semibold">Remove {catalog.get(removingRule)?.name}?</h3>
        <p className="text-sm text-gray-500">This rule will stop running after you save the rate card. You can restore it under Formula presets.</p>
        <div className="flex justify-end gap-2">
          <button type="button" className={buttonClass} onClick={() => setRemovingRule(undefined)}>Cancel</button>
          <button type="button" className={`${buttonClass} text-error-600`} onClick={() => {
            setRate(setPricingRuleRemoved(rate, removingRule, true));
            setRemovingRule(undefined);
          }}>Remove rule</button>
        </div>
      </div>
    </InventoryDialog>}
    {editor && activeRule && spec && <PricingFormulaDialog title={`Edit ${activeRule.name}`} fields={editorFields(spec.fields)} fieldDetails={pricingFieldDetails(rate)}
      savedPresets={rate.pricingPresets?.filter(({ rule }) => rule === activeRule.key).map((preset) => ({
        ...preset, formula: signedPricingFormula(activeRate, preset.rule, preset.formula, preset.signed),
      }))} defaultFormula={signedPricingFormula(activeRate, activeRule.key, spec.formula)}
      settings={<div className="grid gap-3 sm:grid-cols-2">
        <RuleGroupSelect groups={groups} value={builtinGroup(activeRule, activeRate)} onChange={(group) =>
          writeRule({ ...activeRate, pricingRuleGroups: { ...activeRate.pricingRuleGroups, [activeRule.key]: group } })} />
        {activeRule.rateKey && activeRule.rateKey !== "inclSku" && inputs.length > 0 && <Field label="Rate source">
          <select className={inputClass} value={activeRate.pricingRateSources?.[activeRule.key] ?? ""}
            onChange={(event) => {
              const next = { ...activeRate.pricingRateSources };
              if (event.target.value) next[activeRule.key] = event.target.value;
              else delete next[activeRule.key];
              writeRule({ ...activeRate, pricingRateSources: next });
            }}>
            <option value="">Use the rate entered here</option>
            {inputs.map(({ key, name }) => <option key={key} value={key}>{name}</option>)}
          </select>
        </Field>}
        {activeRule.settings}
      </div>}
      formula={activeRate.pricingFormulas?.[activeRule.key]
        ? signedPricingFormula(activeRate, activeRule.key, activeRate.pricingFormulas[activeRule.key]!,
          activeRate.signedPricingRules?.includes(activeRule.key))
        : signedPricingFormula(activeRate, activeRule.key, spec.formula)}
      onClose={() => setEditor(null)}
      onSave={({ formula }) => apply(setPricingRuleFormula(activeRate, activeRule.key, formula))} />}
    {editor && "rule" in editor && <PricingFormulaDialog title={editor.rule === rules.length ? "Add adjustment" : "Edit adjustment"}
      fields={adjustmentFormulaFields(formulaColumns, editor.draft, inputs, rate)} fieldDetails={pricingFieldDetails(rate)} maxLength={adjustmentFormulaLimit}
      formulaHelp="A positive result adds to the creation total. A negative result subtracts from it."
      settings={<AdjustmentSettings rule={editor.draft} conditions={conditions} groups={groups} group={adjustmentGroup(editor.draft)} onChange={(patch) => setEditor({ ...editor, draft: { ...editor.draft, ...patch } })} />}
      formula={adjustmentFormula(editor.draft)} onClose={() => setEditor(null)}
      onSave={({ formula }) => {
        const name = editor.draft.name.trim();
        if (!name || name.length > 100) throw new Error("Enter an adjustment name of 1 to 100 characters.");
        const next = [...rules];
        next[editor.rule] = { ...editor.draft, name, formula, signedFormula: true };
        apply({ ...rate, adjustments: next });
      }} />}

  </div>;
}

export function OrderOptions({ rate, setRate, columns, titles, onManageColumns, canEdit, onSave }: {
  rate: Rate; setRate: (value: Rate) => void; columns?: InventoryColumns; titles?: OrderOptionTitles;
  onManageColumns: (group: ColumnGroup, title: string) => void; canEdit: boolean; onSave: (group: OrderCard) => Promise<void>;
}) {
  const customTabs = rate.customOrderTabs ?? [];
  const sections = [...orderSections, ...customTabs.map(({ key }) => key)];
  const [section, setSection] = usePageView("orderOption", sections, "rate");
  const selectedTab = customTabs.find(({ key }) => key === section);
  const [addingTab, setAddingTab] = useState(false);
  const navigation = useRef<HTMLDivElement>(null);
  const openSource = (group: string) => {
    setSection(group);
    navigation.current?.scrollIntoView?.({ block: "nearest" });
    navigation.current?.querySelector<HTMLButtonElement>(`#order-section-tab-${group}`)?.focus({ preventScroll: true });
  };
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
  const rateColumns = columnsFor("rate", columns).filter(({ key }) => !adjustmentRateFields.has(key));
  const writeRate = (key: string, value: string | number | boolean) => {
    if (key.startsWith("custom_")) setRate({ ...rate, extra: { ...rate.extra, [key]: value } });
    else setRate({ ...rate, [key]: value });
  };
  const discountTable = (group: "vol" | "years") => {
    const thresholdKey = group === "years" ? "years" : "minimum";
    const rows = rate[group];
    return <OptionsTable key={group} {...tableProps(group)}
      rows={rows.map(([threshold, discount, extra]) => ({ [thresholdKey]: threshold, discount, extra }))}
      addLabel={group === "years" ? "Add term" : "Add discount"}
      add={() => setRate({ ...rate, [group]: [...rows, [Math.max(group === "years" ? 0 : -1, ...rows.map(([threshold]) => threshold)) + 1, 0]] })}
      update={(index, field, value) => setRate({ ...rate, [group]: rows.map((row, i): DiscountRow => {
        if (i !== index) return row;
        const [threshold, discount, extra] = row;
        if (field === thresholdKey) return [Number(value), discount, extra ?? {}];
        if (field === "discount") return [threshold, Number(value), extra ?? {}];
        return [threshold, discount, { ...extra, [field]: value }];
      }) })} />;
  };
  return <div className="space-y-3">
    <div className="flex items-center gap-4 rounded-xl border border-gray-200 bg-white px-4 dark:border-gray-800 dark:bg-gray-dark">
      <div ref={navigation} role="tablist" aria-label="Order options" className="app-tab-bar flex min-w-0 scroll-mt-24 gap-x-6 overflow-x-auto"
        onKeyDown={(event) => {
          const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
          if (!step && event.key !== "Home" && event.key !== "End") return;
          event.preventDefault();
          const count = sections.length;
          const current = sections.indexOf(section);
          const next = event.key === "Home" ? 0 : event.key === "End" ? count - 1 : (current + step + count) % count;
          setSection(sections[next]);
          event.currentTarget.querySelectorAll<HTMLButtonElement>("[role=tab]")[next]?.focus();
        }}>
        {sections.map((group) => <button type="button" role="tab" id={`order-section-tab-${group}`}
          aria-controls={`order-section-${group}`} aria-selected={section === group} tabIndex={section === group ? 0 : -1}
          className="app-tab shrink-0 whitespace-nowrap" key={group} onClick={() => setSection(group)}>
          {customTabs.find(({ key }) => key === group)?.name ?? titles?.[group as OrderCard] ?? orderOptionTitles[group as OrderCard]}
        </button>)}
      </div>
      {canEdit && <button type="button" className={`${buttonClass} my-2 ml-auto shrink-0`} disabled={customTabs.length >= 12}
        onClick={() => setAddingTab(true)}><Plus size={15} /> Add tab</button>}
    </div>
    {addingTab && <NewOrderTabDialog initialTemplate={({ vol: "volume", plans: "hosting", years: "term", optional: "optional" } as const)[section as "vol" | "plans" | "years" | "optional"]} onClose={() => setAddingTab(false)} onAdd={(tab) => {
      setRate({ ...rate, customOrderTabs: [...customTabs, tab] });
      setAddingTab(false);
      setSection(tab.key);
    }} />}
    <div role="tabpanel" id={`order-section-${section}`} aria-labelledby={`order-section-tab-${section}`}>
      <fieldset disabled={Boolean(saving)} className="min-w-0">
        {selectedTab && <CustomOrderTabPanel key={selectedTab.key} tab={selectedTab} rate={rate} canEdit={canEdit}
          onChange={(tab) => setRate({ ...rate, customOrderTabs: customTabs.map((item) => item.key === tab.key ? tab : item) })}
          onMove={(offset) => {
            const index = customTabs.findIndex(({ key }) => key === selectedTab.key);
            const next = [...customTabs];
            [next[index], next[index + offset]] = [next[index + offset], next[index]];
            setRate({ ...rate, customOrderTabs: next });
          }}
          onDuplicate={() => {
            const copy = { ...selectedTab, key: `tab_${crypto.randomUUID().replaceAll("-", "")}`,
              name: selectedTab.name.slice(0, 93) + " (copy)", enabled: false };
            setRate({ ...rate, customOrderTabs: [...customTabs, copy] });
            setSection(copy.key);
          }}
          onRemove={() => {
            setRate({ ...rate, customOrderTabs: customTabs.filter(({ key }) => key !== selectedTab.key) });
            setSection("rate");
          }}
          save={saveButton("rate")} feedback={feedback("rate")} />}
        {section === "rate" && <section className={inventoryCard}>
          <OptionHeader title={rateTitle} enabled={rate.enabled !== false} canEdit={canEdit}
            onToggle={(enabled) => setRate({ ...rate, enabled })} onManageColumns={() => onManageColumns("rate", rateTitle)}
            actions={saveButton("rate")} />
          {feedback("rate")}
          <CalculationRules titles={titles} columns={columns} rate={rate} setRate={setRate} canEdit={canEdit} onOpenGroup={openSource} />
          {rateColumns.length > 0 && <details open={!rate.version.trim()} className="rounded-lg border border-gray-200 dark:border-gray-800">
            <summary className="cursor-pointer px-4 py-3 text-sm font-medium">Rate card settings</summary>
            <div className="grid gap-4 border-t border-gray-200 p-4 sm:grid-cols-2 xl:grid-cols-3 dark:border-gray-800">
              {rateColumns.map((column) => canEdit
                ? <ColumnInput key={column.key} column={column} value={rateColumnValue(rate, column.key)} onChange={(value) => writeRate(column.key, value)} />
                : <div key={column.key} className="space-y-1 text-sm"><div className="font-medium">{column.label}</div>
                  <div>{displayColumn(column, rateColumnValue(rate, column.key))}</div></div>)}
            </div>
          </details>}
        </section>}
        {section === "vol" && discountTable("vol")}
        {section === "years" && discountTable("years")}
        {section === "plans" && <OptionsTable {...tableProps("plans")} rows={rate.plans} addLabel="Add plan"
          add={() => setRate({ ...rate, plans: [...rate.plans, { name: "", max: 1, onb: 0, host: 0, per: 0 }] })}
          update={(index, key, value) => setRate({ ...rate, plans: rate.plans.map((row, i) => i === index ? setValue(row, key, value) : row) })} />}
        {section === "optional" && <OptionsTable {...tableProps("optional")} units={units} rows={rate.optional} addLabel="Add item"
          add={() => setRate({ ...rate, optional: [...rate.optional, { k: crypto.randomUUID(), name: "", rate: 0, unit: "" }] })}
          update={(index, key, value) => setRate({ ...rate, optional: rate.optional.map((row, i) => i === index ? setValue(row, key, value) : row) })}>
          {canEdit && <UnitManager rate={rate} units={units} setRate={setRate} />}
        </OptionsTable>}
      </fieldset>
    </div>
  </div>;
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
