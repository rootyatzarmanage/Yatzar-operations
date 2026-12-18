import { useState } from "react";
import { X } from "lucide-react";
import type { PayrollEmployee, PayrollProfile } from "@/api/payroll";
import { formatMoney } from "@/components/payroll/payrollMath";

type PayrollProfileModalProps = {
  employee: PayrollEmployee;
  initialProfile: PayrollProfile;
  saving: boolean;
  onClose: () => void;
  onSave: (profile: PayrollProfile) => Promise<void>;
};

const SALARY_TEMPLATES = [
  { label: "Engineering (₹55,000)", basic: 30000, hra: 15000, allowance: 10000 },
  { label: "Standard (₹30,000)", basic: 15000, hra: 9000, allowance: 6000 },
  { label: "Operations (₹22,000)", basic: 14000, hra: 5000, allowance: 3000 },
];

export function PayrollProfileModal({
  employee,
  initialProfile,
  saving,
  onClose,
  onSave,
}: PayrollProfileModalProps) {
  const [form, setForm] = useState<PayrollProfile>({ ...initialProfile });
  const [error, setError] = useState<string | null>(null);

  const monthlyGross = Number(form.basic || 0) + Number(form.hra || 0) + Number(form.allowance || 0);
  const monthlyDeductions =
    Number(form.epf || 0) +
    Number(form.esi || 0) +
    Number(form.pt || 0) +
    Number(form.tds || 0);

  const handleNumber = (field: keyof PayrollProfile, value: string) => {
    const parsed = value === "" ? 0 : Math.max(0, Number(value));
    setForm((prev) => ({
      ...prev,
      [field]: Number.isFinite(parsed) ? parsed : 0,
    }));
  };

  const applyTemplate = (indexValue: string) => {
    const idx = Number(indexValue);
    if (!Number.isInteger(idx) || idx < 0 || idx >= SALARY_TEMPLATES.length) return;
    const tpl = SALARY_TEMPLATES[idx];
    setForm((prev) => ({
      ...prev,
      basic: tpl.basic,
      hra: tpl.hra,
      allowance: tpl.allowance,
    }));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!form.company.trim()) {
      setError("Company name is required.");
      return;
    }
    if (!form.signatory.trim()) {
      setError("Prepared by / signatory is required.");
      return;
    }
    try {
      await onSave({
        ...form,
        company: form.company.trim(),
        cin: form.cin.trim(),
        signatory: form.signatory.trim(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save payroll profile.");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xl dark:border-gray-800 dark:bg-gray-900">
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4 dark:border-gray-800">
          <div>
            <h2 className="text-base font-semibold text-gray-900 dark:text-white">
              Salary structure · {employee.employee_name}
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {employee.employee_code}
              {employee.department ? ` · ${employee.department}` : ""}
              {employee.designation ? ` · ${employee.designation}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-800"
          >
            <X className="size-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-5 space-y-5">
          {error ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          ) : null}

          <div>
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
              Issuer & Signatory
            </h3>
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                  Company name *
                </label>
                <input
                  type="text"
                  value={form.company}
                  onChange={(e) => setForm((prev) => ({ ...prev, company: e.target.value }))}
                  maxLength={150}
                  className="h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                  CIN
                </label>
                <input
                  type="text"
                  value={form.cin}
                  onChange={(e) => setForm((prev) => ({ ...prev, cin: e.target.value }))}
                  placeholder="Optional CIN"
                  maxLength={100}
                  className="h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                  Prepared by *
                </label>
                <input
                  type="text"
                  value={form.signatory}
                  onChange={(e) => setForm((prev) => ({ ...prev, signatory: e.target.value }))}
                  maxLength={150}
                  className="h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                />
              </div>
            </div>
          </div>

          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                Monthly Earnings (₹)
              </h3>
              <select
                defaultValue=""
                onChange={(e) => applyTemplate(e.target.value)}
                className="h-8 rounded-lg border border-gray-300 bg-white px-2.5 text-xs text-gray-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
              >
                <option value="">Apply salary preset…</option>
                {SALARY_TEMPLATES.map((tpl, idx) => (
                  <option key={tpl.label} value={idx}>
                    {tpl.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                  Basic
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.basic}
                  onChange={(e) => handleNumber("basic", e.target.value)}
                  className="h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm tabular-nums dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                  HRA
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.hra}
                  onChange={(e) => handleNumber("hra", e.target.value)}
                  className="h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm tabular-nums dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                  Other allowance
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.allowance}
                  onChange={(e) => handleNumber("allowance", e.target.value)}
                  className="h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm tabular-nums dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                />
              </div>
            </div>
          </div>

          <div>
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
              Monthly Default Deductions (₹)
            </h3>
            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                  EPF
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.epf}
                  onChange={(e) => handleNumber("epf", e.target.value)}
                  className="h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm tabular-nums dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                  ESI
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.esi}
                  onChange={(e) => handleNumber("esi", e.target.value)}
                  className="h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm tabular-nums dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                  Prof. tax (PT)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.pt}
                  onChange={(e) => handleNumber("pt", e.target.value)}
                  className="h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm tabular-nums dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                  Income tax (TDS)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.tds}
                  onChange={(e) => handleNumber("tds", e.target.value)}
                  className="h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm tabular-nums dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-gray-50 px-4 py-3 text-sm dark:bg-gray-800/70">
            <div>
              <span className="text-gray-500 dark:text-gray-400">Monthly gross: </span>
              <span className="font-semibold text-gray-900 dark:text-white">
                {formatMoney(monthlyGross)}
              </span>
            </div>
            <div>
              <span className="text-gray-500 dark:text-gray-400">Deductions: </span>
              <span className="font-semibold text-gray-900 dark:text-white">
                {formatMoney(monthlyDeductions)}
              </span>
            </div>
            <div>
              <span className="text-gray-500 dark:text-gray-400">Est. base net: </span>
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                {formatMoney(monthlyGross - monthlyDeductions)}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-gray-200 pt-4 dark:border-gray-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#00a6f4] px-4 py-2 text-sm font-semibold text-white hover:bg-[#028fcf] disabled:opacity-60"
            >
              {saving ? "Saving…" : "Save salary profile"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
