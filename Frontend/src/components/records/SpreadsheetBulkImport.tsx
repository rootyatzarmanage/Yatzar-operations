import { AlertCircle, CheckCircle2, Download, LoaderCircle, Upload } from "lucide-react";
import { useRef, useState } from "react";

export type SpreadsheetImportField = {
  key: string;
  label: string;
  required?: boolean;
  type?: "text" | "email" | "number" | "date" | "checkbox";
  validate?: (value: string) => string | undefined;
};

type Props = {
  label: string;
  fileName: string;
  fields: SpreadsheetImportField[];
  onImportRow: (row: Record<string, string | boolean>) => Promise<void>;
  onImportComplete: () => Promise<void>;
  showSummary?: boolean;
  onSummaryChange?: (summary: SpreadsheetImportSummary | null) => void;
};

type PendingImportRow = {
  rowNumber: number;
  values: Record<string, string | boolean>;
};

export type SpreadsheetImportSummary = {
  imported: number;
  duplicateErrors: string[];
  otherErrors: string[];
  refreshError: string;
};

const secondaryButton = "inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-gray-200 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:bg-transparent dark:text-gray-300 dark:hover:bg-white/5";
const duplicateEmailMessage = "contact, lead, or customer with this email already exists in this workspace";

function affectedRowCount(errors: string[]) {
  return new Set(errors.map((error) => error.match(/^Row (\d+):/)?.[1]).filter(Boolean)).size;
}

export function SpreadsheetImportSummaryView({
  summary,
  label,
}: {
  summary: SpreadsheetImportSummary;
  label: string;
}) {
  const duplicateRowCount = affectedRowCount(summary.duplicateErrors);
  const otherRowCount = affectedRowCount(summary.otherErrors);
  const hasIssues = duplicateRowCount > 0 || otherRowCount > 0 || Boolean(summary.refreshError);

  return (
    <section
      className={`w-full rounded-xl border p-4 ${
        hasIssues
          ? "border-amber-200 bg-amber-50/80 dark:border-amber-500/30 dark:bg-amber-500/10"
          : "border-success-200 bg-success-50/80 dark:border-success-500/30 dark:bg-success-500/10"
      }`}
      aria-live="polite"
    >
      <div className="flex items-start gap-3">
        {hasIssues
          ? <AlertCircle size={20} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-300" />
          : <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-success-600 dark:text-success-300" />}
        <div className="min-w-0 flex-1">
          <h4 className="font-semibold text-gray-800 dark:text-white/90">
            {summary.imported ? "Import complete" : "No records were added"}
          </h4>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">
            {summary.imported} {label.toLowerCase()}{summary.imported === 1 ? "" : "s"} added
            {duplicateRowCount > 0 && ` · ${duplicateRowCount} duplicate${duplicateRowCount === 1 ? "" : "s"} skipped`}
            {otherRowCount > 0 && ` · ${otherRowCount} row${otherRowCount === 1 ? "" : "s"} need attention`}
          </p>
          {(summary.duplicateErrors.length > 0 || summary.otherErrors.length > 0 || summary.refreshError) && (
            <details className="mt-3 border-t border-gray-200/70 pt-3 text-sm dark:border-gray-700">
              <summary className="cursor-pointer font-medium text-gray-700 dark:text-gray-200">
                Review skipped rows and details
              </summary>
              <ul className="mt-2 max-h-36 space-y-1 overflow-y-auto text-gray-600 dark:text-gray-300">
                {summary.duplicateErrors.slice(0, 8).map((error) => (
                  <li key={error}>{error.replace(new RegExp(duplicateEmailMessage, "i"), "email already belongs to a contact, lead, or customer in this workspace")}</li>
                ))}
                {summary.otherErrors.slice(0, 8).map((error) => <li key={error}>{error}</li>)}
                {summary.duplicateErrors.length + summary.otherErrors.length > 16 && (
                  <li>And more row details are available in the uploaded file.</li>
                )}
                {summary.refreshError && <li>{summary.refreshError}</li>}
              </ul>
            </details>
          )}
        </div>
      </div>
    </section>
  );
}

function quoteCsv(value: string) {
  return `"${value.replace(/"/g, '""')}"`;
}

function parseCsv(content: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  const source = content.replace(/^\uFEFF/, "");
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') { value += '"'; index += 1; }
      else if (char === '"') quoted = false;
      else value += char;
    } else if (char === '"' && value.length === 0) quoted = true;
    else if (char === ",") { row.push(value); value = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[index + 1] === "\n") index += 1;
      row.push(value); value = "";
      if (row.some((cell) => cell.trim())) rows.push(row);
      row = [];
    } else value += char;
  }
  if (quoted) throw new Error("The CSV has an unclosed quoted cell.");
  row.push(value);
  if (row.some((cell) => cell.trim())) rows.push(row);
  return rows;
}

function downloadTemplate(fileName: string, fields: SpreadsheetImportField[]) {
  const headers = fields.map((field) => field.label + (field.required ? " (required)" : ""));
  const example = fields.map(() => "");
  const csv = `\uFEFF${[headers, example].map((cells) => cells.map(quoteCsv).join(",")).join("\r\n")}`;
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${fileName}-template.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export default function SpreadsheetBulkImport({
  label,
  fileName,
  fields,
  onImportRow,
  onImportComplete,
  showSummary = true,
  onSummaryChange,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [pendingRows, setPendingRows] = useState<PendingImportRow[] | null>(null);
  const [pendingErrors, setPendingErrors] = useState<string[]>([]);
  const [pendingFileName, setPendingFileName] = useState("");
  const [summary, setSummary] = useState<SpreadsheetImportSummary | null>(null);
  const [progress, setProgress] = useState({ completed: 0, total: 0 });

  const importFile = async (file?: File) => {
    if (!file) return;
    setBusy(true); setMessage(""); setErrors([]); setPendingRows(null); setPendingErrors([]); setSummary(null); onSummaryChange?.(null);
    try {
      if (!file.name.toLowerCase().endsWith(".csv")) throw new Error("Upload the completed CSV template. It opens and saves in Excel.");
      if (file.size > 5 * 1024 * 1024) throw new Error("The file must be 5 MB or smaller.");
      const parsed = parseCsv(await file.text());
      if (parsed.length < 2) throw new Error("Add at least one record below the header row.");
      const headers = parsed[0].map((header) => header.trim().replace(/\s*\(required\)$/i, "").toLowerCase());
      if (new Set(headers).size !== headers.length) throw new Error("The sheet contains duplicate column headings.");
      const indexes = new Map(fields.map((field) => [field.label.toLowerCase(), headers.indexOf(field.label.toLowerCase())]));
      const missingColumns = fields.filter((field) => field.required && (indexes.get(field.label.toLowerCase()) ?? -1) < 0);
      if (missingColumns.length) throw new Error(`Required columns are missing: ${missingColumns.map((field) => field.label).join(", ")}. Download a fresh template.`);
      const dataRows = parsed.slice(1).filter((row) => row.some((cell) => cell.trim()));
      if (!dataRows.length) throw new Error("Add at least one record below the header row.");
      if (dataRows.length > 500) throw new Error("Upload up to 500 rows at a time.");
      const rowErrors: string[] = [];
      const validRows: PendingImportRow[] = [];
      for (const [index, cells] of dataRows.entries()) {
        const rowNumber = index + 2;
        const row: Record<string, string | boolean> = {};
        const rowValidationErrors: string[] = [];
        for (const field of fields) {
          const column = indexes.get(field.label.toLowerCase()) ?? -1;
          const cell = column >= 0 ? (cells[column] ?? "").trim() : "";
          if (field.required && !cell) rowValidationErrors.push(`Row ${rowNumber}: ${field.label} is required.`);
          if (field.type === "email" && cell && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cell)) rowValidationErrors.push(`Row ${rowNumber}: enter a valid ${field.label.toLowerCase()}.`);
          const validationError = field.validate?.(cell);
          if (validationError) rowValidationErrors.push(`Row ${rowNumber}: ${validationError}`);
          if (field.type === "checkbox") row[field.key] = /^(true|yes|1)$/i.test(cell);
          else row[field.key] = cell;
        }
        if (rowValidationErrors.length) rowErrors.push(...rowValidationErrors);
        else validRows.push({ rowNumber, values: row });
      }
      if (!validRows.length) {
        setErrors(rowErrors);
        setMessage("No valid rows are ready to add. Fix the highlighted rows and upload the file again.");
        return;
      }
      setPendingRows(validRows);
      setPendingErrors(rowErrors);
      setPendingFileName(file.name);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to read this spreadsheet.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const confirmImport = async () => {
    if (!pendingRows?.length) return;
    setBusy(true);
    setMessage("");
    const rowErrors = [...pendingErrors];
    setProgress({ completed: 0, total: pendingRows.length });
    let imported = 0;
    try {
      for (const [index, row] of pendingRows.entries()) {
        try {
          await onImportRow(row.values);
          imported += 1;
        } catch (error) {
          rowErrors.push(`Row ${row.rowNumber}: ${error instanceof Error ? error.message : "Could not import this record."}`);
        } finally {
          setProgress({ completed: index + 1, total: pendingRows.length });
        }
      }
      let refreshError = "";
      if (imported > 0) {
        try {
          await onImportComplete();
        } catch (error) {
          refreshError = error instanceof Error
            ? `Records were imported, but the table could not refresh: ${error.message}`
            : "Records were imported, but the table could not refresh.";
        }
      }
      const duplicateErrors = rowErrors.filter((error) => error.toLowerCase().includes(duplicateEmailMessage));
      const otherErrors = rowErrors.filter((error) => !error.toLowerCase().includes(duplicateEmailMessage));
      const importSummary = { imported, duplicateErrors, otherErrors, refreshError };
      setSummary(importSummary);
      onSummaryChange?.(importSummary);
    } finally {
      setBusy(false);
      setPendingRows(null);
      setPendingErrors([]);
      setPendingFileName("");
      setProgress({ completed: 0, total: 0 });
    }
  };

  const cancelImport = () => {
    if (busy) return;
    setPendingRows(null);
    setPendingErrors([]);
    setPendingFileName("");
  };
  const invalidRowCount = new Set(pendingErrors.map((error) => error.match(/^Row (\d+):/)?.[1]).filter(Boolean)).size;
  return <>
    <div className="flex flex-wrap items-center gap-2">
    <button type="button" disabled={busy} onClick={() => downloadTemplate(fileName, fields)} className={secondaryButton}>
      <Download size={16} /> Download Excel template
    </button>
    <button type="button" disabled={busy} onClick={() => inputRef.current?.click()} className={secondaryButton}>
      <Upload size={16} /> {busy ? "Importing…" : label === "Contact" ? "Upload Contact" : `Upload ${label} CSV`}
    </button>
    <input ref={inputRef} type="file" accept=".csv,text/csv" className="hidden" aria-label={`Upload ${label} spreadsheet`} onChange={(event) => void importFile(event.target.files?.[0])} />
    {message && <div className="basis-full text-sm text-gray-600 dark:text-gray-400" role={errors.length ? "alert" : "status"}>{message}{errors.length > 0 && <ul className="mt-1 list-inside list-disc">{errors.slice(0, 8).map((error) => <li key={error}>{error}</li>)}{errors.length > 8 && <li>And {errors.length - 8} more row errors.</li>}</ul>}</div>}
    <span className="sr-only">CSV format opens in Microsoft Excel and other spreadsheet apps.</span>
    </div>
    {showSummary && summary && <div className="w-full basis-full"><SpreadsheetImportSummaryView summary={summary} label={label} /></div>}
    {pendingRows && (
      <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-gray-950/50 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) cancelImport(); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="spreadsheet-import-title" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-theme-xl dark:bg-gray-dark">
          <h2 id="spreadsheet-import-title" className="text-lg font-semibold text-gray-800 dark:text-white/90">Confirm upload</h2>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">The file <span className="font-medium">{pendingFileName}</span> contains {pendingRows.length} {label.toLowerCase()}{pendingRows.length === 1 ? "" : "s"}. Are you sure you want to add {pendingRows.length === 1 ? "this record" : "these records"}?</p>
          {pendingErrors.length > 0 && (
            <div className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
              {invalidRowCount} invalid row{invalidRowCount === 1 ? "" : "s"} will be skipped.
              <ul className="mt-1 max-h-24 list-inside list-disc overflow-y-auto">{pendingErrors.slice(0, 5).map((error) => <li key={error}>{error}</li>)}</ul>
            </div>
          )}
          {busy && progress.total > 0 && (
            <div className="mt-5 rounded-xl border border-brand-100 bg-brand-50/60 p-4 dark:border-brand-500/20 dark:bg-brand-500/10" role="status" aria-live="polite">
              <div className="flex items-center gap-2 text-sm font-medium text-brand-700 dark:text-brand-300">
                <LoaderCircle size={17} className="animate-spin" />
                Adding {label.toLowerCase()}s… {progress.completed} of {progress.total}
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-brand-100 dark:bg-gray-700">
                <div
                  className="h-full rounded-full bg-brand-500 transition-[width] duration-300"
                  style={{ width: `${(progress.completed / progress.total) * 100}%` }}
                />
              </div>
              <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">Please keep this window open while the import finishes.</p>
            </div>
          )}
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" disabled={busy} onClick={cancelImport} className="h-10 rounded-lg border border-gray-200 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300">Cancel</button>
            <button type="button" disabled={busy} onClick={() => void confirmImport()} className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white hover:bg-brand-600 disabled:cursor-wait disabled:opacity-60">
              {busy && <LoaderCircle size={16} className="animate-spin" />}
              {busy ? "Adding…" : `Add ${pendingRows.length} ${label.toLowerCase()}${pendingRows.length === 1 ? "" : "s"}`}
            </button>
          </div>
        </section>
      </div>
    )}
  </>;
}
