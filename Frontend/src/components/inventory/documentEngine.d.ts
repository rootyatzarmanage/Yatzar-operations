import type { ColumnGroup, Company, Product, Profile, Rate, Template } from "@/api/inventory";

type Client = Record<string, unknown> & {
  products: Product[];
  opt: Profile["options"];
  steps: Profile["steps"];
  batches: Profile["batches"];
  params: Profile["params"];
};
export const DOC_CSS: string;
export const STAGES: string[];
export const STEPS: { k: string; ph: string; t: string; doc?: string; optional?: boolean; batches?: boolean; closing?: boolean }[];
export const OUTCOMES: string[];
export const DOC_STATUSES: string[];
export const CURRENCIES: string[];
export const STATES: Record<string, string>;
export const DEFAULT_RATE: Rate;
export const DEFAULT_SETTINGS: Company;
export const CLIENT_FIELD_MAP: Record<string, string>;
export const SETTINGS_FIELD_MAP: Record<string, string>;
export const PARAM_DEFS: Record<string, { label: string; options: [string, string][] }>;
export const TOKEN_HELP: [string, string][];
export function documentFieldKeys(template: Pick<Template, "kind" | "body"> & Partial<Template>): string[];
export function calc(client: Client, rate: Rate, company: Company): {
  n: number;
  skus: number;
  items: { id: string; tier: string; name: string; skus: number; formats: number; line: number }[];
  creation: number;
  onboarding: number;
  hosting: number;
  hostingEnabled: boolean;
  termsEnabled: boolean;
  subtotal: number;
  taxLines: { label: string; amt: number }[];
  total: number;
  optTotal: number;
  m1: number;
  m2: number;
  m3: number;
  batches: number;
  days: number;
  overPlan: boolean;
  suggested: string;
};
export function renderDoc(client: Client, template: Template, meta: { draft?: boolean; pending?: boolean },
  rate: Rate, company: Company, options?: { strip?: boolean; label?: (group: ColumnGroup, key: string, fallback: string) => string }): {
  html: string;
  missing: string[];
  values: Record<string, unknown>;
  invoice?: { milestone: string; total: number; fmt: (amount: number) => string };
};
export function pageHTML(body: string, company: Company, label?: (group: ColumnGroup, key: string, fallback: string) => string): string;
export function inr(value: number): string;
