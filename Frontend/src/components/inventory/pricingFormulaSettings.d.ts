import type { CreationAdjustment, PricingFormulaColumn, PricingFormulaKey, PricingGroup, PricingInput, RateCard } from "@/api/inventory";
export function pricingFormulaSpec(rate: RateCard, key: PricingFormulaKey): { formula: string; fields: Record<string, string> };
export function orderFormulaFields(columns: PricingFormulaColumn[], adjustment?: boolean, inputs?: PricingInput[]): Record<string, string>;
export function validatePricingFormulas(rate: RateCard): void;

export function pricingFieldKey(name: string, columns: { key: string }[]): string;

export function adjustmentFormula(rule: CreationAdjustment): string;
export function adjustmentFormulaFields(columns: PricingFormulaColumn[], rule: CreationAdjustment, inputs?: PricingInput[], rate?: RateCard): Record<string, string>;

export const defaultPricingGroups: PricingGroup[];
export function effectivePricingRates<T extends RateCard>(rate: T): T;
export function pricingInputFields(inputs?: PricingInput[], rate?: RateCard): Record<string, string>;
export function pricingConfigKey(name: string, prefix: "INPUT" | "COND" | "group", rows: { key: string }[]): string;

export function pricingFieldDetails(rate: RateCard): Record<string, string>;

export function configuredOrderFormulaFields(rate: RateCard, columns?: PricingFormulaColumn[], adjustment?: boolean): Record<string, string>;
export function pricingRuleConditionFields(rate: RateCard, key: PricingFormulaKey): Record<string, string>;
export const defaultTierConditions: Partial<Record<PricingFormulaKey, string>>;

export function setPricingRuleRemoved<T extends RateCard>(rate: T, key: PricingFormulaKey, removed: boolean): T;

export function pricingRuleSign(rate: RateCard, key: PricingFormulaKey): 1 | -1;
export function signedPricingFormula(rate: RateCard, key: PricingFormulaKey, formula: string, signed?: boolean): string;
export function setPricingRuleFormula<T extends RateCard>(rate: T, key: PricingFormulaKey, formula: string): T;

export function builtInRateInputKey(key: string): string | undefined;
