import { adjustmentFormulaLimit, compileFormula } from "./pricingFormula.js";

const productFields = {
  SKU_COUNT: "SKU count for this product",
  FORMAT_COUNT: "Extra format count for this product",
  TIER_RATE: "Assigned tier unit rate",
};
const orderFields = {
  PRODUCT_COUNT: "Products selected",
  SKU_COUNT: "SKU count for this order",
  EXTRA_SKUS: "SKUs above the included limit",
  FORMAT_COUNT: "Extra format count for this order",
  TIER_TOTAL: "Product tier charges",
  SKU_TOTAL: "Extra SKU adjustment",
  FORMAT_TOTAL: "Extra format adjustment",
  CREATION_SUBTOTAL: "Creation before volume adjustment",
  VOLUME_ADJUSTMENT: "Signed volume adjustment",
  AFTER_VOLUME: "Creation after volume adjustment",
  EXPRESS_AMOUNT: "Signed express adjustment",
  EXISTING_FILES: "Existing files entered",
  EXISTING_AMOUNT: "Signed existing-file adjustment",
  CREATION_BASE: "Creation before custom adjustments",
};
const tierFactor = { product: "1", skus: "SKU_COUNT", formats: "FORMAT_COUNT" };

export const defaultPricingGroups = [
  { key: "tiers", name: "Product tiers" },
  { key: "creation", name: "Creation" },
  { key: "onboarding", name: "Onboarding" },
  { key: "hosting", name: "Hosting" },
  { key: "tax", name: "Tax" },
  { key: "optional", name: "Optional items" },
];

const rateProperties = { sku: "sku", formats: "fmtPct", express: "expressPct", existing: "existing", gst: "gst" };
const tiers = ["Simple", "Standard", "Complex"];

export function setPricingRuleRemoved(rate, key, removed) {
  const next = (rate.disabledPricingRules ?? []).filter((item) => item !== key);
  return { ...rate, disabledPricingRules: removed ? [...next, key] : next };
}

export function pricingRuleSign(rate, key) {
  return (rate.adjustmentOperations?.[key] ?? (key === "volume" || key === "term" ? "subtract" : "add")) === "subtract" ? -1 : 1;
}

export function signedPricingFormula(rate, key, formula, signed = false) {
  return signed || pricingRuleSign(rate, key) === 1 ? formula : `-(${formula})`;
}

export function setPricingRuleFormula(rate, key, formula) {
  const pricingFormulas = { ...rate.pricingFormulas };
  const signedPricingRules = (rate.signedPricingRules ?? []).filter((rule) => rule !== key);
  if (formula === signedPricingFormula(rate, key, pricingFormulaSpec(rate, key).formula)) {
    delete pricingFormulas[key];
  } else {
    pricingFormulas[key] = formula;
    signedPricingRules.push(key);
  }
  return { ...rate, pricingFormulas, signedPricingRules };
}

export function effectivePricingRates(rate) {
  if (!Object.keys(rate.pricingRateSources ?? {}).length) return rate;
  const next = { ...rate, tiers: { ...rate.tiers } };
  const values = new Map((rate.pricingInputs ?? []).map(({ key, value }) => [key, value]));
  for (const [rule, source] of Object.entries(rate.pricingRateSources)) {
    const value = values.get(source);
    if (!Number.isFinite(value)) continue;
    if (tiers.includes(rule)) next.tiers[rule] = value;
    else if (Object.hasOwn(rateProperties, rule)) next[rateProperties[rule]] = value;
  }
  return next;
}

const rateInputDefinitions = {
  tier_simple: ["RATE_SIMPLE_TIER", "Simple tier rate"],
  tier_standard: ["RATE_STANDARD_TIER", "Standard tier rate"],
  tier_complex: ["RATE_COMPLEX_TIER", "Complex tier rate"],
  inclSku: ["RATE_INCLUDED_SKUS", "SKUs included"],
  sku: ["RATE_EXTRA_SKU", "Extra SKU rate"],
  existing: ["RATE_EXISTING_FILE", "Existing object rate"],
  change: ["RATE_CHANGE_REQUEST", "Change request rate"],
  batch: ["RATE_PRODUCTS_PER_BATCH", "Products per batch"],
  validity: ["RATE_QUOTE_VALIDITY", "Quote validity (days)"],
  payDays: ["RATE_PAYMENT_DAYS", "Payment due (days)"],
  gst: ["RATE_GST", "GST rate (decimal)"],
  fmtPct: ["RATE_EXTRA_FORMAT", "Extra format surcharge (decimal)"],
  expressPct: ["RATE_EXPRESS", "Express surcharge (decimal)"],
  renewCap: ["RATE_RENEWAL_CAP", "Renewal cap (decimal)"],
};

export function builtInRateInputKey(key) {
  return rateInputDefinitions[key]?.[0];
}

function availableRateInputs(rate) {
  const hidden = new Set(rate.hiddenPricingInputs ?? []);
  return Object.entries(rateInputDefinitions).filter(([key]) => !hidden.has(key));
}

export function pricingInputValues(rate) {
  const effective = effectivePricingRates(rate);
  const tierKeys = { tier_simple: "Simple", tier_standard: "Standard", tier_complex: "Complex" };
  const builtIn = availableRateInputs(rate).map(([key, [token]]) => [
    token, tierKeys[key] ? effective.tiers?.[tierKeys[key]] : effective[key],
  ]);
  return Object.fromEntries([...builtIn, ...(rate.pricingInputs ?? []).map(({ key, value }) => [key, value])]);
}

export function pricingFieldDetails(rate) {
  return Object.fromEntries([
    ...Object.entries(pricingInputValues(rate)).map(([key, value]) => [key, String(value)]),
    ...(rate.formulaColumns ?? []).map(({ key, formula }) => [key, formula]),
  ]);
}

export function pricingInputFields(inputs = [], rate) {
  const defaults = rate ? availableRateInputs(rate).map(([, definition]) => definition) : [];
  return Object.fromEntries([...defaults, ...inputs.map(({ key, name }) => [key, name])]);
}

export function pricingConfigKey(name, prefix, rows) {
  const uppercase = prefix !== "group";
  const id = pricingFieldKey(name, rows.map(({ key }) => ({
    key: "COL_" + key.slice(prefix.length + 1).toUpperCase(),
  }))).slice(4);
  return uppercase ? `${prefix}_${id}` : `group_${id.toLowerCase()}`;
}

export function pricingFormulaSpec(rate, key) {
  const input = rate.tierBases?.[key] ?? "product";
  if (["Simple", "Standard", "Complex"].includes(key)) {
    return { formula: `TIER_RATE * ${tierFactor[input]}`, fields: productFields };
  }
  switch (key) {
    case "creationTotal": {
      const columns = rate.formulaColumns ?? [];
      const fields = {
        CREATION_AFTER_ADJUSTMENTS: "Creation including custom adjustments",
        SAVED_FIELD_ADJUSTMENTS: "Net amount from previously applied pricing fields",
        ...configuredOrderFormulaFields(rate, columns),
      };
      const savedFields = columns.filter((column) => column.apply !== "reference")
        .map((column) => ` ${column.apply === "subtract" ? "-" : "+"} ${column.key}`).join("");
      const formula = "CREATION_AFTER_ADJUSTMENTS" + savedFields;
      return { fields, formula: formula.length <= 500 ? formula : "CREATION_AFTER_ADJUSTMENTS + SAVED_FIELD_ADJUSTMENTS" };
    }
    case "sku": {
      const unit = { excess: "SKU_COUNT - INCLUDED_SKUS", all: "SKU_COUNT", once: "1" }[rate.skuMode ?? "excess"];
      return { formula: `IF(SKU_COUNT > INCLUDED_SKUS, (${unit}) * SKU_RATE, 0)`,
        fields: { ...productFields, INCLUDED_SKUS: "SKUs included", SKU_RATE: "Extra SKU rate" } };
    }
    case "formats": {
      const base = { tiers: "TIER_AMOUNT", tiersAndSkus: "TIER_AMOUNT + SKU_AMOUNT", sku: "SKU_AMOUNT",
        Simple: "SIMPLE_RATE", Standard: "STANDARD_RATE", Complex: "COMPLEX_RATE" }[rate.formatBase ?? "tiers"];
      return { formula: `ROUND(MAX(0, ${base}) * FORMAT_RATE * FORMAT_COUNT)`, fields: {
        ...productFields, TIER_AMOUNT: "Calculated tier amount", SKU_AMOUNT: "Signed SKU adjustment",
        SIMPLE_RATE: "Simple tier unit rate", STANDARD_RATE: "Standard tier unit rate",
        COMPLEX_RATE: "Complex tier unit rate", FORMAT_RATE: "Extra format surcharge (decimal)",
      } };
    }
    case "volume":
    case "express": {
      const isVolume = key === "volume";
      const base = isVolume ? { creation: "CREATION_SUBTOTAL", tiersAndSkus: "TIER_TOTAL + SKU_TOTAL",
        tiers: "TIER_TOTAL", sku: "SKU_TOTAL", formats: "FORMAT_TOTAL" }[rate.volumeBase ?? "creation"]
        : { afterDiscount: "AFTER_VOLUME", creation: "CREATION_SUBTOTAL", tiers: "TIER_TOTAL",
          sku: "SKU_TOTAL", formats: "FORMAT_TOTAL" }[rate.expressBase ?? "afterDiscount"];
      const percent = isVolume ? "VOLUME_RATE" : "EXPRESS_RATE";
      const { PRODUCT_COUNT, SKU_COUNT, EXTRA_SKUS, FORMAT_COUNT, TIER_TOTAL, SKU_TOTAL, FORMAT_TOTAL, CREATION_SUBTOTAL, AFTER_VOLUME, VOLUME_ADJUSTMENT } = orderFields;
      return { formula: `ROUND(MAX(0, ${base}) * ${percent})`, fields: {
        PRODUCT_COUNT, SKU_COUNT, EXTRA_SKUS, FORMAT_COUNT, TIER_TOTAL, SKU_TOTAL, FORMAT_TOTAL, CREATION_SUBTOTAL,
        ...(isVolume ? { VOLUME_RATE: "Selected volume band percentage as a decimal" }
          : { AFTER_VOLUME, VOLUME_ADJUSTMENT, EXPRESS_RATE: "Express surcharge (decimal)" }),
      } };
    }
    case "existing": {
      const units = { files: "EXISTING_FILES", products: "PRODUCT_COUNT", order: "1" }[rate.existingBase ?? "files"];
      return { formula: `${units} * EXISTING_RATE`, fields: {
        EXISTING_FILES: orderFields.EXISTING_FILES, PRODUCT_COUNT: orderFields.PRODUCT_COUNT, EXISTING_RATE: "Existing object rate",
      } };
    }
    case "onboarding":
      return { formula: rate.onboardingBase === "products" ? "ONBOARDING_RATE * PRODUCT_COUNT" : "ONBOARDING_RATE",
        fields: { ONBOARDING_RATE: "Selected plan onboarding rate", PRODUCT_COUNT: orderFields.PRODUCT_COUNT } };
    case "hosting": {
      const annual = { plan: "IF(PER_PRODUCT_RATE > 0, PER_PRODUCT_RATE * PRODUCT_COUNT, FLAT_RATE)",
        flat: "FLAT_RATE", products: "PER_PRODUCT_RATE * PRODUCT_COUNT", combined: "FLAT_RATE + PER_PRODUCT_RATE * PRODUCT_COUNT" }[rate.hostingBase ?? "plan"];
      return { formula: `(${annual}) * TERM_YEARS`, fields: {
        FLAT_RATE: "Plan annual flat rate", PER_PRODUCT_RATE: "Plan annual rate per product",
        PRODUCT_COUNT: orderFields.PRODUCT_COUNT, TERM_YEARS: "Hosting or renewal term in years",
      } };
    }
    case "term":
      return { formula: `ROUND(${rate.termBase === "annual" ? "ANNUAL_HOSTING" : "GROSS_HOSTING"} * TERM_RATE)`, fields: {
        ANNUAL_HOSTING: "Hosting for one year", GROSS_HOSTING: "Hosting for the full term",
        TERM_YEARS: "Hosting or renewal term in years", TERM_RATE: "Term percentage as a decimal",
      } };
    case "gst":
      return { formula: "ROUND(TAXABLE_AMOUNT * GST_RATE)", fields: { TAXABLE_AMOUNT: "Taxable amount", GST_RATE: "GST component rate (decimal)" } };
    case "optional":
      return { formula: "ITEM_QUANTITY * ITEM_RATE", fields: {
        ITEM_QUANTITY: "Quantity from the configured item unit", ITEM_RATE: "Optional item rate",
        MANUAL_QUANTITY: "Entered quantity", ORDER_COUNT: "Once per order", PRODUCT_COUNT: orderFields.PRODUCT_COUNT,
        SKU_COUNT: orderFields.SKU_COUNT, EXTRA_SKUS: orderFields.EXTRA_SKUS, FORMAT_COUNT: orderFields.FORMAT_COUNT,
        TERM_YEARS: "Hosting term in years", TERM_MONTHS: "Hosting term in months",
      } };
  }
  throw new Error("Unknown pricing formula.");
}

export function orderFormulaFields(columns, adjustment = false, inputs = []) {
  return { ...orderFields, ...pricingInputFields(inputs), ...Object.fromEntries(columns.map(({ key, name }) => [key, name])),
    ...(adjustment ? { BASIS: "Amount or quantity selected for this adjustment", RATE: "Configured amount or decimal percentage",
      BALANCE: "Creation after previous custom adjustments", MATCH_COUNT: "Number of matching values" } : {}) };
}

export function configuredOrderFormulaFields(rate, columns = [], adjustment = false) {
  const fields = { ...orderFormulaFields(columns, adjustment, rate.pricingInputs), ...pricingInputFields([], rate) };
  for (const [key, override] of Object.entries(rate.pricingFieldOverrides ?? {})) {
    if (!Object.hasOwn(fields, key)) continue;
    if (override.hidden) delete fields[key];
    else if (override.name) fields[key] = override.name;
  }
  return fields;
}

export function pricingRuleConditionFields(rate, key) {
  const tier = ["Simple", "Standard", "Complex"].includes(key);
  return {
    ...pricingFormulaSpec(rate, key).fields,
    ...pricingInputFields(rate.pricingInputs, rate),
    ...(tier ? { TIER_Q1: "First tier question (1 for Yes)", TIER_Q2: "Second tier question (1 for Yes)" } : {}),
  };
}

export const defaultTierConditions = { Complex: "TIER_Q1", Standard: "NOT TIER_Q1 AND TIER_Q2", Simple: "NOT TIER_Q1 AND NOT TIER_Q2" };

const orderBasis = {
  tiers: "TIER_TOTAL", sku: "SKU_TOTAL", formats: "FORMAT_TOTAL", creation: "CREATION_SUBTOTAL",
  afterDiscount: "AFTER_VOLUME", product: "PRODUCT_COUNT", extraSku: "EXTRA_SKUS", format: "FORMAT_COUNT",
  order: "ORDER_COUNT", matched: "MATCHED_VALUE", excess: "EXCESS_VALUE",
};
export const matchedBasisTokens = {
  tiers: "MATCHED_TIER_TOTAL", sku: "MATCHED_SKU_TOTAL", formats: "MATCHED_FORMAT_TOTAL", creation: "MATCHED_CREATION_SUBTOTAL",
  afterDiscount: "MATCHED_AFTER_VOLUME", product: "MATCHED_PRODUCT_COUNT", extraSku: "MATCHED_EXTRA_SKUS", format: "MATCHED_FORMAT_COUNT",
};
const matchedLabels = {
  MATCHED_TIER_TOTAL: "Tier charges for matching products", MATCHED_SKU_TOTAL: "SKU charges for matching products",
  MATCHED_FORMAT_TOTAL: "Format charges for matching products", MATCHED_CREATION_SUBTOTAL: "Creation subtotal for matching products",
  MATCHED_AFTER_VOLUME: "Creation after volume adjustment for matching products", MATCHED_PRODUCT_COUNT: "Matching product count",
  MATCHED_EXTRA_SKUS: "Extra SKUs across matching products", MATCHED_FORMAT_COUNT: "Extra formats across matching products",
};

export function adjustmentFormulaFields(columns, rule, inputs = [], rate = {}) {
  return {
    ...configuredOrderFormulaFields({ ...rate, pricingInputs: inputs }, columns),
    ORDER_COUNT: "Order count",
    BALANCE: "Creation total before this adjustment",
    MATCH_COUNT: "Number of values matching the condition",
    MATCHED_VALUE: "Sum of values matching the condition",
    EXCESS_VALUE: "Matching values above the threshold",
    ...matchedLabels,
    ...(/\b(?:BASIS|RATE)\b/i.test(adjustmentFormula(rule)) ? { BASIS: "Previously configured basis", RATE: "Previously configured rate" } : {}),
  };
}

export function adjustmentFormula(rule) {
  if (rule.signedFormula) return rule.formula ?? "";
  const basis = (rule.metric === "productSkus" && matchedBasisTokens[rule.basis]) || orderBasis[rule.basis];
  const rate = rule.value.toLocaleString("en-US", { useGrouping: false, maximumSignificantDigits: 21 });
  const wrap = (value) => rule.operation === "add" ? value
    : rule.formula ? `-(${value})` : `-MIN(${value}, MAX(0, BALANCE))`;
  const legacy = rule.formula || "ROUND(MAX(0, BASIS) * RATE)";
  const explicit = wrap(legacy.replace(/\bBASIS\b/gi, basis).replace(/\bRATE\b/gi, rate));
  return explicit.length <= adjustmentFormulaLimit ? explicit : wrap(legacy);
}

export function pricingFieldKey(name, columns) {
  const stem = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  if (!stem && !name.trim()) return "";
  const base = (stem || "FIELD").slice(0, 28).replace(/_+$/g, "");
  const taken = new Set(columns.map(({ key }) => key));
  let key = `COL_${base}`;
  for (let suffix = 2; taken.has(key); suffix++) key = `COL_${base}_${suffix}`;
  return key;
}

export function validatePricingFormulas(rate) {
  for (const [key, formula] of Object.entries(rate.pricingRuleConditions ?? {})) {
    compileFormula(formula, Object.keys(pricingRuleConditionFields(rate, key)));
  }
  for (const [key, entry] of Object.entries(rate.pricingFieldOverrides ?? {})) {
    if (!Object.hasOwn(orderFields, key)) throw new Error("Choose an existing order pricing field.");
    if (entry.name != null && (!entry.name.trim() || entry.name.length > 100)) throw new Error("Enter a pricing field name of 1 to 100 characters.");
    if (entry.formula && !entry.hidden) compileFormula(entry.formula, Object.keys({ ...orderFormulaFields([]), ...pricingInputFields(rate.pricingInputs, rate) }));
  }
  for (const preset of rate.pricingPresets ?? []) {
    if (!preset.name.trim() || preset.name.length > 100) throw new Error("Enter a formula preset name of 1 to 100 characters.");
    const fields = { ...pricingFormulaSpec(rate, preset.rule).fields, ...pricingInputFields(rate.pricingInputs, rate) };
    compileFormula(preset.formula, Object.keys(fields));
  }
  for (const [key, formula] of Object.entries(rate.pricingFormulas ?? {})) {
    compileFormula(formula, Object.keys({ ...pricingFormulaSpec(rate, key).fields, ...pricingInputFields(rate.pricingInputs, rate) }));
  }
  const columns = rate.formulaColumns ?? [];
  const keys = new Set();
  columns.forEach((column, index) => {
    if (!/^COL_[A-Z0-9][A-Z0-9_]{0,31}$/.test(column.key) || keys.has(column.key)) throw new Error("Pricing field identifiers must be unique.");
    keys.add(column.key);
    if (!column.name.trim()) throw new Error("Enter a name for each pricing field.");
    compileFormula(column.formula, Object.keys(configuredOrderFormulaFields(rate, columns.slice(0, index))));
  });
  const inputs = rate.pricingInputs ?? [];
  const conditions = rate.pricingConditions ?? [];
  const groups = rate.pricingGroups ?? defaultPricingGroups;
  for (const rows of [inputs, conditions, groups]) {
    if (rows.some(({ name }) => !name.trim() || name.length > 100)
      || new Set(rows.map(({ key }) => key)).size !== rows.length) throw new Error("Use a name and a unique identifier for each pricing entry.");
  }
  for (const condition of conditions) {
    compileFormula(condition.formula, Object.keys(configuredOrderFormulaFields(rate, columns)));
  }
  if (!groups.length) throw new Error("Keep at least one pricing group.");
  const groupKeys = new Set(groups.map(({ key }) => key));
  if (Object.values(rate.pricingRuleGroups ?? {}).some((key) => !groupKeys.has(key))
    || (rate.customOrderTabs ?? []).some(({ groupKey }) => groupKey && !groupKeys.has(groupKey))) {
    throw new Error("Move its pricing rules to another group first.");
  }
  const values = new Map(inputs.map(({ key, value }) => [key, value]));
  if (inputs.some(({ value }) => !Number.isFinite(value))) throw new Error("Enter a number for each pricing input.");
  for (const [key, source] of Object.entries(rate.pricingRateSources ?? {})) {
    const value = values.get(source);
    if (value == null) throw new Error("Remove the rate source from its pricing rule first.");
    if (value < 0 || (["formats", "express", "gst"].includes(key) && value > 1)) {
      throw new Error("Rate sources need a nonnegative number. Use a decimal from 0 to 1 for percentages.");
    }
  }
  for (const rule of rate.adjustments ?? []) {
    if (rule.conditionKey && !conditions.some(({ key }) => key === rule.conditionKey)) throw new Error("Remove this condition from its adjustments first.");
    if (rule.groupKey && !groupKeys.has(rule.groupKey)) throw new Error("Move its adjustments to another group first.");
    if (rule.signedFormula) compileFormula(rule.formula ?? "", Object.keys(adjustmentFormulaFields(columns, rule, inputs, rate)));
    else if (rule.formula) compileFormula(rule.formula, Object.keys(configuredOrderFormulaFields(rate, columns, true)));
  }
}
