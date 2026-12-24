import type { CustomOrderTab, RateCard } from "@/api/inventory";
type Template = Omit<CustomOrderTab, "key" | "name" | "enabled" | "rows"> & { label: string };
export const orderTabTemplates: Record<"blank" | "volume" | "onboarding" | "hosting" | "term" | "optional", Template>;
export function orderTabFieldNames(rate: RateCard, tab: CustomOrderTab): Record<string, string>;
export function validateOrderTabs(rate: RateCard): void;
