import { useState } from "react";
import { ArrowDown, ArrowUp, ListPlus, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import type { InventoryColumns, OrderOptionTitles, PricingCondition, PricingFormulaKey, PricingInput, PricingPreset, Rate } from "@/api/inventory";
import { columnsFor, displayColumn, rateColumnValue, rateTierKey } from "./InventoryColumns";
import { builtInPricingRules, movePricingRule, pricingRuleMembers } from "./pricingRuleCatalog";
import InventoryDialog from "./InventoryDialog";
import { Field, InventoryMessage, TextField, buttonClass, inputClass, inventoryCard, pricingTableClass, primaryClass } from "./InventoryFields";
import PricingFormulaDialog from "./PricingFormulaDialog";
import { builtInRateInputKey, configuredOrderFormulaFields, defaultPricingGroups, defaultTierConditions, effectivePricingRates, orderFormulaFields, pricingConfigKey, pricingFieldDetails, pricingFieldKey, pricingFormulaSpec, pricingInputFields, pricingRuleConditionFields, setPricingRuleFormula, setPricingRuleRemoved, signedPricingFormula, validatePricingFormulas } from "./pricingFormulaSettings";

import { validateOrderTabs } from "./orderTabSettings";

export const pricingConfigurationTabs = ["Columns", "Pricing inputs", "Pricing fields", "Conditions", "Pricing groups", "Formula presets"] as const;

function PricingPresetEditor({ rate, preset, defaultRule, columns, titles, onApply, onClose }: {
  rate: Rate; preset?: PricingPreset; defaultRule?: PricingFormulaKey; columns?: InventoryColumns; titles?: OrderOptionTitles; onApply: (preset: PricingPreset) => void; onClose: () => void;
}) {
  const [rule, setRule] = useState<PricingFormulaKey>(preset?.rule ?? defaultRule ?? "volume");
  const spec = pricingFormulaSpec(rate, rule);
  const defaultFormula = signedPricingFormula(rate, rule, spec.formula);
  return <PricingFormulaDialog title={preset ? "Edit formula preset" : "Add formula preset"} presetName={preset?.name ?? ""}
    formula={preset ? signedPricingFormula(rate, preset.rule, preset.formula, preset.signed) : defaultFormula} defaultFormula={defaultFormula}
    fields={{ ...spec.fields, ...pricingInputFields(rate.pricingInputs, rate) }}
    fieldDetails={pricingFieldDetails(rate)}
    settings={<Field label="Pricing rule"><select className={inputClass} value={rule}
      onChange={(event) => setRule(event.target.value as PricingFormulaKey)}>
      {builtInPricingRules(rate, columns, titles).map(({ key, name }) => <option key={key} value={key}>{name}</option>)}
    </select></Field>}
    onSave={({ name, formula }) => onApply({
      key: preset?.key ?? `preset_${crypto.randomUUID().replaceAll("-", "")}`, name, rule, formula, signed: true,
    })} onClose={onClose} />;
}

export function PricingFieldEditor({ rate, index, onApply, onClose }: {
  rate: Rate; index: number; onApply: (rate: Rate) => void; onClose: () => void;
}) {
  const fields = rate.formulaColumns ?? [];
  const field = fields[index];
  return <PricingFormulaDialog title={field ? "Edit pricing field" : "Add pricing field"}
    fields={configuredOrderFormulaFields(rate, fields.slice(0, index))} fieldDetails={pricingFieldDetails(rate)}
    column={field ?? { name: "" }} suggestKey={(name) => pricingFieldKey(name, fields)}
    formula={field?.formula ?? ""} onClose={onClose}
    onSave={(draft) => {
      const next = [...fields];
      next[index] = { ...draft, apply: field?.apply ?? "reference", key: field?.key ?? pricingFieldKey(draft.name, fields) };
      onApply({ ...rate, formulaColumns: next });
    }} />;
}

function NamedValueEditor({ title, name, value, valueLabel = "Value", readOnlyName, onApply, onClose }: {
  title: string; name: string; value?: number; valueLabel?: string; readOnlyName?: boolean;
  onApply: (name: string, value: number) => void; onClose: () => void;
}) {
  const [label, setLabel] = useState(name);
  const [amount, setAmount] = useState(value == null ? "" : String(value));
  const [error, setError] = useState("");
  return <InventoryDialog title={title} onClose={onClose}>
    <form className="space-y-4" onSubmit={(event) => {
      event.preventDefault();
      try {
        if (!label.trim() || label.trim().length > 100) throw new Error("Enter a name of 1 to 100 characters.");
        if (value != null && (!amount.trim() || !Number.isFinite(Number(amount)))) throw new Error("Enter a numeric value.");
        onApply(label.trim(), Number(amount));
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Unable to apply your changes.");
      }
    }}>
      <h3 className="font-semibold">{title}</h3>
      {!readOnlyName && <TextField label="Name" value={label} onChange={setLabel} />}
      {value != null && <Field label={valueLabel}><input className={inputClass} type="number" step="any" value={amount}
        onChange={(event) => setAmount(event.target.value)} /></Field>}
      <InventoryMessage error={error} />
      <div className="flex justify-end gap-2">
        <button type="button" className={buttonClass} onClick={onClose}>Cancel</button>
        <button type="submit" className={primaryClass}>Apply</button>
      </div>
    </form>
  </InventoryDialog>;
}

type DefaultEntry = { key: string; name: string; detail: string; source: string; removed?: boolean; formula?: string };

function WorkspaceDefaults({ tab, rate, columns, titles, onUsePreset, onEdit, onRemove, onRestore }: {
  tab: typeof pricingConfigurationTabs[number]; rate: Rate; columns?: InventoryColumns; titles?: OrderOptionTitles;
  onUsePreset: (rule: PricingFormulaKey) => void; onEdit: (entry: DefaultEntry) => void;
  onRemove: (entry: DefaultEntry) => void; onRestore: (entry: DefaultEntry) => void;
}) {
  const [showRemoved, setShowRemoved] = useState(false);
  if (tab === "Columns" || tab === "Pricing groups") return null;
  const rules = builtInPricingRules(rate, columns, titles);
  const currentRates = effectivePricingRates(rate);
  const rateFields = columnsFor("rate").filter(({ type }) => type === "number" || type === "percent")
    .map((field) => columnsFor("rate", columns).find(({ key }) => key === field.key) ?? field);
  const defaults: DefaultEntry[] = tab === "Pricing inputs" ? rateFields.map((field) => ({
    key: field.key, name: field.label, detail: String(displayColumn(field, rateColumnValue(currentRates, field.key))),
    source: rules.find((rule) => rule.rateKey === field.key)?.sourceName ?? "Rate card", removed: rate.hiddenPricingInputs?.includes(field.key), formula: builtInRateInputKey(field.key),
  })) : tab === "Pricing fields" ? Object.entries(orderFormulaFields([])).map(([key, name]) => ({
    key, name: rate.pricingFieldOverrides?.[key]?.name ?? name, detail: key, removed: rate.pricingFieldOverrides?.[key]?.hidden,
    formula: rate.pricingFieldOverrides?.[key]?.formula ?? undefined, source: rate.pricingFieldOverrides?.[key]?.formula ? "Custom formula" : ["PRODUCT_COUNT", "SKU_COUNT", "FORMAT_COUNT", "EXISTING_FILES"].includes(key) ? "Order inputs" : "Calculated for the order",
  })) : tab === "Conditions" ? rules.map((rule) => ({
    key: rule.key, name: rule.applies, detail: rule.name, removed: rule.removed, source: rate.pricingRuleConditions?.[rule.key] ? "Custom condition" : rule.enabled === false ? "Disabled" : "Built-in rule",
  })) : rules.map((rule) => ({
    key: rule.key, name: rule.name, detail: rule.preset, removed: rule.removed, formula: rate.pricingFormulas?.[rule.key] ? rule.formula : undefined, source: rate.pricingFormulas?.[rule.key] ? "Custom formula in use" : "Default formula in use",
  }));
  const columnsByTab = {
    "Pricing inputs": ["Input", "Current value", "Source"],
    "Pricing fields": ["Pricing field", "Formula key", "Source"],
    Conditions: ["Condition", "Used by", "Status"],
    "Formula presets": ["Pricing rule", "Default formula", "Status"],
  };
  return <div className="space-y-2">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-sm font-semibold">{tab === "Pricing inputs" ? "Current rate card values" : `Built-in ${tab.toLowerCase()}`}</h3>
      {defaults.some(({ removed }) => removed) && <button type="button" className={buttonClass}
        aria-expanded={showRemoved} onClick={() => setShowRemoved(!showRemoved)}>{showRemoved ? "Hide removed" : "Show removed"}</button>}
    </div>
    <div className="overflow-x-auto"><table className={pricingTableClass} aria-label={`Built-in ${tab.toLowerCase()}`}>
      <thead><tr>{columnsByTab[tab].map((text) => <th key={text} scope="col">{text}</th>)}
        <th scope="col" className="w-1">Actions</th>
      </tr></thead>
      <tbody>{defaults.filter(({ removed }) => showRemoved || !removed).map((entry) => <tr key={entry.key}>
        <td className="font-medium">{entry.name}</td>
        <td className="break-words">
          {tab === "Pricing fields" || tab === "Formula presets" ? <code className="text-xs">{entry.detail}</code> : entry.detail}
          {entry.formula && <code className="mt-1 block text-xs text-gray-500">{entry.formula}</code>}
        </td>
        <td className="text-gray-600 dark:text-gray-400">{entry.removed ? "Removed" : entry.source}</td>
        <td><div className="flex gap-1">
          {entry.removed ? <button type="button" className={buttonClass} title={`Restore ${entry.name}`}
            aria-label={`Restore ${entry.name}`} onClick={() => onRestore(entry)}><RotateCcw size={15} /></button> : <>
            <button type="button" className={buttonClass} title={`Edit ${entry.name}`}
              aria-label={`Edit ${entry.name}`} onClick={() => onEdit(entry)}><Pencil size={15} /></button>
            <button type="button" className={buttonClass} title={`Remove ${entry.name}`}
              aria-label={`Remove ${entry.name}`} onClick={() => onRemove(entry)}><Trash2 size={15} className="text-error-500" /></button>
          </>}
          {tab === "Formula presets" && <button type="button" className={`${buttonClass} whitespace-nowrap`}
            aria-label={`Copy ${entry.name} as preset`} disabled={(rate.pricingPresets?.length ?? 0) >= 50}
            onClick={() => onUsePreset(entry.key as PricingFormulaKey)}>Copy as preset</button>}
        </div></td>
      </tr>)}</tbody>
    </table></div>
  </div>;
}

function GroupRulesDialog({ groupName, members, groupKey, groups, onMove, onClose }: {
  groupName: string; members: ReturnType<typeof pricingRuleMembers>; groupKey: string; groups: { key: string; name: string }[];
  onMove: (id: string, target: string) => void; onClose: () => void;
}) {
  const [selection, setSelection] = useState("");
  const [error, setError] = useState("");
  const move = (id: string, target: string) => {
    try {
      onMove(id, target);
      setError("");
      setSelection("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to move the rule.");
    }
  };
  const assigned = members.filter((rule) => rule.groupKey === groupKey);
  const available = members.filter((rule) => rule.groupKey !== groupKey);
  return <InventoryDialog title={`Rules in ${groupName}`} onClose={onClose} wide>
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Rules in {groupName}</h3>
        <button type="button" className={buttonClass} onClick={onClose}>Done</button>
      </header>
      <InventoryMessage error={error} />
      {assigned.length ? <div className="overflow-x-auto"><table className={pricingTableClass} aria-label={`Rules in ${groupName}`}>
        <thead><tr><th scope="col">Rule</th><th scope="col">Calculation</th><th scope="col">Rate or source</th>{groups.length > 1 && <th scope="col">Move to</th>}</tr></thead>
        <tbody>{assigned.map((rule) => <tr key={rule.id}>
          <td className="font-medium">{rule.name}{rule.enabled === false && <span className="ml-2 text-xs text-gray-500">Disabled</span>}</td>
          <td><code className="break-words text-xs">{rule.formula}</code></td>
          <td>{("sourceName" in rule && rule.sourceName) || rule.detail || "—"}</td>
          {groups.length > 1 && <td><select className={`${inputClass} min-w-36`} value={groupKey} aria-label={`Move ${rule.name} to group`}
            onChange={(event) => move(rule.id, event.target.value)}>
            {groups.map(({ key, name }) => <option key={key} value={key}>{name}</option>)}
          </select></td>}
        </tr>)}</tbody>
      </table></div> : <p className="text-sm text-gray-500">No rules assigned.</p>}
      {available.length > 0 && <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-48 flex-1"><Field label="Add existing rule"><select className={inputClass} value={selection}
          onChange={(event) => setSelection(event.target.value)}>
          <option value="">Choose a rule</option>
          {available.map((rule) => <option key={rule.id} value={rule.id}>{rule.name}</option>)}
        </select></Field></div>
        <button type="button" className={primaryClass} disabled={!selection} onClick={() => move(selection, groupKey)}>Move to group</button>
      </div>}
    </div>
  </InventoryDialog>;
}

export function PricingConfiguration({ tab, rate, setRate, columns, titles }: {
  tab: Exclude<typeof pricingConfigurationTabs[number], "Columns">; rate: Rate; setRate: (rate: Rate) => void;
  columns?: InventoryColumns; titles?: OrderOptionTitles;
}) {
  const [editing, setEditing] = useState<number>();
  const [editingDefault, setEditingDefault] = useState<DefaultEntry>();
  const [removingDefault, setRemovingDefault] = useState<DefaultEntry>();
  const [presetRule, setPresetRule] = useState<PricingFormulaKey>();
  const [groupKey, setGroupKey] = useState<string>();
  const [error, setError] = useState("");
  const inputs = rate.pricingInputs ?? [];
  const conditions = rate.pricingConditions ?? [];
  const fields = rate.formulaColumns ?? [];
  const presets = rate.pricingPresets ?? [];
  const groups = rate.pricingGroups ?? defaultPricingGroups;
  const type = { "Pricing inputs": "pricing input", "Pricing fields": "pricing field", Conditions: "condition", "Pricing groups": "pricing group", "Formula presets": "formula preset" }[tab];
  const entries = tab === "Pricing inputs" ? inputs.map((input) => ({ ...input, detail: String(input.value) }))
    : tab === "Conditions" ? conditions.map((condition) => ({ ...condition, detail: condition.formula }))
      : tab === "Pricing fields" ? fields.map((field) => ({ ...field, detail: field.formula }))
        : tab === "Formula presets" ? presets.map((preset) => ({ ...preset, detail: preset.formula }))
          : groups.map((group) => ({ ...group, detail: "" }));
  const isGroup = tab === "Pricing groups";
  const members = isGroup ? pricingRuleMembers(rate, columns, titles) : [];
  const activeGroup = groups.find(({ key }) => key === groupKey);
  const apply = (next: Rate) => {
    validatePricingFormulas(next);
    validateOrderTabs({ ...next, customOrderTabs: next.customOrderTabs?.map((orderTab) => ({ ...orderTab, enabled: false })) });
    setRate(next);
    setEditing(undefined);
    setEditingDefault(undefined);
    setRemovingDefault(undefined);
    setError("");
  };
  const changeDefaultAvailability = (key: string, removed: boolean) => {
    try {
      if (tab === "Pricing inputs") {
        const remaining = (rate.hiddenPricingInputs ?? []).filter((item) => item !== key);
        apply({ ...rate, hiddenPricingInputs: removed ? [...remaining, key] : remaining });
      } else if (tab === "Pricing fields") {
        apply({ ...rate, pricingFieldOverrides: {
          ...rate.pricingFieldOverrides, [key]: { ...rate.pricingFieldOverrides?.[key], hidden: removed },
        } });
      } else {
        apply(setPricingRuleRemoved(rate, key as PricingFormulaKey, removed));
      }
    } catch (reason) {
      setRemovingDefault(undefined);
      setError(reason instanceof Error ? reason.message : "Unable to update this default.");
    }
  };
  const defaultEditor = editingDefault && (() => {
    const { key, name } = editingDefault;
    const onClose = () => setEditingDefault(undefined);
    if (tab === "Pricing inputs") {
      const field = columnsFor("rate").find((column) => column.key === key);
      if (!field) return null;
      const percent = field.type === "percent";
      const scale = percent ? 100 : 1;
      const rule = builtInPricingRules(rate, columns, titles).find(({ rateKey }) => rateKey === key);
      const source = rule && rate.pricingRateSources?.[rule.key];
      const value = Number(rateColumnValue(effectivePricingRates(rate), key));
      return <NamedValueEditor title={`Edit ${source ? `${name} (${rule.sourceName})` : name}`} name={name} readOnlyName
        value={percent ? Number((value * scale).toPrecision(15)) : value} valueLabel={percent ? "Percentage (%)" : "Value"} onClose={onClose}
        onApply={(_, amount) => {
          if (amount < 0 || (percent && amount > 100)) throw new Error(percent ? "Enter a percentage from 0 to 100." : "Enter a nonnegative value.");
          if (["inclSku", "batch", "validity", "payDays"].includes(key) &&
            (!Number.isSafeInteger(amount) || (key !== "inclSku" && amount < 1))) {
            throw new Error(key === "inclSku" ? "Enter a nonnegative whole number." : "Enter a whole number of at least 1.");
          }
          const numeric = amount / scale;
          if (source) apply({ ...rate, pricingInputs: inputs.map((input) => input.key === source ? { ...input, value: numeric } : input) });
          else if (key.startsWith("tier_")) apply({ ...rate, tiers: { ...rate.tiers, [rateTierKey(key)]: numeric } });
          else apply({ ...rate, [key]: numeric });
        }} />;
    }
    if (tab === "Pricing fields") {
      const originalName = orderFormulaFields([])[key];
      return <PricingFormulaDialog title={`Edit ${name}`} column={{ key, name }}
        formula={rate.pricingFieldOverrides?.[key]?.formula ?? key} defaultFormula={key}
        fields={{ ...orderFormulaFields([]), ...pricingInputFields(inputs, rate) }} fieldDetails={pricingFieldDetails(rate)} onClose={onClose}
        formulaHelp="This formula reads the original order values and supplies the value to workspace pricing formulas."
        onSave={(draft) => apply({ ...rate, pricingFieldOverrides: { ...rate.pricingFieldOverrides, [key]: {
          name: draft.name === originalName ? undefined : draft.name, formula: draft.formula === key ? undefined : draft.formula,
        } } })} />;
    }
    const ruleKey = key as PricingFormulaKey;
    if (tab === "Conditions") {
      const defaultFormula = defaultTierConditions[ruleKey] ?? "1";
      return <PricingFormulaDialog title={`Edit condition for ${editingDefault.detail}`}
        formula={rate.pricingRuleConditions?.[ruleKey] ?? defaultFormula} defaultFormula={defaultFormula}
        fields={pricingRuleConditionFields(rate, ruleKey)} fieldDetails={pricingFieldDetails(rate)} onClose={onClose}
        formulaHelp={defaultTierConditions[ruleKey] ? "Matching tiers are checked in order: Complex, Standard, Simple."
          : "The rule runs when its required order data is present and this formula returns a nonzero value."}
        onSave={({ formula }) => {
          const next = { ...rate.pricingRuleConditions };
          if (formula === defaultFormula) delete next[ruleKey];
          else next[ruleKey] = formula;
          apply({ ...rate, pricingRuleConditions: next });
        }} />;
    }
    const rule = builtInPricingRules(rate, columns, titles).find((item) => item.key === ruleKey);
    if (!rule) return null;
    const spec = pricingFormulaSpec(rate, ruleKey);
    return <PricingFormulaDialog title={`Edit formula for ${name}`}
      formula={rule.formula} defaultFormula={rule.preset}
      fields={{ ...spec.fields, ...pricingInputFields(inputs, rate) }} fieldDetails={pricingFieldDetails(rate)} onClose={onClose}
      savedPresets={presets.filter(({ rule }) => rule === ruleKey).map((preset) => ({
        ...preset, formula: signedPricingFormula(rate, preset.rule, preset.formula, preset.signed),
      }))}
      onSave={({ formula }) => apply(setPricingRuleFormula(rate, ruleKey, formula))} />;
  })();
  const remove = (key: string) => {
    try {
      if (tab === "Pricing fields") apply({ ...rate, formulaColumns: fields.filter((item) => item.key !== key) });
      if (tab === "Pricing inputs") apply({ ...rate, pricingInputs: inputs.filter((item) => item.key !== key) });
      if (tab === "Formula presets") apply({ ...rate, pricingPresets: presets.filter((item) => item.key !== key) });
      if (tab === "Conditions") apply({ ...rate, pricingConditions: conditions.filter((item) => item.key !== key) });
      if (isGroup) {
        const remaining = groups.filter((item) => item.key !== key);
        const target = remaining[0].key;
        const linkedRules = builtInPricingRules(rate).filter((rule) => rule.removed && rule.groupKey === key)
          .map((rule) => ({ ...rule, id: `rule:${rule.key}` }));
        const next = [...members, ...linkedRules].filter((rule) => rule.groupKey === key)
          .reduce((draft, rule) => movePricingRule(draft, rule.id, target), rate);
        apply({ ...next, pricingGroups: remaining });
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Remove references before deleting this entry.");
    }
  };
  const move = (index: number, offset: number) => {
    const next = [...groups];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    apply({ ...rate, pricingGroups: next });
  };
  return <section className={inventoryCard}>
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold">{tab}</h2>
      <button type="button" className={buttonClass} disabled={entries.length >= (isGroup ? 20 : tab === "Formula presets" ? 50 : 30)}
        onClick={() => { setPresetRule(undefined); setEditing(entries.length); }}><Plus size={15} /> Add {type}</button>
    </header>
    {tab === "Pricing inputs" && <p className="text-sm text-gray-500">Use these numbers in formulas or select one as a rule’s rate source. Enter percentages as decimals.</p>}
    {tab === "Conditions" && <p className="text-sm text-gray-500">Name a condition and select it under Apply when. Its formula must return a nonzero value to run the adjustment.</p>}
    <WorkspaceDefaults key={tab} tab={tab} rate={rate} columns={columns} titles={titles}
      onEdit={setEditingDefault} onRemove={setRemovingDefault} onRestore={({ key }) => changeDefaultAvailability(key, false)}
      onUsePreset={(rule) => { setPresetRule(rule); setEditing(presets.length); }} />
    <InventoryMessage error={error} />
    {defaultEditor}
    {removingDefault && <InventoryDialog title="Remove default" onClose={() => setRemovingDefault(undefined)}>
      <div className="space-y-4">
        <h3 className="font-semibold">Remove {removingDefault.name}?</h3>
        <p className="text-sm text-gray-500">{tab === "Pricing inputs" ? "This removes the input from formula selection. Rules that use the rate card value directly keep using it."
          : tab === "Pricing fields" ? "Workspace formulas must stop referencing this field before it can be removed."
            : "This removes the associated rule from pricing after you save the rate card."} Use Show removed to restore it.</p>
        <div className="flex justify-end gap-2">
          <button type="button" className={buttonClass} onClick={() => setRemovingDefault(undefined)}>Cancel</button>
          <button type="button" className={`${buttonClass} text-error-600`} onClick={() => changeDefaultAvailability(removingDefault.key, true)}>Remove</button>
        </div>
      </div>
    </InventoryDialog>}
    {entries.length ? <div className="overflow-x-auto">
      <table className={pricingTableClass} aria-label={tab}>
        <thead><tr><th scope="col">{isGroup ? "Group" : "Workspace name"}</th><th scope="col">{isGroup ? "Assigned rules" : tab === "Pricing inputs" ? "Value" : "Formula"}</th>
          <th scope="col" className="w-1">Actions</th></tr></thead>
        <tbody>{entries.map((entry, index) => <tr key={entry.key}>
          <td className="font-medium">{entry.name}{!isGroup && tab !== "Conditions" &&
            <code className="mt-1 block text-xs font-normal text-gray-500">{entry.key}</code>}</td>
          {isGroup ? <td className="text-gray-600 dark:text-gray-400">
            {members.filter((rule) => rule.groupKey === entry.key).map(({ name }) => name).join(", ") || "No rules assigned"}
          </td> : <td><code className="break-all text-xs">{entry.detail}</code></td>}
          <td><div className="flex gap-1">
            {isGroup && <>
              <button type="button" className={buttonClass} aria-label={`Manage rules in ${entry.name}`} onClick={() => setGroupKey(entry.key)}><ListPlus size={15} /></button>
              <button type="button" className={buttonClass} aria-label={`Move ${entry.name} up`} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp size={15} /></button>
              <button type="button" className={buttonClass} aria-label={`Move ${entry.name} down`} disabled={index === groups.length - 1} onClick={() => move(index, 1)}><ArrowDown size={15} /></button>
            </>}
            <button type="button" className={buttonClass} aria-label={`Edit ${entry.name}`} onClick={() => { setPresetRule(undefined); setEditing(index); }}><Pencil size={15} /></button>
            <button type="button" className={buttonClass} aria-label={`Remove ${entry.name}`} disabled={isGroup && groups.length === 1}
              onClick={() => remove(entry.key)}><Trash2 size={15} className="text-error-500" /></button>
          </div></td>
        </tr>)}</tbody>
      </table>
    </div> : null}
    {isGroup && activeGroup && <GroupRulesDialog groupName={activeGroup.name} groupKey={activeGroup.key} members={members} groups={groups}
      onMove={(id, target) => apply(movePricingRule(rate, id, target))} onClose={() => setGroupKey(undefined)} />}
    {editing !== undefined && tab === "Pricing fields" &&
      <PricingFieldEditor rate={rate} index={editing} onApply={apply} onClose={() => setEditing(undefined)} />}
    {editing !== undefined && tab === "Formula presets" && <PricingPresetEditor rate={rate} preset={presets[editing]} defaultRule={presetRule} columns={columns} titles={titles}
      onClose={() => setEditing(undefined)} onApply={(preset) => {
        const next = [...presets];
        next[editing] = preset;
        apply({ ...rate, pricingPresets: next });
      }} />}
    {editing !== undefined && tab === "Conditions" &&
      <PricingFormulaDialog title={conditions[editing] ? "Edit condition" : "Add condition"}
        conditionName={conditions[editing]?.name ?? ""} formula={conditions[editing]?.formula ?? ""}
        fields={configuredOrderFormulaFields(rate, fields)} fieldDetails={pricingFieldDetails(rate)} onClose={() => setEditing(undefined)}
        onSave={({ name, formula }) => {
          const next: PricingCondition[] = [...conditions];
          next[editing] = { name, formula, key: next[editing]?.key ?? pricingConfigKey(name, "COND", conditions) };
          apply({ ...rate, pricingConditions: next });
        }} />}
    {editing !== undefined && (tab === "Pricing inputs" || isGroup) &&
      <NamedValueEditor title={entries[editing] ? `Edit ${type}` : `Add ${type}`} name={entries[editing]?.name ?? ""}
        value={isGroup ? undefined : inputs[editing]?.value ?? 0} onClose={() => setEditing(undefined)}
        onApply={(name, value) => {
          if (isGroup) {
            const next = [...groups];
            next[editing] = { name, key: next[editing]?.key ?? pricingConfigKey(name, "group", groups) };
            apply({ ...rate, pricingGroups: next });
          } else {
            const next: PricingInput[] = [...inputs];
            next[editing] = { name, value, key: next[editing]?.key ?? pricingConfigKey(name, "INPUT", inputs) };
            apply({ ...rate, pricingInputs: next });
          }
        }} />}
  </section>;
}
