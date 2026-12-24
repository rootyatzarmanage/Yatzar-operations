import { useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import type { PricingFormulaColumn } from "@/api/inventory";
import InventoryDialog from "./InventoryDialog";
import { Field, TextField, buttonClass, inputClass, primaryClass } from "./InventoryFields";
import { compileFormula, formulaFunctions, formulaOperators } from "./pricingFormula";

type FormulaDraft = { formula: string; name: string };
type ValueSource = "field" | "fixed" | "formula";
const fixedNumber = /^-?(?:\d+(?:\.\d*)?|\.\d+)$/;

export default function PricingFormulaDialog({ title, formula, defaultFormula, fields, fieldDetails, column, conditionName, presetName, savedPresets, suggestKey, settings, formulaHelp, maxLength = 500, onSave, onClose }: {
  title: string;
  formula: string;
  defaultFormula?: string;
  fields: Record<string, string>;
  fieldDetails?: Record<string, string>;
  column?: { name: string; key?: PricingFormulaColumn["key"] };
  conditionName?: string;
  presetName?: string;
  savedPresets?: { key: string; name: string; formula: string }[];
  suggestKey?: (name: string) => string;
  settings?: ReactNode;
  formulaHelp?: string;
  maxLength?: number;
  onSave: (draft: FormulaDraft) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState({ formula: formula === defaultFormula ? undefined : formula, name: column?.name ?? conditionName ?? presetName ?? "" });
  const existingSource = Object.hasOwn(fields, formula.trim().toUpperCase());
  const [source, setSource] = useState<ValueSource>(!column || (formula && !existingSource && !fixedNumber.test(formula.trim()))
    ? "formula" : fixedNumber.test(formula.trim()) ? "fixed" : "field");
  const [selectedField, setSelectedField] = useState(existingSource ? formula.trim().toUpperCase() : "");
  const [fixedValue, setFixedValue] = useState(fixedNumber.test(formula.trim()) ? formula.trim() : "");
  const expression = draft.formula ?? defaultFormula ?? "";
  const fieldKey = column?.key ?? suggestKey?.(draft.name);
  const hasFormulaEditor = !column || source === "formula";
  const [tab, setTab] = useState<"fields" | "saved" | "functions">("fields");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const query = search.trim().toLowerCase();
  const availableFields = Object.entries(fields);
  const isSaved = (key: string) => key.startsWith("COL_") || key.startsWith("INPUT_");
  const hasSavedFields = availableFields.some(([key]) => isSaved(key));
  const matchingFields = availableFields.filter(([key, label]) =>
    (tab !== "saved" || isSaved(key)) && `${key} ${label} ${fieldDetails?.[key] ?? ""}`.toLowerCase().includes(query));
  const fieldTabs = [
    { key: "fields", label: "Pricing fields" },
    ...(hasSavedFields ? [{ key: "saved", label: "Saved pricing fields" } as const] : []),
    { key: "functions", label: "Functions" },
  ] as const;

  const insert = (token: string) => {
    const element = input.current;
    if (!element) return;
    const start = element.selectionStart;
    const end = element.selectionEnd;
    const next = expression.slice(0, start) + token + expression.slice(end);
    setDraft({ ...draft, formula: next });
    setError("");
    window.requestAnimationFrame(() => {
      if (!element.isConnected) return;
      element.focus();
      element.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const submit = () => {
    const value = source === "field" ? selectedField : source === "fixed" ? fixedValue.trim() : expression.trim();
    const next = { name: draft.name.trim(), formula: value };
    try {
      if ((column || conditionName !== undefined || presetName !== undefined) && (!next.name || next.name.length > 100)) throw new Error("Enter a name of 1 to 100 characters.");
      if (source === "field" && !selectedField) throw new Error("Select the pricing field to use as the source.");
      if (source === "fixed" && !fixedNumber.test(value)) throw new Error("Enter a valid fixed number.");
      if (next.formula.length > maxLength) throw new Error(`Use at most ${maxLength} characters in the formula.`);
      compileFormula(next.formula, Object.keys(fields));
      onSave(next);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Check the formula.");
    }
  };

  return <InventoryDialog title={title} onClose={onClose} wide flush>
    <form onSubmit={(event) => { event.preventDefault(); submit(); }}>
      <header className="flex items-center justify-between gap-4 border-b border-gray-200 px-5 py-4 dark:border-gray-800">
        <h2 className="font-semibold">{title}</h2>
        <button type="button" aria-label="Close formula editor" onClick={onClose} className="rounded-md p-1 text-gray-500 hover:text-error-500">
          <X size={19} />
        </button>
      </header>
      <div className="space-y-4 px-5 py-4">
        {settings}
        {conditionName !== undefined && <TextField label="Condition name" value={draft.name}
          onChange={(name) => setDraft({ ...draft, name })} />}
        {presetName !== undefined && <TextField label="Preset name" value={draft.name}
          onChange={(name) => setDraft({ ...draft, name })} />}
        {!!savedPresets?.length && <Field label="Saved formula preset">
          <select className={inputClass} value={savedPresets.find((preset) => preset.formula === expression)?.key ?? ""}
            onChange={(event) => {
              const preset = savedPresets.find(({ key }) => key === event.target.value);
              if (preset) { setDraft({ ...draft, formula: preset.formula }); setError(""); }
            }}>
            <option value="">Choose a saved preset</option>
            {savedPresets.map(({ key, name }) => <option key={key} value={key}>{name}</option>)}
          </select>
        </Field>}
        {column && <>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label="Field name" value={draft.name}
              onChange={(name) => setDraft({ ...draft, name: name.slice(0, 100) })} />
            <Field label="Formula key">
              <input className={`${inputClass} font-mono`} readOnly value={fieldKey ?? ""} />
            </Field>
            <Field label="Value source">
              <select className={inputClass} value={source} onChange={(event) => {
                const next = event.target.value as ValueSource;
                if (next === "formula" && !expression) setDraft({ ...draft, formula: source === "field" ? selectedField : fixedValue });
                setSource(next);
                setError("");
              }}>
                <option value="field">Existing pricing field</option>
                {column.key && fixedNumber.test(formula.trim()) && <option value="fixed">Fixed number</option>}
                <option value="formula">Formula</option>
              </select>
            </Field>
            {source === "field" && <Field label="Source field">
              <select className={inputClass} value={selectedField} onChange={(event) => { setSelectedField(event.target.value); setError(""); }}>
                <option value="">Choose a pricing field</option>
                {Object.entries(fields).map(([key, name]) => <option key={key} value={key}>{name} · {key}</option>)}
              </select>
            </Field>}
            {source === "fixed" && <Field label="Fixed value">
              <input className={inputClass} inputMode="decimal" value={fixedValue}
                onChange={(event) => { setFixedValue(event.target.value); setError(""); }} />
            </Field>}
          </div>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            The app counts the products selected for the order and supplies that value as <code>PRODUCT_COUNT</code>.
            After saving, reuse your field in later pricing fields, adjustments, and the Creation total formula.
          </p>
        </>}
        {hasFormulaEditor && <>
          <Field label="Formula">
            <textarea ref={input} autoFocus rows={4} spellCheck={false} maxLength={maxLength}
              value={expression} aria-invalid={Boolean(error)} aria-describedby={error ? "pricing-formula-error" : undefined}
              onChange={(event) => { setDraft({ ...draft, formula: event.target.value }); setError(""); }}
              className={`${inputClass} min-h-28 resize-y py-2 font-mono`} />
          </Field>
          {formulaHelp && <p className="text-sm text-gray-500 dark:text-gray-400">{formulaHelp}</p>}
          <div className="flex flex-wrap gap-1.5" aria-label="Operators">
            {formulaOperators.map((operator) => <button key={operator} type="button" className={`${buttonClass} min-w-8 justify-center px-2 py-1 font-mono`}
              onClick={() => insert(["(", ")"].includes(operator) ? operator : ` ${operator} `)}>{operator}</button>)}
          </div>
          <div className="overflow-hidden rounded-lg border border-gray-200 dark:border-gray-800">
            <div className="flex flex-wrap items-center gap-2 border-b border-gray-200 bg-gray-50 p-2 dark:border-gray-800 dark:bg-white/5">
              {fieldTabs.map(({ key, label }) => <button key={key} type="button" aria-pressed={tab === key}
                className={`${buttonClass} py-1 ${tab === key ? "border-brand-300 bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300" : ""}`}
                onClick={() => setTab(key)}>{label}</button>)}
              {tab !== "functions" && <input aria-label="Search pricing fields" placeholder="Search pricing fields"
                value={search} onChange={(event) => setSearch(event.target.value)} className={`${inputClass} min-w-36 flex-1`} />}
            </div>
            <div className="max-h-44 overflow-y-auto p-1.5">
              {tab !== "functions" ? (matchingFields.length ? matchingFields.map(([key, name]) =>
                <button type="button" key={key} className="flex w-full flex-wrap items-center justify-between gap-x-3 rounded px-2 py-1.5 text-left text-sm hover:bg-brand-50 dark:hover:bg-brand-500/15"
                  onClick={() => insert(key)}>
                  <span>{name}{fieldDetails?.[key] && <code className="block break-all text-xs text-gray-500 dark:text-gray-400">{fieldDetails[key]}</code>}</span>
                  <code className="text-xs text-gray-500">{key}</code>
                </button>)
                : <p className="px-2 py-1.5 text-sm text-gray-500">No pricing fields match.</p>)
                : formulaFunctions.map((name) => <button key={name} type="button" className="block w-full rounded px-2 py-1.5 text-left font-mono text-sm hover:bg-brand-50 dark:hover:bg-brand-500/15"
                  onClick={() => insert(name + "(")}>{name}({name === "IF" ? "condition, true, false" : ["MIN", "MAX"].includes(name) ? "a, b" : "value"})</button>)}
            </div>
          </div>
        </>}
        {error && <p role="alert" id="pricing-formula-error" className="text-sm text-error-600 dark:text-error-400">{error}</p>}
      </div>
      <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-gray-200 px-5 py-4 dark:border-gray-800">
        {defaultFormula && <button type="button" className={`${buttonClass} mr-auto`}
          onClick={() => { setDraft({ ...draft, formula: undefined }); setError(""); }}>Reset to default</button>}
        <button type="button" className={buttonClass} onClick={onClose}>Cancel</button>
        <button type="submit" className={primaryClass}>{column ? "Apply field" : conditionName !== undefined ? "Apply condition" : presetName !== undefined ? "Apply preset" : "Apply formula"}</button>
      </footer>
    </form>
  </InventoryDialog>;
}
