import type { InventoryColumns, OrderOptionGroup, OrderOptionTitles, PricingFormulaKey, Rate } from "@/api/inventory";
import { ruleCondition } from "./documentEngine";
import { columnsFor, displayColumn, inventoryColumnLabel, orderOptionTitles, rateColumnValue } from "./InventoryColumns";
import { adjustmentFormula, defaultPricingGroups, effectivePricingRates, pricingFormulaSpec, signedPricingFormula } from "./pricingFormulaSettings";

export function pricingGroupKey(rate: Rate, preferred: string) {
  const groups = rate.pricingGroups ?? defaultPricingGroups;
  return groups.find(({ key }) => key === preferred)?.key ?? groups[0].key;
}

export function builtInPricingRules(rate: Rate, columns?: InventoryColumns, titles?: OrderOptionTitles) {
  const sku = inventoryColumnLabel(columns, "products", "skus", "SKUs");
  const groupTitle = (group: OrderOptionGroup) => titles?.[group] ?? orderOptionTitles[group];
  const definitions: Record<PricingFormulaKey, {
    name: string; group: string; applies: string; rateKey?: string; source?: OrderOptionGroup; enabled?: boolean;
  }> = {
    Simple: { name: "Simple tier", group: "tiers", applies: "Both tier questions are No", rateKey: "tier_simple" },
    Standard: { name: "Standard tier", group: "tiers", applies: "Only the second tier question is Yes", rateKey: "tier_standard" },
    Complex: { name: "Complex tier", group: "tiers", applies: "The first tier question is Yes", rateKey: "tier_complex" },
    sku: { name: "Extra SKU rate", group: "creation", applies: `${sku} per product above ${rate.inclSku}`, rateKey: "sku" },
    formats: { name: "Extra format surcharge", group: "creation", applies: "Each extra format per product", rateKey: "fmtPct" },
    volume: { name: groupTitle("vol"), group: "creation", applies: "Highest eligible product-count band", source: "vol", enabled: rate.groupsEnabled?.vol !== false },
    express: { name: "Express surcharge", group: "creation", applies: "Express delivery selected", rateKey: "expressPct", enabled: rate.expressOn !== false },
    existing: { name: "Existing files", group: "creation", applies: "Existing files entered", rateKey: "existing", enabled: rate.existingOn !== false },
    creationTotal: { name: "Creation total", group: "creation", applies: "After creation adjustments" },
    onboarding: { name: "Onboarding", group: "onboarding", applies: "Hosting is active", source: "plans", enabled: rate.groupsEnabled?.plans !== false },
    hosting: { name: "Hosting", group: "hosting", applies: "Hosting plan selected or suggested", source: "plans", enabled: rate.groupsEnabled?.plans !== false },
    term: { name: "Hosting term adjustment", group: "hosting", applies: "An enabled hosting term applies", source: "years",
      enabled: rate.groupsEnabled?.plans !== false && rate.groupsEnabled?.years !== false },
    gst: { name: "GST", group: "tax", applies: "Taxable supply", rateKey: "gst" },
    optional: { name: groupTitle("optional"), group: "optional", applies: "Item selected", source: "optional", enabled: rate.groupsEnabled?.optional !== false },
  };
  const numericRate = effectivePricingRates(rate);
  return (Object.keys(definitions) as PricingFormulaKey[]).map((key) => {
    const item = definitions[key];
    const field = item.rateKey ? columnsFor("rate", columns).find((column) => column.key === item.rateKey)
      ?? columnsFor("rate").find((column) => column.key === item.rateKey) : undefined;
    const input = rate.pricingInputs?.find(({ key: inputKey }) => inputKey === rate.pricingRateSources?.[key]);
    const preset = signedPricingFormula(rate, key, pricingFormulaSpec(rate, key).formula);
    const custom = rate.pricingFormulas?.[key];
    const formula = custom ? signedPricingFormula(rate, key, custom, rate.signedPricingRules?.includes(key)) : preset;
    return { ...item, key, name: field?.label ?? item.name,
      applies: rate.pricingRuleConditions?.[key] ?? item.applies,
      removed: rate.disabledPricingRules?.includes(key) ?? false,
      groupKey: pricingGroupKey(rate, rate.pricingRuleGroups?.[key] ?? item.group),
      preset, formula,
      detail: field ? displayColumn(field, rateColumnValue(numericRate, field.key)) : item.source ? groupTitle(item.source) : "",
      sourceName: input?.name,
    };
  });
}

export function pricingRuleMembers(rate: Rate, columns?: InventoryColumns, titles?: OrderOptionTitles) {
  return [
    ...builtInPricingRules(rate, columns, titles).filter((rule) => !rule.removed).map((rule) => ({ ...rule, id: `rule:${rule.key}` })),
    ...(rate.adjustments ?? []).map((rule, index) => ({
      id: `adjustment:${index}`, name: rule.name, groupKey: pricingGroupKey(rate, rule.groupKey ?? "creation"),
      formula: adjustmentFormula(rule), detail: "", applies: ruleCondition(rule, rate.pricingConditions), enabled: rule.enabled,
    })),
    ...(rate.customOrderTabs ?? []).map((tab) => ({
      id: `tab:${tab.key}`, name: tab.name, groupKey: pricingGroupKey(rate, tab.groupKey ?? (tab.target === "volume" ? "creation" : tab.target)),
      formula: tab.formula, detail: tab.name, applies: tab.condition, enabled: tab.enabled,
    })),
  ];
}

export function movePricingRule(rate: Rate, id: string, groupKey: string): Rate {
  if (id.startsWith("rule:")) return { ...rate, pricingRuleGroups: { ...rate.pricingRuleGroups, [id.slice(5)]: groupKey } };
  if (id.startsWith("adjustment:")) return { ...rate,
    adjustments: rate.adjustments?.map((rule, index) => index === Number(id.slice(11)) ? { ...rule, groupKey } : rule) };
  return { ...rate, customOrderTabs: rate.customOrderTabs?.map((tab) => tab.key === id.slice(4) ? { ...tab, groupKey } : tab) };
}
