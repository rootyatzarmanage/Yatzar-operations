import { compileFormula } from "./pricingFormula.js";
import { configuredOrderFormulaFields, orderFormulaFields, pricingInputFields } from "./pricingFormulaSettings.js";

const column = (key, label, type = "number") => ({ key: "ROW_" + key, label, type });
export const orderTabTemplates = {
  blank: { label: "Custom table", target: "creation", selection: "all", fields: [], condition: "1", formula: "0" },
  volume: { label: "Volume discount", target: "volume", selection: "highest",
    fields: [column("MIN_PRODUCTS", "Minimum products"), column("DISCOUNT", "Discount (%)", "percent")],
    condition: "PRODUCT_COUNT >= ROW_MIN_PRODUCTS", priority: "ROW_MIN_PRODUCTS",
    formula: "-ROUND(MAX(0, CREATION_SUBTOTAL) * ROW_DISCOUNT)" },
  onboarding: { label: "Onboarding", target: "onboarding", selection: "all",
    fields: [column("SERVICE", "Service", "text"), column("RATE", "Onboarding rate (₹)")], condition: "1", formula: "ROW_RATE" },
  hosting: { label: "Hosting plan", target: "hosting", selection: "lowest",
    fields: [column("PLAN", "Plan name", "text"), column("LIMIT", "Product limit"),
      column("ANNUAL", "Annual hosting (₹)"), column("PER_PRODUCT", "Per-product hosting (₹)")],
    condition: "PRODUCT_COUNT <= ROW_LIMIT", priority: "ROW_LIMIT",
    formula: "IF(ROW_PER_PRODUCT > 0, ROW_PER_PRODUCT * PRODUCT_COUNT, ROW_ANNUAL) * TERM_YEARS" },
  term: { label: "Hosting term discount", target: "hosting", selection: "all",
    fields: [column("YEARS", "Term (years)"), column("DISCOUNT", "Discount (%)", "percent")],
    condition: "TERM_YEARS = ROW_YEARS", formula: "-ROUND(MAX(0, HOSTING_TOTAL) * ROW_DISCOUNT)" },
  optional: { label: "Optional items", target: "optional", selection: "all", customerQuantity: true,
    fields: [column("ITEM", "Item name", "text"), column("RATE", "Rate (₹)")],
    condition: "1", formula: "ROW_RATE * ROW_SELECTED_QUANTITY" },
};

export function orderTabFieldNames(rate, tab) {
  const earlyKeys = ["PRODUCT_COUNT", "SKU_COUNT", "EXTRA_SKUS", "FORMAT_COUNT", "TIER_TOTAL", "SKU_TOTAL", "FORMAT_TOTAL",
    "CREATION_SUBTOTAL", "AFTER_VOLUME", "VOLUME_ADJUSTMENT"];
  const allFields = volume ? { ...orderFormulaFields([], false, rate.pricingInputs), ...pricingInputFields([], rate) } : configuredOrderFormulaFields(rate, rate.formulaColumns);
  const volume = tab.target === "volume";
  const context = volume ? Object.fromEntries(Object.entries(allFields).filter(([key]) => earlyKeys.includes(key) || key.startsWith("INPUT_"))) : {
    ...allFields, CREATION_TOTAL: "Current creation total", ONBOARDING_TOTAL: "Current onboarding total",
    HOSTING_TOTAL: "Current hosting total", TERM_YEARS: "Selected hosting term (years)",
  };
  return {
    ...context,
    ...(tab.target === "optional" ? { ROW_SELECTED_QUANTITY: "Quantity selected in customer pricing" } : {}),
    ...Object.fromEntries(tab.fields.filter(({ type }) => type !== "text" && type !== "date").map(({ key, label }) => [key, label])),
  };
}

export function validateOrderTabs(rate) {
  for (const tab of rate.customOrderTabs ?? []) {
    if (!tab.name.trim() || tab.name.length > 100) throw new Error("Enter an order tab name of 1 to 100 characters.");
    if (tab.enabled && !tab.rows.some((row) => row.enabled)) throw new Error(`Add an enabled row to ${tab.name} or disable the tab.`);
    const fields = Object.keys(orderTabFieldNames(rate, tab));
    compileFormula(tab.condition, fields);
    if (tab.selection !== "all") compileFormula(tab.priority ?? "", fields);
    compileFormula(tab.formula, fields);
  }
}

export function calculateOrderTabs(tabs, fields, evaluate, target, quantities = {}) {
  const values = { ...fields };
  const totals = { volume: 0, creation: 0, onboarding: 0, hosting: 0, optional: 0 };
  const lines = [];
  const totalsFields = { volume: "AFTER_VOLUME", creation: "CREATION_TOTAL", onboarding: "ONBOARDING_TOTAL", hosting: "HOSTING_TOTAL" };
  for (const tab of tabs ?? []) {
    if (!tab.enabled || (target ? tab.target !== target : tab.target === "volume")) continue;
    const candidates = [];
    for (const row of tab.rows) {
      if (!row.enabled) continue;
      const rowFields = { ...values };
      if (tab.target === "optional") {
        rowFields.ROW_SELECTED_QUANTITY = tab.customerQuantity ? Number(quantities[`${tab.key}:${row.key}`]) || 0 : 1;
        if (!rowFields.ROW_SELECTED_QUANTITY) continue;
      }
      for (const { key, type } of tab.fields) {
        if (type !== "text" && type !== "date") rowFields[key] = Number(row.values[key] ?? 0);
      }
      if (!evaluate(`${tab.name} condition`, tab.condition, rowFields, 0)) continue;
      const rank = tab.selection === "all" ? 0 : evaluate(`${tab.name} ranking`, tab.priority, rowFields, 0);
      candidates.push({ row, rowFields, rank });
    }
    if (tab.selection !== "all") candidates.sort((a, b) => tab.selection === "highest" ? b.rank - a.rank : a.rank - b.rank);
    for (const { row, rowFields } of tab.selection === "all" ? candidates : candidates.slice(0, 1)) {
      const amount = evaluate(tab.name, tab.formula, rowFields, 0);
      if (!amount) continue;
      const nameField = tab.fields.find(({ type }) => type === "text");
      const name = nameField && row.values[nameField.key];
      lines.push({ key: `${tab.key}:${row.key}`, label: name ? `${tab.name} · ${name}` : tab.name, target: tab.target, amount });
      totals[tab.target] += amount;
    }
    const totalKey = totalsFields[tab.target];
    if (totalKey) values[totalKey] = fields[totalKey] + totals[tab.target];
    if (tab.target === "volume") values.VOLUME_ADJUSTMENT = fields.VOLUME_ADJUSTMENT + totals.volume;
  }
  return { totals, lines };
}
