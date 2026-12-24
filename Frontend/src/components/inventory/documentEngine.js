import { calculateOrderTabs } from "./orderTabSettings.js";
import { compileFormula } from "./pricingFormula.js";
import { defaultTierConditions, effectivePricingRates, matchedBasisTokens, pricingInputValues, pricingRuleSign } from "./pricingFormulaSettings.js";

// Document rendering and rate calculations from the supplied Asset Client Document Desk.
const DOC_CSS = `
.doc{font-family:Arial,Helvetica,sans-serif;font-size:10pt;color:#1a1a1a;line-height:1.42}
.doc .lh{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:1px solid #d0d7e2;padding-bottom:6px;margin-bottom:14px}
.doc .lh-name{font-weight:900;font-size:13pt;letter-spacing:.04em;color:#000}.doc .lh-name span{font-size:7.5pt;color:#1F4E9A;letter-spacing:.08em;font-weight:700}
.doc .lh-addr{font-size:7pt;color:#666;text-align:right;max-width:60%}
.doc .ft{margin-top:22px;border-top:1px solid #d0d7e2;padding-top:5px;font-size:7pt;color:#777;text-align:center}
.doc h1{font-size:18pt;color:#1F4E9A;font-weight:700;margin:0 0 4px;line-height:1.2}
.doc h2{font-size:11.5pt;color:#1F4E9A;font-weight:700;margin:14px 0 6px;page-break-after:avoid}
.doc h3{font-size:10.5pt;font-weight:700;margin:10px 0 4px}
.doc p{margin:0 0 7px}
.doc .sub{color:#595959;font-size:10.5pt}
.doc .ref{color:#595959;font-size:8.5pt;border-bottom:1.5px solid #1F4E9A;padding-bottom:6px;margin-bottom:12px}
.doc .cl{padding-left:34px;text-indent:-34px}
.doc ul,.doc ol{margin:0 0 8px 22px;padding:0}.doc ul{list-style:disc}.doc ol{list-style:decimal}.doc li{margin:0 0 3px}
.doc thead{display:table-header-group}.doc tbody{display:table-row-group}.doc tr{display:table-row}
.doc table{display:table;width:100%;border-collapse:collapse;margin:4px 0 10px;font-size:9.5pt}
.doc td,.doc th{border:1px solid #bfbfbf;padding:4px 6px;vertical-align:top;text-align:left}
.doc th{background:#1F4E9A;color:#fff;font-weight:700}
.doc table.sm{font-size:8pt;overflow-wrap:anywhere;table-layout:fixed}.doc table.sm td,.doc table.sm th{padding:3px 4px}
.doc table.kv td:first-child{background:#EAF0F8;font-weight:700}
.doc table.plain td,.doc table.sig td{border:none;padding:2px 10px 2px 0}
.doc .r{text-align:right}
.doc tr.sec td{background:#EAF0F8;font-weight:700;color:#1F4E9A}.doc tr.tot td{font-weight:700}.doc tr.grand td{background:#1F4E9A;color:#fff;font-weight:700}
.doc .ph{background:#fff59d;padding:0 2px;border-radius:2px}
.doc .note{background:#f1f5f9;border-left:3px solid #94a3b8;color:#475569;font-size:8.5pt;padding:6px 8px;margin:0 0 10px}
.doc .muted{color:#595959;font-size:9pt}
.doc img.qr{display:block}
`;
// ============================================================ CONSTANTS
const STATES = {
  "01": "Jammu and Kashmir",
  "02": "Himachal Pradesh",
  "03": "Punjab",
  "04": "Chandigarh",
  "05": "Uttarakhand",
  "06": "Haryana",
  "07": "Delhi",
  "08": "Rajasthan",
  "09": "Uttar Pradesh",
  10: "Bihar",
  11: "Sikkim",
  12: "Arunachal Pradesh",
  13: "Nagaland",
  14: "Manipur",
  15: "Mizoram",
  16: "Tripura",
  17: "Meghalaya",
  18: "Assam",
  19: "West Bengal",
  20: "Jharkhand",
  21: "Odisha",
  22: "Chhattisgarh",
  23: "Madhya Pradesh",
  24: "Gujarat",
  26: "Dadra and Nagar Haveli and Daman and Diu",
  27: "Maharashtra",
  29: "Karnataka",
  30: "Goa",
  31: "Lakshadweep",
  32: "Kerala",
  33: "Tamil Nadu",
  34: "Puducherry",
  35: "Andaman and Nicobar Islands",
  36: "Telangana",
  37: "Andhra Pradesh",
  38: "Ladakh",
  97: "Other Territory",
};
const CURRENCIES = [
  "INR",
  "USD",
  "EUR",
  "GBP",
  "AED",
  "SAR",
  "QAR",
  "SGD",
  "AUD",
  "NZD",
  "CAD",
  "JPY",
  "MYR",
];
const STAGES = [
  "Enquiry",
  "Proposal",
  "Order",
  "Delivery",
  "Go-live",
  "Account",
];
const DOC_STATUSES = [
  "Issued",
  "Sent",
  "Signed",
  "Accepted",
  "Paid",
  "Superseded",
  "Void",
];

const DEFAULT_RATE = {
  version: "2026.1",
  date: "2026-12-09",
  tiers: { Simple: 2500, Standard: 4500, Complex: 9000 },
  inclSku: 10,
  sku: 200,
  fmtPct: 0.3,
  expressPct: 0.25,
  existing: 1000,
  change: 1000,
  gst: 0.18,
  batch: 25,
  validity: 30,
  payDays: 15,
  renewCap: 0.08,
  plans: [
    { name: "Launch", max: 10, onb: 10000, host: 25000, per: 0 },
    { name: "Starter", max: 25, onb: 10000, host: 50000, per: 0 },
    { name: "Growth", max: 100, onb: 20000, host: 150000, per: 0 },
    { name: "Professional", max: 300, onb: 35000, host: 300000, per: 0 },
    { name: "Enterprise", max: 999999, onb: 35000, host: 0, per: 750 },
  ],
  vol: [
    [0, 0],
    [26, 0.1],
    [101, 0.15],
    [301, 0.2],
  ],
  years: [
    [1, 0],
    [2, 0.1],
    [3, 0.15],
  ],
  optional: [
    { k: "spot", name: "Category spotlight", rate: 7500, unit: "per month" },
    { k: "home", name: "Homepage feature", rate: 15000, unit: "per month" },
    { k: "news", name: "Newsletter feature", rate: 10000, unit: "each" },
    { k: "launch", name: "Launch pack", rate: 30000, unit: "each" },
    { k: "web", name: "Designer webinar", rate: 40000, unit: "each" },
    { k: "bundle", name: "Promotion bundle", rate: 150000, unit: "per year" },
    { k: "render", name: "Product render", rate: 2000, unit: "per view" },
    {
      k: "api",
      name: "Custom API integration",
      rate: 60000,
      unit: "from, scoped",
    },
  ],
};
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const todayISO = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
};
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
function fmtDate(iso) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}
function fmtShort(iso) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}`;
}
function addDays(iso, n) {
  const d = new Date(iso + "T00:00:00");
  d.setDate(d.getDate() + n);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}
const num = (x) => Math.round(Number(x) || 0).toLocaleString("en-IN");
const inr = (x) => "₹" + num(x);
const pct = (x) => Math.round((Number(x) || 0) * 10000) / 100 + "%";
function ccy(x, code) {
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: code,
      minimumFractionDigits: 2,
    }).format(x);
  } catch {
    return code + " " + (Number(x) || 0).toFixed(2);
  }
}
const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];
const TENS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
];
function w99(n) {
  return n < 20
    ? ONES[n]
    : TENS[Math.floor(n / 10)] + (n % 10 ? "-" + ONES[n % 10] : "");
}
function w999(n) {
  const h = Math.floor(n / 100),
    r = n % 100;
  return (
    (h ? ONES[h] + " Hundred" + (r ? " and " : "") : "") + (r ? w99(r) : "")
  );
}
function wordsIndian(n) {
  n = Math.floor(n);
  if (!n) return "Zero";
  const parts = [];
  const cr = Math.floor(n / 1e7);
  n %= 1e7;
  const lk = Math.floor(n / 1e5);
  n %= 1e5;
  const th = Math.floor(n / 1000);
  n %= 1000;
  if (cr) parts.push(wordsIndian(cr) + " Crore");
  if (lk) parts.push(w99(lk) + " Lakh");
  if (th) parts.push(w99(th) + " Thousand");
  if (n) parts.push(w999(n));
  return parts.join(" ");
}
function wordsIntl(n) {
  n = Math.floor(n);
  if (!n) return "Zero";
  const sc = ["", "Thousand", "Million", "Billion"];
  const parts = [];
  let i = 0;
  while (n > 0) {
    const c = n % 1000;
    if (c) parts.unshift(w999(c) + (sc[i] ? " " + sc[i] : ""));
    n = Math.floor(n / 1000);
    i++;
  }
  return parts.join(" ");
}
function amountWords(x, code) {
  x = Math.round((Number(x) || 0) * 100) / 100;
  const whole = Math.floor(x),
    frac = Math.round((x - whole) * 100);
  if (code === "INR")
    return (
      "Rupees " +
      wordsIndian(whole) +
      (frac ? " and " + w99(frac) + " Paise" : "") +
      " only"
    );
  const names = {
    USD: ["US Dollars", "Cents"],
    EUR: ["Euros", "Cents"],
    GBP: ["Pounds Sterling", "Pence"],
    AED: ["UAE Dirhams", "Fils"],
    SAR: ["Saudi Riyals", "Halalas"],
    QAR: ["Qatari Riyals", "Dirhams"],
    SGD: ["Singapore Dollars", "Cents"],
    AUD: ["Australian Dollars", "Cents"],
    NZD: ["New Zealand Dollars", "Cents"],
    CAD: ["Canadian Dollars", "Cents"],
    JPY: ["Japanese Yen", ""],
    MYR: ["Malaysian Ringgit", "Sen"],
  }[code] || [code, "Cents"];
  return (
    names[0] +
    " " +
    wordsIntl(whole) +
    (frac && names[1] ? " and " + w99(frac) + " " + names[1] : "") +
    " only"
  );
}

function regionLabel(c) {
  return c.region === "TN"
    ? "India — Tamil Nadu"
    : c.region === "IN"
      ? `India — ${STATES[c.stateCode] || "other state"}`
      : `International — ${c.country || "?"}`;
}

// ============================================================ PRICING
// Generated values must never be replaced by saved text from an older template or record.
const PRICING_FIELDS = {
  QUOTE_TABLE: "Quotation breakdown", SCHEDULE_TABLE: "Product schedule",
  PRICING_PLANS: "Hosting plans and terms", RATE_CARD: "Creation rates and volume discounts",
  PAYMENT_TABLE: "Payment schedule", OPTIONAL_TABLE: "Optional items", RENEWAL_TABLE: "Renewal options",
  INVOICE_TABLE: "Invoice items", PLAN: "Selected plan", TERM_YEARS: "Hosting term (years)",
  NO_PRODUCTS: "Product count", NO_SKUS: "SKU count", EXTRA_SKUS: "Extra SKU count", EXTRA_FORMATS: "Extra format count",
  SIMPLE_RATE: "Simple rate", STANDARD_RATE: "Standard rate", COMPLEX_RATE: "Complex rate",
  TIER_TOTAL: "Tier prices total", SKU_AMOUNT: "Extra SKU charges", FORMAT_AMOUNT: "Extra format charges",
  CREATION_SUBTOTAL: "Creation before discounts", VOLUME_PCT: "Volume discount percentage",
  VOLUME_DISCOUNT: "Volume discount amount", EXPRESS_AMOUNT: "Express surcharge", CREATION_TOTAL: "Net creation",
  ONBOARDING_PLAN: "Onboarding plan", OPTIONAL_TOTAL: "Selected optional items before tax", HOSTING_DISCOUNT_PCT: "Hosting discount percentage",
  ONBOARDING: "Onboarding", HOSTING_ANNUAL: "Annual hosting", HOSTING_DISCOUNT: "Hosting discount",
  HOSTING_TOTAL: "Net hosting", SUBTOTAL: "Subtotal before tax", TAX_AMOUNT: "Tax amount", TOTAL: "Total including tax",
  M1: "Milestone 1", M2: "Milestone 2", M3: "Milestone 3", SUBTOTAL_FX: "Foreign currency subtotal",
  SKU_RULE: "SKU pricing rule", RATE_SKU: "Extra SKU rate", INCL_SKUS: "Included SKUs", FMT_PCT: "Extra format percentage",
  EXPRESS_PCT: "Express percentage", RATE_EXISTING: "Existing file rate", RATE_CHANGE: "Change request rate",
  NO_BATCHES: "Batches", WORKING_DAYS: "Working days", BATCH_SIZE: "Batch size", DELIVERY_MODE: "Delivery mode",
};
function usesPricing(template) {
  return [template.body, template.subject].some((text) => text &&
    [...text.matchAll(/\{\{([A-Z0-9_]+)\}\}/g)].some(([, key]) => Object.hasOwn(PRICING_FIELDS, key)));
}

// A reference to a standard rate or a delivery date alone does not need an order editor.
function showPricingEditor(template) {
  if (template.show_pricing != null) return template.show_pricing;
  if (template.builtin) return ["QUO", "PSC", "OCF", "PRF", "INV", "RNW", "E02"].includes(template.code);
  return /{{(?:QUOTE_TABLE|SCHEDULE_TABLE|PAYMENT_TABLE|INVOICE_TABLE|RENEWAL_TABLE|OPTIONAL_TABLE|OPTIONAL_TOTAL|PLAN|ONBOARDING_PLAN|ONBOARDING|SUBTOTAL|TOTAL|CREATION_TOTAL|HOSTING_TOTAL|NO_PRODUCTS|NO_SKUS)}}/.test(template.body + " " + (template.subject || ""));
}

const unitQuantities = {
  manual: "Enter quantity", order: "Once per order", products: "Product count", skus: "Total SKUs",
  extraSkus: "Extra SKUs", formats: "Extra formats", years: "Hosting years", months: "Hosting months",
};
const ruleMetrics = {
  always: "Every order", products: "Products", skus: "Total SKUs", productSkus: "SKUs per product",
  extraSkus: "Extra SKUs", formats: "Extra formats", subtotal: "Creation subtotal (₹)",
};
const comparisons = { gt: "above", gte: "at least", eq: "equal to", lt: "below", lte: "at most" };
const skuModes = { excess: "Each SKU above the limit", all: "All SKUs on that product", once: "Once for that product" };
function ruleCondition(rule, conditions = []) {
  if (rule.conditionKey) return conditions.find(({ key }) => key === rule.conditionKey)?.name ?? "Pricing condition";
  return !rule.metric || rule.metric === "always" ? ruleMetrics.always
    : `${ruleMetrics[rule.metric]} ${comparisons[rule.comparison ?? "gt"]} ${num(rule.threshold ?? 0)}`;
}
function skuRuleText(rate, label) {
  if (rate.pricingFormulas?.sku) return "Extra SKU amount calculated by the workspace formula.";
  const unit = rate.skuMode === "once" ? "once for the product"
    : rate.skuMode === "all" ? "for every SKU on the product" : "for each additional SKU";
  return `Above ${rate.inclSku} ${label("products", "skus", "SKUs")} per product, ${adjustmentOperation(rate, "sku") === "subtract" ? "deduct" : "charge"} ${inr(rate.sku)} ${unit}.`;
}

const adjustmentBases = {
  tiers: "Tier prices",
  sku: "Extra SKU charges",
  formats: "Extra format charges",
  creation: "Creation subtotal",
  afterDiscount: "Creation after volume discount",
  product: "Per product",
  extraSku: "Per extra SKU",
  format: "Per extra format",
  order: "Per order",
  matched: "Per matching unit",
  excess: "Per unit above threshold",
};
const tierBases = { product: "Per product in this tier", skus: "Per SKU in this tier", formats: "Per extra format in this tier" };
const calculationBases = {
  skuMode: skuModes,
  formatBase: {
    tiers: "Product tier price", tiersAndSkus: "Product tier price + SKU adjustment",
    sku: "SKU adjustment only", Simple: "Simple tier rate", Standard: "Standard tier rate", Complex: "Complex tier rate",
  },
  volumeBase: {
    creation: "Tiers + SKU and format adjustments", tiersAndSkus: "Tiers + SKU adjustment",
    tiers: "Tier prices", sku: "SKU adjustments only", formats: "Format adjustments only",
  },
  expressBase: {
    afterDiscount: "Creation after volume adjustment", creation: "Creation before volume adjustment",
    tiers: "Tier prices", sku: "SKU adjustments only", formats: "Format adjustments only",
  },
  existingBase: { files: "Per existing file", products: "Per selected product", order: "Once per order" },
  onboardingBase: { order: "Once per order", products: "Per selected product" },
  hostingBase: {
    plan: "Use per-product rate when set, otherwise annual flat rate",
    flat: "Annual flat rate", products: "Per-product rate × product count",
    combined: "Annual flat rate + per-product charge",
  },
  termBase: { gross: "Hosting for the full term", annual: "One year of hosting" },
  optionalBase: { unit: "Quantity source from each item's unit", ...unitQuantities },
};
const isPercentage = (basis) => ["tiers", "sku", "formats", "creation", "afterDiscount"].includes(basis);

function creationAdjustments(rules, items, bases, startingAmount, evaluate, fields, conditions) {
  const metrics = { products: items.length, skus: items.reduce((n, item) => n + item.skus, 0),
    extraSkus: bases.extraSku, formats: bases.format, subtotal: bases.creation };
  let balance = startingAmount;
  const adjustments = [];
  for (const [index, rule] of rules.filter((entry) => entry.enabled !== false).entries()) {
    if (rule.conditionKey) {
      const condition = conditions.find(({ key }) => key === rule.conditionKey);
      if (!condition || !evaluate(condition.name, condition.formula, fields, 0)) continue;
    }
    const threshold = rule.threshold ?? 0;
    const matches = (value) => ({
      gt: value > threshold, gte: value >= threshold, eq: value === threshold,
      lt: value < threshold, lte: value <= threshold,
    })[rule.comparison ?? "gt"];
    const perProduct = rule.metric === "productSkus";
    const values = perProduct ? items.map((item) => item.skus) : [metrics[rule.metric]];
    const matched = !rule.metric || rule.metric === "always" ? [bases.order] : values.filter(matches);
    if (!matched.length) continue;
    const eligible = perProduct ? items.filter((item) => matches(item.skus)) : items;
    const matchedValue = matched.reduce((total, value) => total + value, 0);
    const excessValue = matched.reduce((total, value) => total + Math.max(0, value - threshold), 0);
    const readBasis = (basis) => {
      if (basis === "matched") return matchedValue;
      if (basis === "excess") return excessValue;
      if (!perProduct) return bases[basis];
      if (basis === "product") return eligible.length;
      const key = { tiers: "rate", sku: "skuAmt", formats: "fmtAmt", creation: "line", afterDiscount: "line",
        extraSku: "extra", format: "fmts" }[basis];
      if (!key) return bases[basis];
      let base = eligible.reduce((total, item) => total + item[key], 0);
      if (basis === "afterDiscount" && bases.volumeBase) {
        const eligibleBase = eligible.reduce((total, item) => total + item.volumeBase, 0);
        base -= Math.round(bases.disc * eligibleBase / bases.volumeBase);
      }
      return base;
    };
    const base = readBasis(rule.basis);
    const standard = Math.round(Math.max(0, base) * rule.value);
    const matchedFields = rule.signedFormula ? {
      ORDER_COUNT: bases.order, MATCHED_VALUE: matchedValue, EXCESS_VALUE: excessValue,
      ...Object.fromEntries(Object.entries(matchedBasisTokens).map(([basis, token]) => [token, readBasis(basis)])),
    } : {};
    const amount = evaluate(rule.name, rule.formula, {
      ...fields, ...matchedFields, BASIS: base, RATE: rule.value, BALANCE: balance, MATCH_COUNT: matched.length,
    }, rule.signedFormula ? 0 : standard);
    const applied = rule.signedFormula || rule.operation === "add" ? amount
      : rule.formula ? -amount : -Math.min(amount, Math.max(0, balance));
    balance += applied;
    const rate = isPercentage(rule.basis) ? pct(rule.value) : inr(rule.value);
    adjustments.push({ index, label: rule.name, condition: ruleCondition(rule, conditions), basis: rule.formula ? "Formula" : adjustmentBases[rule.basis], rate: rule.formula ? "" : rate, base: rule.formula ? undefined : base, amount: applied });
  }
  return adjustments;
}

function adjustmentOperation(rate, key) {
  return rate.adjustmentOperations?.[key] ?? (key === "volume" || key === "term" ? "subtract" : "add");
}
const adjustmentSign = pricingRuleSign;
const adjustmentPrefix = (rate, key) => adjustmentSign(rate, key) < 0 ? "−" : "+";

function skuCharge(skus, rate) {
  const extra = Math.max(0, skus - rate.inclSku);
  const skuUnits = !extra ? 0 : rate.skuMode === "once" ? 1 : rate.skuMode === "all" ? skus : extra;
  return { extra, skuUnits, skuAmt: skuUnits * rate.sku * adjustmentSign(rate, "sku") };
}

function termDiscount(c, years, standard) {
  const override = c.opt.termDiscounts?.[years];
  return Number.isFinite(override) && override >= 0 && override <= 1 ? override : standard;
}

function calc(c, R = DEFAULT_RATE, ST = DEFAULT_SETTINGS) {
  R = effectivePricingRates(R);
  const inputValues = pricingInputValues(R);
  if (R.enabled === false) {
    R = { ...R, tiers: { Simple: 0, Standard: 0, Complex: 0 }, sku: 0, fmtPct: 0, expressOn: false,
      existingOn: false, plans: [], years: [], optional: [], vol: [], adjustments: [], pricingFormulas: {}, pricingRuleConditions: {}, pricingFieldOverrides: {}, formulaColumns: [], customOrderTabs: [] };
  }
  const formulaErrors = [];
  const compiled = new Map();
  const evaluate = (label, formula, fields, fallback) => {
    if (!formula) return fallback;
    try {
      const key = formula + "|" + Object.keys(fields).join(",");
      if (!compiled.has(key)) compiled.set(key, compileFormula(formula, Object.keys(fields)));
      return compiled.get(key)(fields);
    } catch (error) {
      const message = `${label}. ${error.message}`;
      if (!formulaErrors.includes(message)) formulaErrors.push(message);
      return fallback;
    }
  };
  const removed = new Set(R.disabledPricingRules ?? []);
  const canApply = (key, fields, defaultCondition = true) => {
    if (removed.has(key)) return false;
    const formula = R.pricingRuleConditions?.[key];
    return formula ? Boolean(evaluate(`${key} condition`, formula, { ...inputValues, ...fields }, 0)) : defaultCondition;
  };
  const signedRules = new Set(R.signedPricingRules ?? []);
  const amount = (key, fields, fallback, inactive = 0) => {
    if (!canApply(key, fields)) return inactive;
    const sign = signedRules.has(key) ? pricingRuleSign(R, key) : 1;
    return evaluate(key, R.pricingFormulas?.[key], { ...inputValues, ...fields }, fallback * sign) * sign;
  };
  const items = (c.products || [])
    .filter((p) => String(p.name || "").trim())
    .map((p) => {
      const defaultTier = p.q1 === "Y" ? "Complex" : p.q2 === "Y" ? "Standard" : "Simple";
      const skus = Math.max(0, Number(p.skus) || 0);
      const fmts = Math.max(0, Number(p.formats) || 0);
      const productCounts = { SKU_COUNT: skus, FORMAT_COUNT: fmts };
      const questions = { TIER_Q1: Number(p.q1 === "Y"), TIER_Q2: Number(p.q2 === "Y") };
      const selectedTier = Object.keys(defaultTierConditions).find((candidate) =>
        canApply(candidate, { ...productCounts, ...questions, TIER_RATE: R.tiers[candidate] }, candidate === defaultTier));
      const tier = selectedTier ?? defaultTier;
      const tierUnits = { product: 1, skus, formats: fmts }[R.tierBases?.[tier] ?? "product"];
      const productFields = { ...productCounts, TIER_RATE: R.tiers[tier] };
      const rate = selectedTier ? evaluate(tier, R.pricingFormulas?.[tier], { ...inputValues, ...productFields },
        R.tiers[tier] * tierUnits) : 0;
      const { extra, skuUnits, skuAmt: standardSku } = skuCharge(skus, R);
      const skuSign = adjustmentSign(R, "sku");
      const skuAmt = amount("sku", { ...productFields, INCLUDED_SKUS: R.inclSku, SKU_RATE: R.sku }, standardSku * skuSign) * skuSign;
      const formatBase = {
        tiers: rate, tiersAndSkus: rate + skuAmt, sku: skuAmt,
        Simple: R.tiers.Simple, Standard: R.tiers.Standard, Complex: R.tiers.Complex,
      }[R.formatBase ?? "tiers"];
      const fmtAmt = amount("formats", { ...productFields, TIER_AMOUNT: rate, SKU_AMOUNT: skuAmt,
        SIMPLE_RATE: R.tiers.Simple, STANDARD_RATE: R.tiers.Standard, COMPLEX_RATE: R.tiers.Complex, FORMAT_RATE: R.fmtPct,
      }, Math.round(Math.max(0, formatBase) * R.fmtPct * fmts)) * adjustmentSign(R, "formats");
      const volumeBase = { creation: rate + skuAmt + fmtAmt, tiersAndSkus: rate + skuAmt,
        tiers: rate, sku: skuAmt, formats: fmtAmt }[R.volumeBase ?? "creation"];
      return {
        ...p,
        tier,
        tierUnits,
        rate,
        skus,
        extra,
        skuUnits,
        fmts,
        skuAmt,
        fmtAmt,
        volumeBase,
        line: rate + skuAmt + fmtAmt,
      };
    });
  const n = items.length,
    sum = (f) =>
      items.reduce((a, b) => a + (typeof f === "function" ? f(b) : b[f]), 0);
  const tierCount = (t) => items.filter((i) => i.tier === t).length;
  const tierUnits = (t) => sum((i) => i.tier === t ? i.tierUnits : 0);
  const tierAmt = (t) => sum((i) => (i.tier === t ? i.rate : 0));
  const tiers = sum("rate");
  const skuAmt = sum("skuAmt");
  const fmtAmt = sum("fmtAmt");
  const creationSub = tiers + skuAmt + fmtAmt;
  const volumeBase = sum("volumeBase");
  const band = R.groupsEnabled?.vol === false || removed.has("volume") ? undefined
    : R.vol.filter(([min, , extra]) => min <= n && extra?.enabled !== false)
      .sort(([a], [b]) => b - a)[0];
  const discPct = band?.[1] ?? 0;
  const creationFields = { PRODUCT_COUNT: n, SKU_COUNT: sum("skus"), EXTRA_SKUS: sum("extra"),
    FORMAT_COUNT: sum("fmts"), TIER_TOTAL: tiers, SKU_TOTAL: skuAmt, FORMAT_TOTAL: fmtAmt, CREATION_SUBTOTAL: creationSub };
  const disc = band ? -amount("volume", { ...creationFields, VOLUME_RATE: discPct },
    Math.round(Math.max(0, volumeBase) * discPct)) * adjustmentSign(R, "volume") : 0;
  const customVolume = calculateOrderTabs(R.customOrderTabs, {
    ...creationFields, ...inputValues, AFTER_VOLUME: creationSub - disc, VOLUME_ADJUSTMENT: -disc,
  }, evaluate, "volume");
  const volumeAdjustment = customVolume.totals.volume - disc;
  const afterDisc = creationSub + volumeAdjustment;
  const expressBase = { tiers, creation: creationSub, afterDiscount: afterDisc, sku: skuAmt, formats: fmtAmt }[R.expressBase ?? "afterDiscount"];
  const express = R.expressOn !== false && c.opt.express ? amount("express", {
    ...creationFields, AFTER_VOLUME: afterDisc, VOLUME_ADJUSTMENT: volumeAdjustment, EXPRESS_RATE: R.expressPct,
  }, Math.round(Math.max(0, expressBase) * R.expressPct)) * adjustmentSign(R, "express") : 0;
  const existingFiles = R.existingOn === false ? 0 : Math.max(0, Number(c.opt.existing) || 0);
  const existingQty = existingFiles ? { files: existingFiles, products: n, order: 1 }[R.existingBase ?? "files"] : 0;
  const existing = existingFiles ? amount("existing", { EXISTING_FILES: existingFiles, PRODUCT_COUNT: n, EXISTING_RATE: R.existing },
    existingQty * R.existing) * adjustmentSign(R, "existing") : 0;
  const startingAmount = afterDisc + express + existing;
  const orderFields = { ...inputValues, ...creationFields, AFTER_VOLUME: afterDisc, VOLUME_ADJUSTMENT: volumeAdjustment,
    EXPRESS_AMOUNT: express, EXISTING_FILES: existingFiles, EXISTING_AMOUNT: existing, CREATION_BASE: startingAmount };
  const originalOrderFields = { ...orderFields };
  for (const [key, field] of Object.entries(R.pricingFieldOverrides ?? {})) {
    if (!Object.hasOwn(originalOrderFields, key)) continue;
    if (field.hidden) delete orderFields[key];
    else if (field.formula) orderFields[key] = evaluate(field.name ?? key, field.formula, originalOrderFields, originalOrderFields[key]);
  }
  const formulaColumns = (R.formulaColumns ?? []).map((column) => {
    const value = evaluate(column.name, column.formula, orderFields, 0);
    orderFields[column.key] = value;
    return { ...column, value };
  });
  const adjustments = creationAdjustments(R.adjustments ?? [], items, {
    tiers, sku: skuAmt, formats: fmtAmt, creation: creationSub, afterDiscount: afterDisc, volumeBase, disc: -volumeAdjustment,
    product: n, extraSku: sum("extra"), format: sum("fmts"), order: n || existingFiles ? 1 : 0,
  }, startingAmount, evaluate, orderFields, R.pricingConditions ?? []);
  const creationAfterAdjustments = adjustments.reduce((total, rule) => total + rule.amount, startingAmount);
  const savedFieldAdjustments = formulaColumns.filter((column) => column.apply !== "reference").map((column) => ({
    label: column.name, condition: "Every order", basis: "Calculated pricing field", rate: "",
    amount: column.value * (column.apply === "subtract" ? -1 : 1),
  }));
  const standardCreation = savedFieldAdjustments.reduce((total, rule) => total + rule.amount, creationAfterAdjustments);
  const baseCreation = amount("creationTotal", { ...orderFields,
    CREATION_AFTER_ADJUSTMENTS: creationAfterAdjustments,
    SAVED_FIELD_ADJUSTMENTS: standardCreation - creationAfterAdjustments,
  }, standardCreation, standardCreation);
  if (!R.pricingFormulas?.creationTotal || removed.has("creationTotal")) adjustments.push(...savedFieldAdjustments);
  else if (baseCreation !== creationAfterAdjustments) {
    adjustments.push({ label: "Creation total adjustment", condition: "Every order", basis: "Formula", rate: "",
      amount: baseCreation - creationAfterAdjustments });
  }
  const plans = R.plans.filter((p) => p.enabled !== false).sort((a, b) => a.max - b.max);
  const suggestedPlan = plans.find((p) => n <= p.max) ?? plans.at(-1);
  const plan = c.opt.autoPlan ? suggestedPlan : plans.find((p) => p.name === c.opt.plan) ?? suggestedPlan;
  const hostingEnabled = R.groupsEnabled?.plans !== false && Boolean(plan);
  const terms = R.years.filter(([, , extra]) => extra?.enabled !== false);
  const termsEnabled = hostingEnabled && R.groupsEnabled?.years !== false && terms.length > 0;
  const onboardingPlan = plans.find((p) => p.name === c.opt.onboardingPlan) ?? plan;
  const onboardingQty = R.onboardingBase === "products" ? n : 1;
  const baseOnboarding = hostingEnabled ? amount("onboarding", { ONBOARDING_RATE: onboardingPlan.onb, PRODUCT_COUNT: n },
    onboardingPlan.onb * onboardingQty) * adjustmentSign(R, "onboarding") : 0;
  const standardAnnual = hostingEnabled ? {
    plan: plan.per ? plan.per * n : plan.host, flat: plan.host,
    products: plan.per * n, combined: plan.host + plan.per * n,
  }[R.hostingBase ?? "plan"] : 0;
  const requestedYears = Number(c.opt.years) || 1;
  const term = termsEnabled ? terms.find(([years]) => years === requestedYears) ?? terms[0] : undefined;
  const customHosting = R.customOrderTabs?.some((tab) => tab.enabled && tab.target === "hosting");
  const [years, defaultDiscount] = term ?? [customHosting ? requestedYears : 1, 0];
  const yDisc = termsEnabled ? termDiscount(c, years, defaultDiscount) : 0;
  const hostingAmount = (termYears) => hostingEnabled ? amount("hosting", {
    FLAT_RATE: plan.host, PER_PRODUCT_RATE: plan.per, PRODUCT_COUNT: n, TERM_YEARS: termYears,
  }, standardAnnual * termYears) : 0;
  const annual = hostingAmount(1);
  const hostingAdjustment = (termYears, discount, gross) => amount("term", {
    ANNUAL_HOSTING: annual, GROSS_HOSTING: gross, TERM_YEARS: termYears, TERM_RATE: discount,
  }, Math.round((R.termBase === "annual" ? annual : gross) * discount)) * adjustmentSign(R, "term");
  const gross = hostingAmount(years);
  const hostingGross = gross * adjustmentSign(R, "hosting");
  const hostingDisc = termsEnabled ? -hostingAdjustment(years, yDisc, gross) : 0;
  const baseHosting = hostingGross - hostingDisc;
  const customFields = { ...orderFields, CREATION_TOTAL: baseCreation, ONBOARDING_TOTAL: baseOnboarding,
    HOSTING_TOTAL: baseHosting, TERM_YEARS: termsEnabled ? years : requestedYears };
  const customOptions = calculateOrderTabs(R.customOrderTabs, customFields, evaluate, undefined, c.opt.customOptional);
  const customOrderLines = [...customVolume.lines, ...customOptions.lines];
  for (const line of customOrderLines.filter(({ target }) => target === "creation")) {
    adjustments.push({ label: line.label, condition: "Order options", basis: "Formula", rate: "", amount: line.amount });
  }
  const creation = baseCreation + customOptions.totals.creation;
  const onboarding = baseOnboarding + customOptions.totals.onboarding;
  const hosting = baseHosting + customOptions.totals.hosting;
  const hostingPayable = (hostingEnabled && !removed.has("hosting")) || customOrderLines.some(({ target }) => target === "hosting");
  const renewalAmount = (termYears, discount) => {
    const renewalGross = hostingAmount(termYears);
    const renewalBase = renewalGross * adjustmentSign(R, "hosting") + hostingAdjustment(termYears, discount, renewalGross);
    const customRenewal = calculateOrderTabs(R.customOrderTabs, { ...customFields,
      CREATION_TOTAL: creation, ONBOARDING_TOTAL: onboarding, HOSTING_TOTAL: renewalBase, TERM_YEARS: termYears,
    }, evaluate, "hosting");
    return renewalBase + customRenewal.totals.hosting;
  };
  const subtotal = creation + onboarding + hosting;
  const configuredTax = taxInfo(c, R, ST);
  const tax = removed.has("gst") ? { ...configuredTax, lines: [] } : configuredTax;
  const taxAmount = (taxable, rate) => amount("gst", { TAXABLE_AMOUNT: taxable, GST_RATE: rate }, Math.round(taxable * rate));
  const taxLines = tax.lines.map(([l, p]) => ({
    label: `${l} ${pct(p)}`,
    pct: p,
    amt: taxAmount(subtotal, p),
  }));
  const taxAmt = taxLines.reduce((a, b) => a + b.amt, 0);
  const quantityByUnit = new Map((R.optionalUnits ?? []).map((unit) => [unit.name, unit.quantity]));
  const counts = { order: 1, products: n, skus: sum("skus"), extraSkus: sum("extra"), formats: sum("fmts"),
    years: hostingEnabled ? years : 0, months: hostingEnabled ? years * 12 : 0 };
  const optional = (removed.has("optional") || R.groupsEnabled?.optional === false ? [] : R.optional.filter((row) => row.enabled !== false)).map((o) => {
    const selected = Number(c.opt.optional?.[o.k]) || 0;
    const quantity = R.optionalBase && R.optionalBase !== "unit" ? R.optionalBase : quantityByUnit.get(o.unit) ?? "manual";
    const qty = selected && quantity !== "manual" ? counts[quantity] : selected;
    const rate = o.rate * adjustmentSign(R, "optional");
    const total = selected ? amount("optional", {
      ITEM_QUANTITY: qty, ITEM_RATE: o.rate, MANUAL_QUANTITY: selected, ORDER_COUNT: counts.order,
      PRODUCT_COUNT: n, SKU_COUNT: counts.skus, EXTRA_SKUS: counts.extraSkus, FORMAT_COUNT: counts.formats,
      TERM_YEARS: counts.years, TERM_MONTHS: counts.months,
    }, qty * o.rate) * adjustmentSign(R, "optional") : 0;
    return { ...o, rate, quantity, qty, amt: total, selected: Boolean(selected) };
  });
  const m1 = onboarding + Math.round(creation / 2),
    m2 = creation - Math.round(creation / 2),
    m3 = hosting;
  const batches = n ? Math.ceil(n / R.batch) : 0;
  const days = n
    ? (R.expressOn !== false && c.opt.express)
      ? 5 + 3 * (batches - 1)
      : 10 + 5 * (batches - 1)
    : 0;
  return {
    items,
    formulaErrors,
    formulaColumns,
    taxAmount,
    renewalAmount,
    n,
    skus: sum("skus"),
    extraSkus: sum("extra"),
    skuUnits: sum("skuUnits"),
    fmtCount: sum("fmts"),
    tiers,
    skuAmt,
    fmtAmt,
    adjustments,
    volumeBase,
    expressBase,
    tierCount,
    tierUnits,
    tierAmt,
    creationSub,
    discPct,
    disc,
    afterDisc,
    express,
    existingQty,
    existing,
    creation,
    plan,
    hostingEnabled,
    hostingPayable,
    customOrderLines,
    baseOnboarding,
    baseHosting,
    termsEnabled,
    onboarding,
    onboardingQty,
    onboardingPlan,
    annual,
    years,
    yDisc,
    hostingGross,
    hostingDisc,
    hosting,
    subtotal,
    tax,
    taxLines,
    taxAmt,
    total: subtotal + taxAmt,
    optional,
    optTotal: optional.reduce((a, b) => a + b.amt, customOptions.totals.optional),
    m1,
    m2,
    m3,
    batches,
    days,
    suggested: suggestedPlan?.name ?? "",
    overPlan: hostingEnabled && n > plan.max,
  };
}
function taxInfo(c, R = DEFAULT_RATE, ST = DEFAULT_SETTINGS) {
  const g = R.gst;
  if (c.region === "INTL")
    return ST.lut
      ? {
          mode: "LUT",
          zero: true,
          lines: [],
          pos: "Outside India (export of services)",
        }
      : {
          mode: "IGST",
          zero: false,
          lines: [["IGST", g]],
          pos: "Outside India (export of services)",
        };
  const pos = `${STATES[c.stateCode] || "—"} (${c.stateCode || "—"})`;
  if (c.sez)
    return ST.lut
      ? { mode: "SEZ-LUT", zero: true, lines: [], pos }
      : { mode: "IGST", zero: false, lines: [["IGST", g]], pos };
  if (c.region === "TN")
    return {
      mode: "CGST+SGST",
      zero: false,
      lines: [
        ["CGST", g / 2],
        ["SGST", g / 2],
      ],
      pos,
    };
  return { mode: "IGST", zero: false, lines: [["IGST", g]], pos };
}
function fxOf(c) {
  return c.currency && c.currency !== "INR" && Number(c.fx) > 0
    ? Number(c.fx)
    : 0;
}
const CLIENT_FIELD_MAP = {
  CLIENT_LEGAL_NAME: "legalName",
  CLIENT_SHORT_NAME: "shortName",
  CLIENT_CIN: "cin",
  CLIENT_GSTIN: "gstin",
  CLIENT_PAN: "pan",
  CLIENT_TAX_ID: "taxId",
  CLIENT_ADDRESS: "addr1",
  CONTACT_NAME: "contactName",
  CONTACT_TITLE: "contactTitle",
  CONTACT_EMAIL: "contactEmail",
  CONTACT_PHONE: "contactPhone",
  APPROVER: "approver",
  ACCOUNTS_CONTACT: "accounts",
  CLIENT_SIGNATORY: "signName",
  CLIENT_SIGNATORY_TITLE: "signTitle",
  CLIENT_PLACE: "signPlace",
  PRODUCT_CATEGORIES: "categories",
  PO_REF: "poRef",
  CLIENT_COUNTRY: "country",
};
const SETTINGS_FIELD_MAP = {
  UDYAM_NO: "udyam",
  SAC_CODE: "sac",
  LUT_ARN: "lutArn",
  LUT_VALID_TO: "lutValidTo",
  SWIFT: "swift",
  YATZAR_PROJECT_LEAD: "projectLead",
};
const PARAM_DEFS = {
  MILESTONE: {
    label: "Invoice for",
    options: [
      ["M1", "Milestone 1 — onboarding + 50% creation"],
      ["M2", "Milestone 2 — balance 50% creation"],
      ["M3", "Milestone 3 — hosting"],
      ["ALL", "All three milestones"],
      ["CUSTOM", "Custom line"],
    ],
  },
};
const TOKEN_HELP = [
  [
    "Company",
    "YATZAR_NAME YATZAR_ADDRESS YATZAR_CIN YATZAR_GSTIN YATZAR_PAN YATZAR_EMAIL YATZAR_PHONE YATZAR_WEB SIGNATORY SIGNATORY_TITLE YATZAR_PARTY UDYAM_NO SAC_CODE LUT_ARN LUT_VALID_TO YATZAR_PROJECT_LEAD BANK_TABLE QR",
  ],
  [
    "Client",
    "CLIENT_LEGAL_NAME CLIENT_SHORT_NAME CLIENT_PARTY CLIENT_PARTY_MP CLIENT_ADDRESS CLIENT_TAX_LINE CLIENT_COUNTRY CLIENT_GSTIN CLIENT_PAN CLIENT_CIN CLIENT_TAX_ID CLIENT_REGION_LABEL CUSTOMER_NO CONTACT_NAME CONTACT_TITLE CONTACT_EMAIL CONTACT_PHONE APPROVER ACCOUNTS_CONTACT CLIENT_SIGNATORY CLIENT_SIGNATORY_TITLE CLIENT_PLACE PRODUCT_CATEGORIES PO_REF",
  ],
  [
    "Document",
    "DOC_REF_LINE DATE VALID_UNTIL SIG_BLOCK WITNESS_BLOCK NDA_REF NDA_DATE MOU_REF AGREEMENT_REF AGREEMENT_DATE QUOTE_REF QUOTE_DATE ORDER_REF INVOICE_REF INVOICE_DATE INVOICE_AMOUNT DUE_DATE",
  ],
  [
    "Pricing",
    "PRICING_PLANS RATE_CARD QUOTE_TABLE SCHEDULE_TABLE PAYMENT_TABLE OPTIONAL_TABLE RENEWAL_TABLE INVOICE_HEAD INVOICE_TABLE INVOICE_TITLE NO_PRODUCTS NO_SKUS PLAN TERM_YEARS SUBTOTAL SUBTOTAL_FX TOTAL CREATION_TOTAL ONBOARDING HOSTING_TOTAL M1 M2 M3 NO_BATCHES WORKING_DAYS DELIVERY_MODE BATCH_SIZE CURRENCY TAX_NOTE TAX_TERM CURRENCY_NOTE PLACE_OF_SUPPLY",
  ],
  [
    "Rates",
    "RATE_VERSION RATE_EXISTING RATE_CHANGE RATE_SKU INCL_SKUS FMT_PCT EXPRESS_PCT RENEW_CAP PAY_DAYS",
  ],
  [
    "Sections",
    "{{#INDIA}}…{{/INDIA}} {{#TN}}…{{/TN}} {{#OUTSIDE_TN}}…{{/OUTSIDE_TN}} {{#INTL}}…{{/INTL}} {{^INTL}}…{{/INTL}} {{#ZERO_RATED}}…{{/ZERO_RATED}} {{#FOREIGN_CCY}}…{{/FOREIGN_CCY}} {{#EXPRESS}}…{{/EXPRESS}}",
  ],
];
const cv = (x) => (x != null && String(x).trim() !== "" ? esc(x) : undefined);
const raw = (x, tok) =>
  x != null && String(x).trim() !== "" ? esc(x) : `{{${tok}}}`;
function latestDoc(c, code) {
  const d = (c.docs || []).filter(
    (x) => x.code === code && x.status !== "Void",
  );
  return d.length ? d[d.length - 1] : null;
}
function refText(d) {
  return d
    ? d.ref + (d.versioned !== false && d.rev > 1 ? ` Rev ${d.rev}` : "")
    : undefined;
}

function addressHTML(c) {
  const l = [
    c.addr1,
    c.addr2,
    [c.city, c.pin].filter(Boolean).join(" – "),
    c.region === "INTL" ? c.country : STATES[c.stateCode] || "",
  ].filter((x) => String(x || "").trim());
  return c.addr1 ? l.map(esc).join("<br>") : undefined;
}
function addressLine(c) {
  const l = [
    c.addr1,
    c.addr2,
    [c.city, c.pin].filter(Boolean).join(" – "),
    c.region === "INTL" ? c.country : STATES[c.stateCode] || "",
  ].filter((x) => String(x || "").trim());
  return c.addr1 ? esc(l.join(", ")) : "{{CLIENT_ADDRESS}}";
}

const defaultLabel = (_group, _key, fallback) => fallback;

function buildCtx(c, tpl, meta, R = DEFAULT_RATE, ST = DEFAULT_SETTINGS, label = defaultLabel) {
  const k = calc(c, R, ST),
    t = k.tax,
    fx = fxOf(c),
    date = meta.date || todayISO();
  const INDIA = c.region !== "INTL";
  const flags = {
    TN: c.region === "TN",
    OUTSIDE_TN: c.region === "IN",
    INDIA,
    INTL: !INDIA,
    SEZ: !!c.sez && INDIA,
    ZERO_RATED: t.zero,
    TAXED: !t.zero,
    EXPRESS: !!(R.enabled !== false && R.expressOn !== false && c.opt.express),
    MULTI_YEAR: k.years > 1,
    FOREIGN_CCY: !!fx,
    LUT: !!ST.lut,
  };
  const ent =
    c.entityType ||
    (INDIA
      ? "a company incorporated under the Companies Act, 2013"
      : `a company incorporated under the laws of ${c.country || "{{CLIENT_COUNTRY}}"}`);
  const regno = INDIA
    ? c.cin
      ? `, CIN ${esc(c.cin)}`
      : ""
    : c.taxId
      ? `, registration no. ${esc(c.taxId)}`
      : "";
  const short = raw(c.shortName, "CLIENT_SHORT_NAME");
  const party = (label) =>
    `<b>${raw(c.legalName, "CLIENT_LEGAL_NAME")}</b>, ${esc(ent)}${regno}, having its registered office at ${addressLine(c)}, represented by its ${raw(c.signTitle, "CLIENT_SIGNATORY_TITLE")}, ${raw(c.signName, "CLIENT_SIGNATORY")} ("<b>${short}</b>" or the "<b>${label}</b>", which expression includes its successors and permitted assigns)`;
  const L = (code) => latestDoc(c, code);
  const quote = L("QUO"),
    nda = L("NDA"),
    mou = L("MOU"),
    agr = L("AGR"),
    ocf = L("OCF"),
    inv = L("INV");
  const ref = meta.pending
    ? "INVENTORY_DOCUMENT_REFERENCE"
    : meta.draft
      ? "DRAFT — reference assigned on issue"
      : `Ref ${meta.ref}${tpl.versioned === false ? "" : ` · Rev ${meta.rev}`}`;
  const goLiveStep = c.goLiveStep === undefined ? "golive" : c.goLiveStep;
  const goLiveItem = goLiveStep ? c.steps[goLiveStep] : undefined;
  const goLive = goLiveItem?.done && goLiveItem.date;
  const v = {
    DATE: fmtDate(date),
    VALID_UNTIL: fmtDate(addDays(date, R.validity)),
    YATZAR_NAME: esc(ST.name),
    YATZAR_ADDRESS: esc(ST.addr),
    YATZAR_CIN: esc(ST.cin),
    YATZAR_GSTIN: esc(ST.gstin),
    YATZAR_PAN: esc(ST.pan),
    YATZAR_EMAIL: esc(ST.email),
    YATZAR_PHONE: esc(ST.phone),
    YATZAR_WEB: esc(ST.web),
    SIGNATORY: esc(ST.signatory),
    SIGNATORY_TITLE: esc(ST.signTitle),
    UDYAM_NO: cv(ST.udyam),
    SAC_CODE: cv(ST.sac),
    LUT_ARN: cv(ST.lutArn),
    LUT_VALID_TO: ST.lutValidTo ? fmtDate(ST.lutValidTo) : undefined,
    SWIFT: cv(ST.swift),
    YATZAR_PROJECT_LEAD: cv(ST.projectLead),
    CLIENT_LEGAL_NAME: cv(c.legalName),
    CLIENT_SHORT_NAME: cv(c.shortName) || cv(c.legalName),
    CLIENT_CIN: cv(c.cin),
    CLIENT_GSTIN: cv(c.gstin),
    CLIENT_PAN: cv(c.pan),
    CLIENT_TAX_ID: cv(c.taxId),
    CLIENT_ADDRESS: addressHTML(c),
    CLIENT_COUNTRY: INDIA ? "India" : cv(c.country),
    CLIENT_REGION_LABEL: esc(regionLabel(c)),
    CUSTOMER_NO: esc(c.custNo),
    CONTACT_NAME: cv(c.contactName),
    CONTACT_TITLE: cv(c.contactTitle),
    CONTACT_EMAIL: cv(c.contactEmail),
    CONTACT_PHONE: cv(c.contactPhone),
    APPROVER: cv(c.approver),
    ACCOUNTS_CONTACT: cv(c.accounts) || cv(c.contactName),
    CLIENT_SIGNATORY: cv(c.signName),
    CLIENT_SIGNATORY_TITLE: cv(c.signTitle),
    CLIENT_PLACE: cv(c.signPlace),
    PRODUCT_CATEGORIES: cv(c.categories),
    PO_REF: cv(c.poRef),
    NDA_REF: refText(nda),
    NDA_DATE: nda ? fmtDate(nda.date) : undefined,
    MOU_REF: refText(mou),
    MOU_DATE: mou ? fmtDate(mou.date) : undefined,
    AGREEMENT_REF: refText(agr),
    AGREEMENT_DATE: agr ? fmtDate(agr.date) : undefined,
    QUOTE_REF: refText(quote),
    QUOTE_DATE: quote ? fmtDate(quote.date) : undefined,
    ORDER_REF: refText(ocf),
    INVOICE_REF: inv ? inv.ref : undefined,
    INVOICE_DATE: inv ? fmtDate(inv.date) : undefined,
    INVOICE_AMOUNT: inv?.meta?.totalText,
    DUE_DATE: inv ? fmtDate(addDays(inv.date, R.payDays)) : undefined,
    NO_PRODUCTS: k.n,
    NO_SKUS: k.skus,
    EXTRA_SKUS: k.extraSkus,
    EXTRA_FORMATS: k.fmtCount,
    SIMPLE_RATE: inr(R.tiers.Simple),
    STANDARD_RATE: inr(R.tiers.Standard),
    COMPLEX_RATE: inr(R.tiers.Complex),
    TIER_TOTAL: inr(k.tiers),
    SKU_AMOUNT: inr(k.skuAmt),
    FORMAT_AMOUNT: inr(k.fmtAmt),
    CREATION_SUBTOTAL: inr(k.creationSub),
    VOLUME_PCT: pct(k.discPct),
    VOLUME_DISCOUNT: inr(k.disc),
    EXPRESS_AMOUNT: inr(k.express),
    HOSTING_ANNUAL: inr(k.annual * adjustmentSign(R, "hosting")),
    HOSTING_DISCOUNT: inr(k.hostingDisc),
    TAX_AMOUNT: inr(k.taxAmt),
    PLAN: esc(k.hostingEnabled ? k.plan.name : ""),
    TERM_YEARS: k.hostingEnabled ? k.years : "",
    SUBTOTAL: inr(k.subtotal),
    TOTAL: inr(k.total),
    SUBTOTAL_FX: fx ? ccy(k.subtotal / fx, c.currency) : "",
    CREATION_TOTAL: inr(k.creation),
    ONBOARDING_PLAN: esc(k.hostingEnabled ? k.onboardingPlan.name : ""),
    OPTIONAL_TOTAL: inr(k.optTotal),
    HOSTING_DISCOUNT_PCT: pct(k.yDisc),
    ONBOARDING: inr(k.onboarding),
    HOSTING_TOTAL: inr(k.hosting),
    M1: inr(k.m1),
    M2: inr(k.m2),
    M3: inr(k.m3),
    NO_BATCHES: k.batches,
    WORKING_DAYS: k.days,
    DELIVERY_MODE: (R.expressOn !== false && c.opt.express) ? "express" : "standard",
    BATCH_GAP: (R.expressOn !== false && c.opt.express) ? 3 : 5,
    BATCH_SIZE: R.batch,
    CURRENCY: esc(c.currency || "INR"),
    PLACE_OF_SUPPLY: esc(t.pos),
    EXTRA_FORMATS_NOTE: k.fmtCount
      ? `+ ${k.fmtCount} extra format file set(s) as per schedule`
      : "",
    RATE_VERSION: esc(R.version),
    RATE_EXISTING: R.existingOn !== false ? num(R.existing) : "",
    RATE_CHANGE: num(R.change),
    RATE_SKU: num(R.sku),
    SKU_RULE: esc(skuRuleText(R, label)),
    INCL_SKUS: R.inclSku,
    FMT_PCT: pct(R.fmtPct),
    EXPRESS_PCT: R.expressOn !== false ? pct(R.expressPct) : "",
    RENEW_CAP: pct(R.renewCap),
    PAY_DAYS: R.payDays,
    HOSTING_START: goLive ? fmtDate(goLive) : undefined,
    HOSTING_END: goLive
      ? fmtDate(addDays(addDays(goLive, 0), 365 * k.years - 1))
      : undefined,
    DELIVERED_BATCHES: c.batches?.approved || undefined,
    TAX_TERM: t.zero
      ? INDIA
        ? "This is a zero-rated supply to an SEZ unit under LUT; no GST is charged."
        : "This is a zero-rated export of services under LUT; no GST is charged."
      : t.mode === "CGST+SGST"
        ? `GST is charged at ${pct(R.gst)} (CGST ${pct(R.gst / 2)} + SGST ${pct(R.gst / 2)}).`
        : `IGST is charged at ${pct(R.gst)}.`,
    INVOICE_TITLE: "Tax Invoice",
  };
  const blocks = {
    DOC_REF_LINE: `<p class="ref">${ref} &nbsp;·&nbsp; ${fmtDate(date)} &nbsp;·&nbsp; Template ${esc(tpl.reference_code ?? tpl.code)} v${esc(tpl.version || "1.0")}</p>`,
    YATZAR_PARTY: `<b>${esc(ST.name)}</b>, a company incorporated under the Companies Act, 2013, CIN ${esc(ST.cin)}, having its registered office at ${esc(ST.addr)}, India, represented by its ${esc(ST.signTitle)}, ${esc(ST.signatory)} ("<b>Yatzar</b>", which expression includes its successors and permitted assigns)`,
    CLIENT_PARTY: party("Client"),
    CLIENT_PARTY_MP: party("Manufacturer Partner"),
    CLIENT_TAX_LINE: INDIA
      ? `GSTIN ${raw(c.gstin, "CLIENT_GSTIN")}${c.pan ? ` · PAN ${esc(c.pan)}` : ""}${c.sez ? " · SEZ unit" : ""}`
      : `${c.taxId ? `Tax / registration no. ${esc(c.taxId)} · ` : ""}${raw(c.country, "CLIENT_COUNTRY")}`,
    TAX_NOTE: t.zero
      ? `<p class="muted"><b>${INDIA ? "Supply to SEZ unit" : "Supply meant for export"} under Letter of Undertaking without payment of integrated tax.</b> LUT ARN {{LUT_ARN}}.</p>`
      : "",
    CURRENCY_NOTE: R.enabled !== false && fx
      ? `<p class="muted">Indicative equivalent: ${ccy(k.subtotal / fx, c.currency)} excluding taxes, at ₹${fx} per ${esc(c.currency)}. Invoices are raised in ${esc(c.currency)} at the rate stated on each invoice.</p>`
      : "",
    BANK_TABLE: bankTable(c, ST, label),
    QR: ST.qr
      ? `<p><img class="qr" src="${esc(ST.qr)}" width="104" height="97" alt="UPI QR code"></p>`
      : "",
    SIG_BLOCK: `<table class="sig"><colgroup><col width="50"><col width="50"></colgroup><tbody><tr><td><b>For {{YATZAR_NAME}}</b><br><br>Signature: ____________________<br>Name: {{SIGNATORY}}<br>Title: {{SIGNATORY_TITLE}}<br>Date: ____________<br>Place: Coimbatore</td><td><b>For {{CLIENT_LEGAL_NAME}}</b><br><br>Signature: ____________________<br>Name: {{CLIENT_SIGNATORY}}<br>Title: {{CLIENT_SIGNATORY_TITLE}}<br>Date: ____________<br>Place: {{CLIENT_PLACE}}</td></tr></tbody></table>`,
    WITNESS_BLOCK: INDIA
      ? `<p><b>Witnesses</b></p><table class="sig"><colgroup><col width="50"><col width="50"></colgroup><tbody><tr><td>1. Signature: ______________<br>Name and address: ______________</td><td>2. Signature: ______________<br>Name and address: ______________</td></tr></tbody></table>`
      : "",
    QUOTE_TABLE: quoteTable(c, k, R, label),
    PRICING_PLANS: pricingPlans(c, k, R, label),
    RATE_CARD: creationRates(R, label),
    SCHEDULE_TABLE: scheduleTable(k, label),
    PAYMENT_TABLE: paymentTable(k, label, R),
    OPTIONAL_TABLE: k.optional.length || k.customOrderLines.some(({ target }) => target === "optional") ? optionalTable(k, label) : "",
    RENEWAL_TABLE: renewalTable(c, k, R, label),
  };
  if (
    tpl.params?.includes("MILESTONE") ||
    /INVOICE_TABLE|INVOICE_HEAD/.test(tpl.body)
  ) {
    const inv2 = invoiceData(
      c,
      k,
      R,
      ST,
      c.params || {},
      v.QUOTE_REF || "{{QUOTE_REF}}",
      date,
      label,
    );
    blocks.INVOICE_HEAD = invoiceHead(c, k, R, ST, date, v.QUOTE_REF);
    blocks.INVOICE_TABLE = invoiceTable(inv2, label);
    meta.invoice = inv2;
  }
  const values = { ...v, ...blocks };
  if (R.enabled === false) {
    for (const key of Object.keys(PRICING_FIELDS)) {
      if (!["NO_PRODUCTS", "NO_SKUS", "EXTRA_FORMATS"].includes(key)) values[key] = undefined;
    }
  }
  return { values, blocks, flags, calc: k };
}

// Discover the placeholders in the generated HTML before record data can
// fill them. A blank domestic and international record covers both branches.
function documentFieldKeys(template) {
  const source = template.kind === "email" ? `${template.subject ?? ""}\n${template.body}` : template.body;
  const blockSources = ["TN", "INTL"].map((region) => buildCtx({
    region,
    sez: region === "TN",
    products: [],
    opt: { plan: DEFAULT_RATE.plans[0].name, years: 1, optional: {} },
    steps: {},
    params: {},
  }, { ...template, body: source }, { draft: true }, DEFAULT_RATE, { lut: true }).blocks);
  const tokens = (html) => html.matchAll(/\{\{([A-Z0-9_]+)\}\}|\{(company\.(?:details\.)?[a-zA-Z0-9_]+|(?:contacts|leads|customers)\.[a-z_]+)\}/g);
  const fields = new Set();
  const visited = new Set();
  const add = (key) => {
    if (visited.has(key) || Object.hasOwn(PARAM_DEFS, key)) return;
    visited.add(key);
    if (Object.hasOwn(blockSources[0], key)) {
      for (const blocks of blockSources) {
        for (const match of tokens(blocks[key])) add(match[1] ?? match[2]);
      }
    } else if (!Object.hasOwn(PRICING_FIELDS, key)) {
      fields.add(key);
    }
  };
  for (const match of tokens(source)) add(match[1] ?? match[2]);
  return [...fields];
}

function renderSections(html, flags) {
  for (let i = 0; i < 4; i++) {
    const before = html;
    html = html.replace(
      /\{\{([#^])([A-Z0-9_]+)\}\}([\s\S]*?)\{\{\/\2\}\}/g,
      (m, typ, key, inner) => (!!flags[key] === (typ === "#") ? inner : ""),
    );
    if (html === before) break;
  }
  return html;
}
function fillTokens(html, values, params, missing) {
  for (let pass = 0; pass < 5; pass++) {
    let changed = false;
    html = html.replace(/\{\{([A-Z0-9_]+)\}\}/g, (m, key) => {
      changed = true;
      const p = Object.hasOwn(PRICING_FIELDS, key) ? undefined : params[key];
      let val = p !== undefined && String(p).trim() !== "" ? esc(p) : values[key];
      if (val === undefined || val === null) {
        missing.add(key);
        return `\u0001${key}\u0002`;
      }
      return String(val);
    });
    if (!changed) break;
  }
  return html.replace(
    /\u0001([A-Z0-9_]+)\u0002/g,
    (m, k) => `<span class="ph">{{${k}}}</span>`,
  );
}
function renderDoc(
  c,
  tpl,
  meta,
  R = DEFAULT_RATE,
  ST = DEFAULT_SETTINGS,
  opts = {},
) {
  R = effectivePricingRates(R);
  const ctx = buildCtx(c, tpl, meta, R, ST, opts.label);
  const missing = new Set(ctx.calc.formulaErrors);
  let html = renderSections(tpl.body, ctx.flags);
  html = fillTokens(html, ctx.values, c.params || {}, missing);
  if (R.enabled === false && [...missing].some((key) => Object.hasOwn(PRICING_FIELDS, key))) {
    for (const key of Object.keys(PRICING_FIELDS)) missing.delete(key);
    missing.add("Enable the rate card in Products → Order options");
  }
  html = html.replace(/\{company\.details\.([a-zA-Z0-9_]+)\}|\{(contacts|leads|customers)\.([a-z_]+)\}/g, (token, companyKey, module, field) => {
    const companyField = companyKey?.replace(/_([a-z])/g, (_match, letter) => letter.toUpperCase());
    const clientKeys = { name: "contactName", email: "contactEmail", phone: "contactPhone", company: "legalName", address: "addr1", first_name: "firstName", last_name: "lastName", lead_source: "source", lead_status: "leadStatus", customer_id: "custNo", owner: "owner" };
    const key = companyKey ? `company.details.${companyKey}` : `${module}.${field}`;
    const value = c.params?.[key] || (companyKey ? ST[companyField] : c[clientKeys[field] || field]);
    if (value != null && String(value).trim()) return esc(value);
    missing.add(key);
    return `<span class="ph">${token}</span>`;
  });
  if (opts.strip) html = html.replace(/<div class="note">[\s\S]*?<\/div>/g, "");
  html = html.replace(/<col width="(\d+(?:\.\d+)?)">/g, '<col width="$1%">');
  return { html, missing: [...missing], calc: ctx.calc, invoice: meta.invoice, values: ctx.values };
}
function letterhead(ST = DEFAULT_SETTINGS) {
  const contact = [ST.addr, ST.phone, ST.email].map((value) => String(value ?? "").trim()).filter(Boolean).join(" · ");
  return `<div class="lh"><div class="lh-name">${esc(ST.name)}</div>${contact ? `<div class="lh-addr">${esc(contact)}</div>` : ""}</div>`;
}
function footerLine(ST, label) {
  const cin = String(ST.cin ?? "").trim();
  const gstin = String(ST.gstin ?? "").trim();
  return [ST.name, cin && `${label("company", "cin", "CIN")} ${cin}`, gstin && `${label("company", "gstin", "GSTIN")} ${gstin}`, ST.web]
    .map((value) => String(value ?? "").trim()).filter(Boolean).join(" · ");
}
function pageHTML(body, ST = DEFAULT_SETTINGS, label = defaultLabel) {
  body = body.replace(/<col width="(\d+(?:\.\d+)?)">/g, '<col width="$1%">');
  const footer = footerLine(ST, label);
  return `<div class="doc">${letterhead(ST)}${body}${footer ? `<div class="ft">${esc(footer)}</div>` : ""}</div>`;
}

// ---------- computed tables
function bankTable(c, ST, label) {
  const company = (key, fallback) => label("company", key, fallback);
  const bank = company("bank", "Bank");
  const branch = company("branch", "Branch");
  const INTL = c.region === "INTL";
  const rows = [
    [company("bankHolder", "Account holder"), ST.bankHolder],
    [bank === "Bank" && branch === "Branch" ? "Bank and branch" : `${bank} / ${branch}`, `${ST.bank}, ${ST.branch}`],
    [company("account", "Account number"), ST.account],
    [company("ifsc", "IFSC"), ST.ifsc],
  ];
  if (!INTL) rows.push([company("micr", "MICR"), ST.micr]);
  else {
    rows.push([company("swift", "SWIFT / BIC"), ST.swift || "{{SWIFT}}"]);
    if (ST.bankAddress) rows.push([company("bankAddress", "Bank address"), ST.bankAddress]);
    if (ST.intermediary) rows.push([company("intermediary", "Intermediary bank"), ST.intermediary]);
  }
  rows.push([company("gstin", "GSTIN"), ST.gstin], [company("pan", "PAN"), ST.pan]);
  return `<table class="kv"><colgroup><col width="32"><col width="68"></colgroup><tbody>${rows.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${String(b).startsWith("{{") ? b : esc(b)}</td></tr>`).join("")}</tbody></table>`;
}
function pricingPlans(c, k, R, label) {
  if (!k.hostingEnabled) return "";
  const plans = R.plans.filter((plan) => plan.enabled !== false).sort((a, b) => a.max - b.max);
  const headers = [["name", "Plan"], ["max", "Product count"], ["onb", "Onboarding"], ["host", "Annual hosting"]];
  const rows = plans.map((p, index) => {
    const lower = (plans[index - 1]?.max ?? 0) + 1;
    const range = lower > p.max ? "Up to " + num(p.max) : num(lower) + "–" + num(p.max);
    const flat = inr(p.host * adjustmentSign(R, "hosting"));
    const perProduct = inr(p.per * adjustmentSign(R, "hosting")) + " per product";
    const hostingRate = { plan: p.per ? perProduct : flat, flat, products: perProduct,
      combined: flat + " + " + perProduct }[R.hostingBase ?? "plan"];
    const onboardingRate = inr(p.onb * adjustmentSign(R, "onboarding")) + (R.onboardingBase === "products" ? " per product" : "");
    return `<tr><td>${esc(p.name)}</td><td class="r">${range}</td>
      <td class="r">${onboardingRate}</td><td class="r">${hostingRate}</td></tr>`;
  });
  const terms = k.termsEnabled ? R.years.filter(([, , extra]) => extra?.enabled !== false)
    .map(([years, standard]) => {
      const discount = termDiscount(c, years, standard);
      return `${years} year${years === 1 ? "" : "s"}${discount ? " (" + adjustmentPrefix(R, "term") + pct(discount) + (R.termBase === "annual" ? " of annual hosting" : "") + ")" : ""}`;
    }) : [];
  return `<table class="grid"><thead><tr>${headers.map(([key, title]) => `<th>${esc(label("plans", key, title))}</th>`).join("")}</tr></thead>
    <tbody>${rows.join("")}</tbody></table>${terms.length ? `<p>${esc(label("years", "", "Hosting terms"))} — ${terms.join(" · ")}</p>` : ""}`;
}

function creationRates(R, label) {
  const rows = ["Simple", "Standard", "Complex"].map((tier) =>
    [label("rate", "tier_" + tier.toLowerCase(), tier), tierBases[R.tierBases?.[tier] ?? "product"], inr(R.tiers[tier])]);
  rows.push([label("rate", "sku", "Extra SKU"), skuRuleText(R, label), inr(R.sku * adjustmentSign(R, "sku"))],
    [label("rate", "fmtPct", "Extra file format"), calculationBases.formatBase[R.formatBase ?? "tiers"] + " per extra format", adjustmentPrefix(R, "formats") + pct(R.fmtPct)]);
  if (R.groupsEnabled?.vol !== false) {
    const bands = R.vol.filter(([, , extra]) => extra?.enabled !== false).sort(([a], [b]) => a - b);
    bands.forEach(([min, discount], index) => {
      const next = bands[index + 1]?.[0];
      const basis = calculationBases.volumeBase[R.volumeBase ?? "creation"];
      rows.push([label("vol", "", "Volume discount"), `${Math.max(1, min)}${next ? "–" + (next - 1) : "+"} products · ${basis}`, adjustmentPrefix(R, "volume") + pct(discount)]);
    });
  }
  if (R.expressOn !== false) rows.push([label("rate", "expressPct", "Express delivery"),
    calculationBases.expressBase[R.expressBase ?? "afterDiscount"], adjustmentPrefix(R, "express") + pct(R.expressPct)]);
  if (R.existingOn !== false) rows.push([label("rate", "existing", "Existing files"), calculationBases.existingBase[R.existingBase ?? "files"], inr(R.existing * adjustmentSign(R, "existing"))]);
  for (const rule of R.adjustments ?? []) {
    if (rule.enabled !== false) rows.push([rule.name, ruleCondition(rule, R.pricingConditions) + " · " + (rule.formula ? "Formula" : adjustmentBases[rule.basis]),
      (rule.operation === "subtract" ? "−" : "+") + (isPercentage(rule.basis) ? pct(rule.value) : inr(rule.value))]);
  }
  return `<table class="grid"><thead><tr><th>Item</th><th>Applies to</th><th class="r">Rate</th></tr></thead>
    <tbody>${rows.map(([name, basis, rate]) => `<tr><td>${esc(name)}</td><td>${esc(basis)}</td><td class="r">${rate}</td></tr>`).join("")}</tbody></table>`;
}

function quoteTable(c, k, R, label) {
  const onboarding = esc(label("plans", "onb", "Onboarding"));
  const hosting = esc(label("plans", "host", label("plans", "", "Hosting")));
  const rows = [];
  let i = 0;
  const it = (d, q, r, a, cls = "") =>
    rows.push(
      `<tr class="${cls}"><td>${cls ? "" : "A" + ++i}</td><td>${d}</td><td class="r">${q ?? ""}</td><td class="r">${r ?? ""}</td><td class="r">${a == null ? "" : num(a)}</td></tr>`,
    );
  const sec = (t) =>
    rows.push(`<tr class="sec"><td colspan="5">${t}</td></tr>`);
  sec(
    `A. Content creation (one-time) — 3D digital model and product data · ${esc(skuRuleText(R, label))}`,
  );
  const desc = {
    Simple: "Simple products — single-piece, fixed",
    Standard: "Standard products — several parts, opening/moving or connected",
    Complex: "Complex products — powered equipment or configurable systems",
  };
  const usesFormula = (key) => Boolean(R.pricingFormulas?.[key]);
  ["Simple", "Standard", "Complex"].forEach((tier) => {
    if (R.disabledPricingRules?.includes(tier) || (!k.tierCount(tier) && k.n)) return;
    if (usesFormula(tier)) it(desc[tier], k.tierCount(tier), "Formula", k.tierAmt(tier));
    else it(desc[tier] + (R.tierBases?.[tier] && R.tierBases[tier] !== "product" ? " · " + tierBases[R.tierBases[tier]] : ""),
      k.tierUnits(tier), num(R.tiers[tier]), k.tierAmt(tier));
  });
  if (k.extraSkus || k.skuAmt)
    it(
      `${esc(label("rate", "sku", "Extra " + label("products", "skus", "SKUs")))} — ${usesFormula("sku") ? "Formula" : skuModes[R.skuMode ?? "excess"]}`,
      usesFormula("sku") ? "" : k.skuUnits,
      usesFormula("sku") ? "" : num(R.sku * adjustmentSign(R, "sku")),
      k.skuAmt,
    );
  if (k.fmtCount || k.fmtAmt)
    it(
      esc(label("products", "formats", "Extra file formats")) + (usesFormula("formats") ? "" : " — " + calculationBases.formatBase[R.formatBase ?? "tiers"] + " per extra format"),
      k.fmtCount,
      usesFormula("formats") ? "Formula" : adjustmentPrefix(R, "formats") + pct(R.fmtPct),
      k.fmtAmt,
    );
  it("Creation subtotal", "", "", k.creationSub, "tot");
  if (k.disc && usesFormula("volume")) it(esc(label("vol", "discount", "Volume adjustment")), "", "Formula", -k.disc);
  else if (k.disc)
    it(`${esc(label("vol", "discount", label("vol", "", "Volume discount")))} (${k.n} products${k.volumeBase === k.creationSub ? "" : ", on " + inr(k.volumeBase)})`, "", adjustmentPrefix(R, "volume") + pct(k.discPct), -k.disc);
  for (const line of k.customOrderLines) {
    if (line.target === "volume") it(esc(line.label), "", "Formula", line.amount);
  }
  if (k.express && usesFormula("express")) it(esc(label("rate", "expressPct", "Express delivery")), "", "Formula", k.express);
  else if (k.express) it(esc(label("rate", "expressPct", "Express delivery")) + " on " + inr(k.expressBase), "", adjustmentPrefix(R, "express") + pct(R.expressPct), k.express);
  if (k.existing)
    it(
      esc(label("rate", "existing", "Existing client files — check, fix and publish")),
      usesFormula("existing") ? "" : k.existingQty,
      usesFormula("existing") ? "Formula" : num(R.existing * adjustmentSign(R, "existing")),
      k.existing,
    );
  for (const rule of k.adjustments) {
    it(esc(rule.label) + " — " + rule.condition + " · " + rule.basis, rule.base == null ? "" : num(rule.base), rule.rate, rule.amount);
  }
  it("Total content creation", "", "", k.creation, "tot");
  if (k.hostingEnabled) {
    sec(
      `B. ${onboarding} (one-time) — brand page, product data template, product list with tiers, dashboard training`,
    );
    rows.push(
      `<tr><td>B1</td><td>${onboarding} — ${esc(k.onboardingPlan.name)} plan</td><td class="r">${k.onboardingQty}</td><td class="r">${num(k.onboardingPlan.onb * adjustmentSign(R, "onboarding"))}</td><td class="r">${num(k.baseOnboarding)}</td></tr>`,
    );
    sec(
      `C. ${hosting} — brand page, product pages, free designer downloads, dashboard, yearly file updates`,
    );
    rows.push(
      `<tr><td>C1</td><td>${hosting} — ${esc(k.plan.name)} plan${R.hostingBase && R.hostingBase !== "plan" ? ` (${calculationBases.hostingBase[R.hostingBase]})` : k.plan.per ? ` (${k.n} products × ₹${num(k.plan.per)})` : ""}, per year</td><td class="r">${k.years} yr</td><td class="r">${num(k.annual * adjustmentSign(R, "hosting"))}</td><td class="r">${num(k.hostingGross)}</td></tr>`,
    );
    if (k.hostingDisc)
      rows.push(
        `<tr><td></td><td>${esc(label("years", "discount", adjustmentOperation(R, "term") === "add" ? "Hosting term surcharge" : "Hosting discount"))} (${k.years} years, price fixed)</td><td></td><td class="r">${adjustmentPrefix(R, "term")}${pct(k.yDisc)}</td><td class="r">${num(-k.hostingDisc)}</td></tr>`,
      );
    rows.push(
      `<tr class="tot"><td></td><td>${esc(label("plans", "host", label("plans", "", "Total hosting")))}</td><td></td><td></td><td class="r">${num(k.baseHosting)}</td></tr>`,
    );
  }
  for (const line of k.customOrderLines) {
    if (line.target === "hosting" || line.target === "onboarding") it(esc(line.label), "", "Formula", line.amount);
  }
  rows.push(
    `<tr class="tot"><td></td><td colspan="3" class="r">${k.hostingEnabled && !k.customOrderLines.length ? "Subtotal (A + B + C)" : "Subtotal"}</td><td class="r">${num(k.subtotal)}</td></tr>`,
  );
  if (k.tax.zero)
    rows.push(
      `<tr><td></td><td colspan="3" class="r">IGST 0% — zero-rated under LUT</td><td class="r">0</td></tr>`,
    );
  k.taxLines.forEach((l) =>
    rows.push(
      `<tr><td></td><td colspan="3" class="r">${l.label}</td><td class="r">${num(l.amt)}</td></tr>`,
    ),
  );
  rows.push(
    `<tr class="grand"><td></td><td colspan="3" class="r">TOTAL (₹)</td><td class="r">${num(k.total)}</td></tr>`,
  );
  return `<table class="grid"><colgroup><col width="7"><col width="55"><col width="10"><col width="12"><col width="16"></colgroup><thead><tr><th>#</th><th>Description</th><th class="r">Qty</th><th class="r">Rate ₹</th><th class="r">Amount ₹</th></tr></thead><tbody>${rows.join("")}</tbody></table>`;
}
function paymentTable(k, label, R) {
  const tp = k.taxLines.reduce((a, b) => a + b.pct, 0);
  const milestoneTax = (subtotal) => R.pricingFormulas?.gst
    ? k.tax.lines.reduce((total, [, rate]) => total + k.taxAmount(subtotal, rate), 0)
    : Math.round(subtotal * tp);
  const t1 = Math.min(k.taxAmt, milestoneTax(k.m1)),
    t2 = k.hostingPayable ? Math.min(k.taxAmt - t1, milestoneTax(k.m2)) : k.taxAmt - t1,
    t3 = k.taxAmt - t1 - t2;
  const r = (n, w, a, t) =>
    `<tr><td>${n}</td><td>${w}</td><td class="r">${num(a)}</td><td class="r">${num(t)}</td><td class="r">${num(a + t)}</td></tr>`;
  return `<table class="grid"><colgroup><col width="8"><col width="50"><col width="14"><col width="13"><col width="15"></colgroup><thead><tr><th>#</th><th>Milestone</th><th class="r">Excl. tax ₹</th><th class="r">Tax ₹</th><th class="r">Total ₹</th></tr></thead><tbody>
  ${r(1, `With order — ${k.onboarding ? esc(label("plans", "onb", "onboarding")) + " + " : ""}50% of creation`, k.m1, t1)}${r(2, "Final approval — remaining 50% of creation", k.m2, t2)}${k.hostingPayable ? r(3, `Go-live — ${esc(label("plans", "host", label("plans", "", "hosting")))} for ${k.years} year(s)`, k.m3, t3) : ""}
  <tr class="tot"><td></td><td>Total</td><td class="r">${num(k.subtotal)}</td><td class="r">${num(k.taxAmt)}</td><td class="r">${num(k.total)}</td></tr></tbody></table>`;
}
function optionalTable(k, label) {
  return `<table class="grid"><colgroup><col width="44"><col width="18"><col width="12"><col width="10"><col width="16"></colgroup><thead><tr><th>${esc(label("optional", "name", "Item"))}</th><th>${esc(label("optional", "unit", "Unit"))}</th><th class="r">${esc(label("optional", "rate", "Rate ₹"))}</th><th class="r">Qty</th><th class="r">Amount ₹</th></tr></thead><tbody>${k.optional.map((o) => `<tr><td>${esc(o.name)}</td><td>${esc(o.unit)}</td><td class="r">${num(o.rate)}</td><td class="r">${o.qty || "—"}</td><td class="r">${o.selected ? num(o.amt) : "—"}</td></tr>`).join("")}${k.customOrderLines.filter(({ target }) => target === "optional").map((line) =>
    `<tr><td colspan="4">${esc(line.label)}</td><td class="r">${num(line.amount)}</td></tr>`).join("")}${k.optTotal ? `<tr class="tot"><td colspan="4" class="r">${esc(label("optional", "", "Optional items"))} selected (excl. tax)</td><td class="r">${num(k.optTotal)}</td></tr>` : ""}</tbody></table>`;
}
function scheduleTable(k, label) {
  const product = (key, fallback) => esc(label("products", key, fallback));
  if (!k.n) return '<p class="muted">No products entered yet.</p>';
  return `<table class="grid sm"><colgroup><col width="4"><col width="21"><col width="12"><col width="11"><col width="4"><col width="4"><col width="9"><col width="7"><col width="6"><col width="6"><col width="7"><col width="9"></colgroup><thead><tr><th>#</th><th>${product("name", "Product")}</th><th>${product("model", "Model / range")}</th><th>${product("category", "Category")}</th><th>${product("q1", "Q1")}</th><th>${product("q2", "Q2")}</th><th>Tier</th><th class="r">Rate ₹</th><th class="r">${product("skus", "SKUs")}</th><th class="r">Extra ${product("skus", "SKUs")}</th><th class="r">${product("formats", "Extra fmts")}</th><th class="r">Line ₹</th></tr></thead><tbody>
  ${k.items.map((p, i) => `<tr><td>${i + 1}</td><td>${esc(p.name)}</td><td>${esc(p.model || "")}</td><td>${esc(p.category || "")}</td><td>${p.q1 || "N"}</td><td>${p.q2 || "N"}</td><td>${p.tier}</td><td class="r">${num(p.rate)}</td><td class="r">${p.skus}</td><td class="r">${p.extra}</td><td class="r">${p.fmts}</td><td class="r">${num(p.line)}</td></tr>`).join("")}
  <tr class="tot"><td></td><td colspan="7">Total — ${k.n} products</td><td class="r">${k.skus}</td><td class="r">${k.extraSkus}</td><td class="r">${k.fmtCount}</td><td class="r">${num(k.creationSub)}</td></tr></tbody></table>`;
}
function renewalTable(c, k, R, label) {
  if (!k.termsEnabled) return "";
  const rows = R.years.filter(([, , extra]) => extra?.enabled !== false).map(([years, standard]) => {
    const discount = termDiscount(c, years, standard);
    if (years === 1) {
      return `<tr><td>1 year</td><td class="r">₹{{RENEWAL_FEE_1Y}} (current ₹${num(k.renewalAmount(1, discount))}${discount ? " (" + adjustmentPrefix(R, "term") + pct(discount) + ")" : ""}, increase capped at ${pct(R.renewCap)})</td></tr>`;
    }
    const price = k.renewalAmount(years, discount);
    const discountLabel = discount ? ` (${adjustmentPrefix(R, "term")}${pct(discount)})` : "";
    return `<tr><td>${years} years, fixed price${discountLabel}</td><td class="r">₹${num(price)}</td></tr>`;
  });
  return `<table class="grid"><colgroup><col width="55"><col width="45"></colgroup><thead><tr><th>${esc(label("years", "", label("years", "years", "Renewal option")))}</th><th class="r">Price (excl. tax)</th></tr></thead><tbody>${rows.join("")}</tbody></table>`;
}

// ---------- invoices
function invoiceData(c, k, R, ST, params, quoteRef, date, label) {
  const m = params.MILESTONE || "M1";
  const lines = [];
  const sac = ST.sac || "";
  const add = (d, a) => lines.push({ desc: d, sac, qty: 1, amt: a });
  if (m === "M1" || m === "ALL") {
    if (k.hostingEnabled) {
      add(`${esc(label("plans", "onb", "Onboarding"))} — ${esc(k.onboardingPlan.name)} plan`, k.baseOnboarding);
    }
    for (const line of k.customOrderLines.filter(({ target }) => target === "onboarding")) add(esc(line.label), line.amount);
    add(
      `Content creation — 50% with order (${k.n} products, ${k.skus} ${esc(label("products", "skus", "SKUs"))}) per quotation ${quoteRef}`,
      Math.round(k.creation / 2),
    );
  }
  if (m === "M2" || m === "ALL")
    add(
      `Content creation — balance 50% on final approval per quotation ${quoteRef}`,
      k.m2,
    );
  if (k.hostingEnabled && (m === "M3" || m === "ALL"))
    add(
      `${esc(label("plans", "host", label("plans", "", "Hosting")))} — ${esc(k.plan.name)} plan, ${k.years} year(s)${k.yDisc ? `, multi-year price (${adjustmentPrefix(R, "term")}${pct(k.yDisc)})` : ""}`,
      k.baseHosting,
    );
  if (m === "M3" || m === "ALL") {
    for (const line of k.customOrderLines.filter(({ target }) => target === "hosting")) add(esc(line.label), line.amount);
  }
  if (m === "CUSTOM")
    add(
      esc(params.INV_CUSTOM_DESC) || "{{INV_CUSTOM_DESC}}",
      Math.max(0, Number(params.INV_CUSTOM_AMOUNT) || 0),
    );
  const taxable = lines.reduce((a, b) => a + b.amt, 0);
  const taxLines = k.tax.lines.map(([l, p]) => ({
    label: `${l} ${pct(p)}`,
    amt: k.taxAmount(taxable, p),
  }));
  const total = taxable + taxLines.reduce((a, b) => a + b.amt, 0);
  const fx = fxOf(c);
  const cur = fx ? c.currency : "INR";
  return {
    milestone: m,
    lines,
    taxable,
    taxLines,
    total,
    fx,
    cur,
    zero: k.tax.zero,
    due: addDays(date, R.payDays),
    conv: (x) => (fx ? Math.round((x / fx) * 100) / 100 : x),
    fmt: (x) => (fx ? ccy(x / fx, c.currency) : inr(x)),
  };
}
function invoiceHead(c, k, R, ST, date, quoteRef) {
  const fx = fxOf(c);
  return `<table class="plain"><colgroup><col width="55"><col width="45"></colgroup><tbody><tr>
  <td><b>Bill to</b><br><b>{{CLIENT_LEGAL_NAME}}</b><br>{{CLIENT_ADDRESS}}<br>{{CLIENT_TAX_LINE}}<br>Attn: {{ACCOUNTS_CONTACT}}</td>
  <td><b>Invoice date</b> ${fmtShort(date)}<br><b>Due date</b> ${fmtShort(addDays(date, R.payDays))}<br><b>Customer No.</b> {{CUSTOMER_NO}}<br><b>Quotation</b> ${quoteRef || "{{QUOTE_REF}}"}<br><b>PO</b> {{PO_REF}}<br><b>Place of supply</b> {{PLACE_OF_SUPPLY}}${fx ? `<br><b>Currency</b> ${esc(c.currency)} · ₹${fx} per ${esc(c.currency)}` : ""}</td></tr></tbody></table>`;
}
function invoiceTable(d, label) {
  const f = d.fx
    ? (x) =>
        (Math.round((x / d.fx) * 100) / 100).toLocaleString("en-IN", {
          minimumFractionDigits: 2,
        })
    : num;
  const rows = d.lines
    .map(
      (l, i) =>
        `<tr><td>${i + 1}</td><td>${l.desc}</td><td>${esc(l.sac) || "{{SAC_CODE}}"}</td><td class="r">${l.qty}</td><td class="r">${f(l.amt)}</td></tr>`,
    )
    .join("");
  const tl = d.zero
    ? `<tr><td></td><td colspan="3" class="r">IGST 0% — export / SEZ under LUT</td><td class="r">${f(0)}</td></tr>`
    : d.taxLines
        .map(
          (t) =>
            `<tr><td></td><td colspan="3" class="r">${t.label}</td><td class="r">${f(t.amt)}</td></tr>`,
        )
        .join("");
  return `<table class="grid"><colgroup><col width="6"><col width="58"><col width="12"><col width="8"><col width="16"></colgroup><thead><tr><th>#</th><th>Description</th><th>${esc(label("company", "sac", "SAC"))}</th><th class="r">Qty</th><th class="r">Amount ${d.cur === "INR" ? "₹" : esc(d.cur)}</th></tr></thead><tbody>${rows}
  <tr class="tot"><td></td><td colspan="3" class="r">Taxable value</td><td class="r">${f(d.taxable)}</td></tr>${tl}
  <tr class="grand"><td></td><td colspan="3" class="r">TOTAL (${d.cur})</td><td class="r">${f(d.total)}</td></tr></tbody></table>
  <p><b>Amount in words:</b> ${amountWords(d.fx ? d.total / d.fx : d.total, d.cur)}</p>${d.fx ? `<p class="muted">INR equivalent: ${inr(d.total)} at ₹${d.fx} per ${esc(d.cur)}.</p>` : ""}`;
}

const DEFAULT_SETTINGS = {
  name: "Yatzar Creations Private Limited",
  addr: "",
  cin: "",
  gstin: "",
  pan: "",
  email: "",
  phone: "",
  web: "",
  signatory: "",
  signTitle: "",
  udyam: "",
  sac: "",
  bankHolder: "",
  bank: "",
  branch: "",
  account: "",
  ifsc: "",
  micr: "",
  accType: "",
  swift: "",
  bankAddress: "",
  intermediary: "",
  lut: false,
  lutArn: "",
  lutValidTo: "",
  qr: "",
  projectLead: "",
};
export {
  showPricingEditor,
  unitQuantities,
  skuModes,
  skuCharge,
  ruleMetrics,
  comparisons,
  ruleCondition,
  PRICING_FIELDS,
  usesPricing,
  pct,
  adjustmentBases,
  adjustmentOperation,
  calculationBases,
  tierBases,
  isPercentage,
  DOC_CSS,
  STAGES,
  DOC_STATUSES,
  CURRENCIES,
  STATES,
  DEFAULT_RATE,
  DEFAULT_SETTINGS,
  CLIENT_FIELD_MAP,
  SETTINGS_FIELD_MAP,
  PARAM_DEFS,
  TOKEN_HELP,
  documentFieldKeys,
  calc,
  renderDoc,
  pageHTML,
  inr,
};
