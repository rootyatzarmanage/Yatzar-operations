import type { ReactNode } from "react";
import type { Template } from "@/api/inventory";

export const inventoryCard = "space-y-4 rounded-xl border border-gray-200 bg-white p-4 sm:p-5 dark:border-gray-800 dark:bg-gray-dark";
export const inputClass = "w-full min-w-0 rounded-lg border border-gray-200 bg-transparent px-3 py-2 text-sm text-gray-800 outline-none focus:border-brand-500 dark:border-gray-700 dark:text-gray-200";
export const buttonClass = "inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium hover:bg-gray-50 disabled:opacity-45 dark:border-gray-700 dark:hover:bg-white/5";
export const primaryClass = "inline-flex min-h-9 items-center justify-center gap-2 rounded-lg bg-brand-500 px-3 py-2 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-45";
export const pricingTableClass = "w-full text-left text-sm [&_thead]:border-y [&_thead]:border-gray-200 [&_thead]:bg-gray-50 [&_th]:px-3 [&_th]:py-3 [&_th]:text-xs [&_th]:font-medium [&_th]:text-gray-700 [&_td]:border-b [&_td]:border-gray-200 [&_td]:px-3 [&_td]:py-2 [&_tbody_tr:hover]:bg-gray-50 dark:[&_thead]:border-gray-800 dark:[&_thead]:bg-white/5 dark:[&_th]:text-gray-300 dark:[&_td]:border-gray-800 dark:[&_tbody_tr:hover]:bg-white/5";
export const tableClass = "w-full text-left text-sm [&_th]:bg-gray-50 [&_th]:text-gray-500 [&_td]:border-t [&_td]:border-gray-100 [&_td]:p-3 [&_th]:p-3 dark:[&_td]:border-gray-800 dark:[&_th]:bg-white/5 dark:[&_th]:text-gray-300";

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block min-w-0 space-y-1.5 text-sm font-medium text-gray-700 dark:text-gray-300">
    <span>{label}</span>{children}
  </label>;
}

export function TemplateTypeSelect({ value, onChange }: { value: Template["kind"]; onChange: (kind: Template["kind"]) => void }) {
  return <Field label="Template type">
    <select className={inputClass} value={value} onChange={(event) => onChange(event.target.value === "email" ? "email" : "doc")}>
      <option value="doc">Documents</option>
      <option value="email">Email</option>
    </select>
  </Field>;
}

export function TextField({ label, value, onChange, type = "text", disabled }: {
  label: string; value: string; onChange: (value: string) => void; type?: string; disabled?: boolean;
}) {
  return <Field label={label}><input className={inputClass} type={type} value={value}
    onChange={(event) => onChange(event.target.value)} disabled={disabled} /></Field>;
}

export function NumberField({ label, value, onChange, min = 0, step = 1 }: {
  label: string; value: number; onChange: (value: number) => void; min?: number; step?: number;
}) {
  return <Field label={label}><input className={inputClass} type="number" min={min} step={step}
    value={value} onChange={(event) => onChange(Number(event.target.value))} /></Field>;
}

export function Flag({ label, checked, onChange, disabled }: {
  label: string; checked: boolean; onChange: (value: boolean) => void; disabled?: boolean;
}) {
  return <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
    <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} disabled={disabled} />
    {label}
  </label>;
}

export function InventoryMessage({ error, message }: { error?: string; message?: string }) {
  if (error) return <p role="alert" className="rounded-lg bg-error-50 p-3 text-sm text-error-700 dark:bg-error-950/30 dark:text-error-300">{error}</p>;
  return message ? <p role="status" className="rounded-lg bg-success-50 p-3 text-sm text-success-700 dark:bg-success-950/30 dark:text-success-300">{message}</p> : null;
}
