import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { Upload, X } from "lucide-react";
import PageMeta from "@/components/common/PageMeta";
import {
  getPayrollEmployeeMonth,
  listPayrollEmployees,
  savePayrollProfile,
  savePayrollRun,
  type PayrollEmployee,
  type PayrollEmployeeMonth,
} from "@/api/payroll";

type PayrollTab = "attendance" | "pay" | "details";
type PayrollDraft = Record<string, string>;

const earningFields = [
  ["basic", "Basic"],
  ["hra", "HRA"],
  ["allowance", "Other allowance"],
] as const;

const deductionFields = [
  ["epf", "EPF"],
  ["esi", "ESI"],
  ["pt", "PT"],
  ["tds", "TDS"],
] as const;

const employeeFields = [
  ["company", "Company name", "text"],
  ["cin", "CIN ID", "text"],
  ["name", "Employee name", "text"],
  ["code", "Employee code", "text"],
  ["joining", "Date of joining", "date"],
  ["dob", "Date of birth (DOB)", "date"],
  ["designation", "Designation", "text"],
] as const;

const identityFields = [
  ["bank", "Bank name"],
  ["branch", "Branch name"],
  ["ifsc", "IFSC code"],
  ["account", "Account number"],
  ["uan", "UAN number"],
  ["esiId", "ESI number"],
  ["pan", "PAN number"],
  ["aadhaar", "Aadhaar number"],
] as const;

const sensitiveFields = new Set(["account", "uan", "esiId", "pan", "aadhaar"]);
const identityValidators: Record<string, RegExp> = {
  ifsc: /^[A-Za-z0-9]{11}$/,
  uan: /^\d{12}$/,
  esiId: /^\d{10}$/,
  pan: /^[A-Za-z0-9]{10}$/,
  aadhaar: /^\d{12}$/,
};
const identityValidationMessages: Record<string, string> = {
  ifsc: "IFSC code must be exactly 11 alphanumeric characters.",
  uan: "UAN must be exactly 12 digits.",
  esiId: "ESI number must be exactly 10 digits.",
  pan: "PAN number must be exactly 10 alphanumeric characters.",
  aadhaar: "Aadhaar number must be exactly 12 digits.",
};
const requiredFields = new Set([
  "company",
  "name",
  "code",
  "joining",
  "basic",
  "hra",
  "allowance",
  "epf",
  "esi",
  "pt",
  "tds",
  "absence",
  "leave",
]);

const defaults: PayrollDraft = {
  company: "Yatzar Creations Pvt. Ltd.",
  cin: "DEMO-CIN",
  signatory: "Payroll Administrator",
  absence: "0",
  leave: "0",
  basic: "0",
  hra: "0",
  allowance: "0",
  epf: "0",
  esi: "0",
  pt: "0",
  tds: "0",
};

const samples: Record<string, PayrollDraft> = {
  ananya: {
    name: "Ananya Raman",
    code: "EMP-0001",
    designation: "Software Engineer",
    joining: "2025-06-17",
    dob: "1997-09-08",
    bank: "Sample Bank",
    branch: "Coimbatore Main",
    ifsc: "DEMO0000123",
    account: "DEMO4812",
    uan: "DEMO2031",
    esiId: "",
    pan: "DEMO700P",
    aadhaar: "DEMO3648",
    basic: "30000",
    hra: "15000",
    allowance: "10000",
    epf: "1800",
    pt: "200",
    tds: "1500",
  },
  kavin: {
    name: "Kavin Selvan",
    code: "EMP-0002",
    designation: "Operations Associate",
    joining: "2026-11-06",
    dob: "1999-04-12",
    bank: "Sample Bank",
    branch: "Peelamedu",
    ifsc: "DEMO0000456",
    account: "DEMO2819",
    uan: "DEMO4480",
    esiId: "DEMO1734",
    pan: "DEMO911K",
    aadhaar: "DEMO6083",
    basic: "14000",
    hra: "5000",
    allowance: "3000",
    epf: "1400",
    esi: "125",
    pt: "100",
  },
  custom: {},
};

const demoAttendance: Record<string, PayrollDraft> = {
  "ananya|2026-11": { absence: "0.5", leave: "1" },
  "kavin|2026-11": { absence: "0", leave: "0.5" },
};

const amountFormat = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const dayFormat = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 2,
});
const dateFormat = new Intl.DateTimeFormat("en-IN", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const monthFormat = new Intl.DateTimeFormat("en-IN", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

const inputClass =
  "h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-800 outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-500/15 dark:border-gray-700 dark:bg-gray-900 dark:text-white";

function createDraft(employee: string, month: string): PayrollDraft {
  return {
    ...defaults,
    ...samples[employee],
    ...demoAttendance[`${employee}|${month}`],
  };
}

function payrollDraftFromApi(data: PayrollEmployeeMonth): PayrollDraft {
  const { employee, profile, attendance } = data;
  return {
    ...defaults,
    company: profile.company,
    cin: profile.cin,
    signatory: profile.signatory,
    signature: profile.signature ?? "",
    basic: String(profile.basic),
    hra: String(profile.hra),
    allowance: String(profile.allowance),
    epf: String(profile.epf),
    esi: String(profile.esi),
    pt: String(profile.pt),
    tds: String(profile.tds),
    name: employee.employee_name,
    code: employee.employee_code,
    joining: employee.date_of_joining ?? "",
    dob: employee.date_of_birth ?? "",
    designation: employee.designation ?? "",
    bank: employee.bank_name ?? "",
    ifsc: employee.ifsc_code ?? "",
    account: employee.account_number ?? "",
    pan: employee.pan_number ?? "",
    aadhaar: employee.aadhar_number ?? "",
    uan: employee.uan_number ?? "",
    absence: String(attendance.absent_days),
    leave: String(attendance.leave_days),
  };
}

function payrollDays(
  month: string,
  joining: string,
  absence: string,
  leave: string,
) {
  if (!month) return { total: 0, eligible: 0, loss: 0, earned: 0 };
  const [year, monthNumber] = month.split("-").map(Number);
  const total = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const first = `${month}-01`;
  const last = `${month}-${total}`;
  let eligible = total;
  if (joining > last) eligible = 0;
  else if (joining >= first) {
    eligible = total - Number(joining.slice(-2)) + 1;
  }
  const loss =
    Math.round((Number(absence || 0) + Number(leave || 0)) * 100) / 100;
  return {
    total,
    eligible,
    loss,
    earned: Math.round((eligible - loss) * 100) / 100,
  };
}

function amountInPaise(value: string) {
  return Math.round(Number(value || 0) * 100);
}

function formatDate(value: string) {
  return value
    ? dateFormat.format(new Date(`${value}T00:00:00Z`))
    : "—";
}

function formatMonth(value: string) {
  return value
    ? monthFormat.format(new Date(`${value}-01T00:00:00Z`))
    : "Select a month";
}

function maskIdentifier(value: string) {
  const characters = value.replace(/[\s-]/g, "");
  return characters.length > 4
    ? `•••• ${characters.slice(-4)}`
    : "••••";
}

const units = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
];
const tens = [
  "",
  "",
  "twenty",
  "thirty",
  "forty",
  "fifty",
  "sixty",
  "seventy",
  "eighty",
  "ninety",
];
const scales = [
  [10000000, "crore"],
  [100000, "lakh"],
  [1000, "thousand"],
  [100, "hundred"],
] as const;

function numberWords(value: number): string {
  if (value < 20) return units[value];
  if (value < 100) {
    return (
      tens[Math.floor(value / 10)] +
      (value % 10 ? `-${units[value % 10]}` : "")
    );
  }
  const [divisor, label] = scales.find(([size]) => value >= size)!;
  return `${numberWords(Math.floor(value / divisor))} ${label}${value % divisor ? ` ${numberWords(value % divisor)}` : ""}`;
}

function payWords(paise: number) {
  const absolute = Math.abs(paise);
  const rupees = Math.floor(absolute / 100);
  const change = absolute % 100;
  const rupeeWords = `${numberWords(rupees)} ${rupees === 1 ? "rupee" : "rupees"}`;
  const paiseWords = change
    ? `${numberWords(change)} ${change === 1 ? "paisa" : "paise"}`
    : "";
  const amountWords =
    rupees && change
      ? `${rupeeWords} and ${paiseWords}`
      : paiseWords || rupeeWords;
  const words = `${paise < 0 ? "minus " : ""}${amountWords} only`;
  return words[0].toUpperCase() + words.slice(1);
}

function validAmount(value: string) {
  const number = Number(value);
  return value.trim() !== "" && Number.isFinite(number) && number >= 0 && number <= 999999999.99;
}

function validDate(value: string) {
  return /^(\d{4})-(\d{2})-(\d{2})$/.test(value);
}

function printPayslip() {
  const article = document.querySelector<HTMLElement>(
    ".payroll-print-area article",
  );
  const style = document.querySelector<HTMLElement>(
    "[data-payroll-style]",
  )?.textContent;
  if (!article || !style) {
    window.print();
    return;
  }

  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.position = "fixed";
  frame.style.width = "0";
  frame.style.height = "0";
  frame.style.border = "0";
  frame.style.visibility = "hidden";
  document.body.append(frame);
  frame.onload = () => {
    const printWindow = frame.contentWindow;
    if (!printWindow) {
      frame.remove();
      return;
    }
    printWindow.focus();
    printWindow.print();
    window.setTimeout(() => frame.remove(), 1000);
  };
  frame.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><style>${style}</style></head><body class="payroll-print-frame">${article.outerHTML}</body></html>`;
}

function previewValue(
  draft: PayrollDraft,
  key: string,
  maskIdentifiers: boolean,
) {
  const value = draft[key]?.trim();
  if (!value) return "—";
  if (maskIdentifiers && sensitiveFields.has(key)) return maskIdentifier(value);
  return value;
}

export default function Payroll() {
  const [employee, setEmployee] = useState("");
  const [employees, setEmployees] = useState<PayrollEmployee[]>([]);
  const [month, setMonth] = useState("2026-11");
  const [tab, setTab] = useState<PayrollTab>("attendance");
  const [maskIdentifiers, setMaskIdentifiers] = useState(true);
  const [signatureError, setSignatureError] = useState("");
  const [loadError, setLoadError] = useState("");
  const draftsRef = useRef(new Map<string, PayrollDraft>());
  const activeKey = `${employee}|${month}`;
  const [draft, setDraft] = useState<PayrollDraft>(() =>
    createDraft(employee, month),
  );

  useEffect(() => {
    let active = true;
    listPayrollEmployees()
      .then((data) => {
        if (!active) return;
        setEmployees(data);
        setEmployee((current) => current || data[0]?.id || "");
      })
      .catch((reason: unknown) => {
        if (active) {
          setLoadError(
            reason instanceof Error
              ? reason.message
              : "Unable to load payroll employees.",
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (!employee || !month) return;
    getPayrollEmployeeMonth(employee, month)
      .then((data) => {
        if (!active) return;
        const next = payrollDraftFromApi(data);
        draftsRef.current.set(activeKey, next);
        setDraft(next);
        setSignatureError("");
      })
      .catch((reason: unknown) => {
        if (!active) return;
        setLoadError(
          reason instanceof Error
            ? reason.message
            : "Unable to load the selected employee payroll.",
        );
      });
    return () => {
      active = false;
    };
  }, [activeKey, employee, month]);

  const monthValid =
    /^\d{4}-\d{2}$/.test(month) &&
    month >= "1900-01" &&
    month <= "2199-12";
  const joiningValid = validDate(draft.joining ?? "");
  const days = payrollDays(
    monthValid ? month : "",
    joiningValid ? draft.joining : "",
    draft.absence,
    draft.leave,
  );
  const invalidAttendance = days.loss > days.eligible;
  const invalidFields = useMemo(() => {
    const invalid = new Set<string>();
    if (!monthValid) invalid.add("month");
    for (const key of requiredFields) {
      if (!draft[key]?.trim()) invalid.add(key);
    }
    for (const key of ["absence", "leave"]) {
      if (!validAmount(draft[key] ?? "") || Number(draft[key]) < 0) {
        invalid.add(key);
      }
    }
    for (const [key] of earningFields) {
      if (!validAmount(draft[key] ?? "")) invalid.add(key);
    }
    for (const [key] of deductionFields) {
      if (!validAmount(draft[key] ?? "")) invalid.add(key);
    }
    if (!joiningValid) invalid.add("joining");
    if (draft.dob && !validDate(draft.dob)) invalid.add("dob");
    for (const [key] of identityFields) {
      const value = draft[key]?.trim();
      const validator = identityValidators[key];
      if (value && validator && !validator.test(value)) invalid.add(key);
    }
    return invalid;
  }, [draft, joiningValid, monthValid]);
  const valid = invalidFields.size === 0 && !invalidAttendance;
  const identityErrorKey = identityFields.find(([key]) =>
    invalidFields.has(key),
  )?.[0];

  const updateDraft = (key: string, value: string) => {
    setDraft((current) => {
      const next = { ...current, [key]: value };
      draftsRef.current.set(activeKey, next);
      return next;
    });
  };

  const resetDraft = async () => {
    if (!window.confirm("Reset the current employee and month to their starting values?")) {
      return;
    }
    setLoadError("");
    try {
      const data = await getPayrollEmployeeMonth(employee, month);
      const next = payrollDraftFromApi(data);
      draftsRef.current.set(activeKey, next);
      setDraft(next);
      setSignatureError("");
    } catch (reason: unknown) {
      setLoadError(
        reason instanceof Error
          ? reason.message
          : "Unable to reset payroll draft.",
      );
    }
  };

  const handleSignature = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    setSignatureError("");
    if (!file) return;
    if (
      !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
      file.size > 2 * 1024 * 1024
    ) {
      setSignatureError("Choose a PNG, JPEG or WebP signature image under 2 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => updateDraft("signature", String(reader.result));
      image.onerror = () =>
        setSignatureError("The signature image could not be opened.");
      image.src = String(reader.result);
    };
    reader.onerror = () =>
      setSignatureError("The signature image could not be read.");
    reader.readAsDataURL(file);
  };

  const removeSignature = () => {
    setDraft((current) => {
      const next = { ...current };
      delete next.signature;
      draftsRef.current.set(activeKey, next);
      return next;
    });
    setSignatureError("");
  };

  const earnings = earningFields.map(([key, label]) => {
    const actual = amountInPaise(draft[key]);
    const override = draft[`${key}Override`];
    const earned = override
      ? amountInPaise(override)
      : days.total
        ? Math.round(actual * Math.round(days.earned * 100) / (days.total * 100))
        : 0;
    return { label, actual, earned };
  });
  const deductions = deductionFields.map(([key, label]) => ({
    label,
    amount: amountInPaise(draft[key]),
  }));
  const actualTotal = earnings.reduce((sum, line) => sum + line.actual, 0);
  const gross = earnings.reduce((sum, line) => sum + line.earned, 0);
  const deductionTotal = deductions.reduce((sum, line) => sum + line.amount, 0);
  const net = gross - deductionTotal;
  const money = (value: number) =>
    valid ? amountFormat.format(value / 100) : "—";

  const handlePrint = async () => {
    if (!valid || !employee) return;
    setLoadError("");
    try {
      await savePayrollProfile(employee, {
        company: draft.company,
        cin: draft.cin,
        signatory: draft.signatory,
        signature: draft.signature || null,
        basic: Number(draft.basic),
        hra: Number(draft.hra),
        allowance: Number(draft.allowance),
        epf: Number(draft.epf),
        esi: Number(draft.esi),
        pt: Number(draft.pt),
        tds: Number(draft.tds),
      });
      await savePayrollRun(employee, {
        payroll_month: month,
        gross_pay: gross / 100,
        total_deductions: deductionTotal / 100,
        net_pay: net / 100,
        details: {
          ...draft,
          days_in_month: days.total,
          eligible_days: days.eligible,
          earned_days: days.earned,
          loss_of_pay_days: days.loss,
        },
      });
      printPayslip();
    } catch (reason: unknown) {
      setLoadError(
        reason instanceof Error
          ? reason.message
          : "Unable to save payroll run.",
      );
    }
  };

  const tabLabels: Array<{ id: PayrollTab; label: string }> = [
    { id: "attendance", label: "Attendance" },
    { id: "pay", label: "Pay components" },
    { id: "details", label: "Employee details" },
  ];
  const tabIndex = tabLabels.findIndex((item) => item.id === tab);

  return (
    <>
      <PageMeta
        title="Payroll | Yatzar Operations"
        description="Generate and print employee payslips"
      />
      <div className="payroll-page">
        <div className="payroll-page-head">
          <div>
            <p className="payroll-eyebrow">
              Payroll
            </p>
            <h1>
              Payslip generator
            </h1>
            <p className="payroll-subtitle">
              Edit employee pay and attendance, then print the reviewed payslip.
            </p>
          </div>
          <div className="payroll-actions">
            <button
              type="button"
              onClick={() => void resetDraft()}
              className="payroll-btn"
            >
              Reset draft
            </button>
            <button
              type="button"
              disabled={!valid}
              onClick={() => void handlePrint()}
              className="payroll-btn payroll-btn-primary"
            >
              Print / Save PDF
            </button>
          </div>
        </div>

        <div className="payroll-layout">
          <section className="payroll-card payroll-editor">
            <div className="payroll-card-head">
              <h2>
                Payslip setup
              </h2>
              <span className="payroll-pill">
                Sample data
              </span>
            </div>
            <div className="payroll-scope">
              <label className="text-xs font-medium text-gray-700 dark:text-gray-300">
                Employee
                <select
                  value={employee}
                  onChange={(event) => setEmployee(event.target.value)}
                  className={`${inputClass} mt-1`}
                >
                  {employees.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.employee_name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-medium text-gray-700 dark:text-gray-300">
                Payroll month
                <input
                  type="month"
                  min="1900-01"
                  max="2199-12"
                  value={month}
                  onChange={(event) => setMonth(event.target.value)}
                  className={`${inputClass} mt-1`}
                />
              </label>
            </div>

            <div
              className="payroll-tabs"
              role="tablist"
              aria-label="Payslip setup sections"
            >
              {tabLabels.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === item.id}
                  onClick={() => setTab(item.id)}
                  className={`payroll-tab ${
                    tab === item.id
                      ? "payroll-tab-active"
                      : ""
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {tab === "attendance" ? (
              <div className="payroll-panel">
                <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
                  Attendance for the pay period
                </h3>
                <div className="payroll-grid">
                  {[
                    ["month-days", "Days in month", dayFormat.format(days.total)],
                    ["earned-days", "Earned days", dayFormat.format(days.earned)],
                    ["absence", "Unpaid absence (days)", draft.absence],
                    ["leave", "Unpaid leave (days)", draft.leave],
                    ["lop", "Loss of pay (days)", dayFormat.format(days.loss)],
                    ["eligible-days", "Eligible days", dayFormat.format(days.eligible)],
                  ].map(([key, label, value]) => (
                    <label key={key} className="text-xs font-medium text-gray-700 dark:text-gray-300">
                      {label}
                      <input
                        type={key === "absence" || key === "leave" ? "number" : "text"}
                        min={key === "absence" || key === "leave" ? 0 : undefined}
                        step={key === "absence" || key === "leave" ? 0.01 : undefined}
                        readOnly={key !== "absence" && key !== "leave"}
                        value={value}
                        onChange={(event) => updateDraft(key, event.target.value)}
                        className={`${inputClass} mt-1 ${key !== "absence" && key !== "leave" ? "bg-gray-50 dark:bg-gray-800" : ""}`}
                      />
                    </label>
                  ))}
                </div>
                <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
                  Count each unpaid day once. Paid leave stays in earned days. Days before joining are excluded.
                </p>
              </div>
            ) : tab === "pay" ? (
              <div className="payroll-panel">
                <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
                  Earnings (₹)
                </h3>
                <div className="payroll-pay-table mt-3 overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-gray-500 dark:text-gray-400">
                        <th className="pb-2">Particulars</th>
                        <th className="pb-2">Actual</th>
                        <th className="pb-2">Earned override</th>
                      </tr>
                    </thead>
                    <tbody>
                      {earningFields.map(([key, label]) => (
                        <tr key={key}>
                          <th scope="row" className="py-1 pr-2 text-left font-medium text-gray-700 dark:text-gray-300">
                            {label}
                          </th>
                          <td className="p-1">
                            <input
                              type="number"
                              min={0}
                              max={999999999.99}
                              step={0.01}
                              value={draft[key]}
                              onChange={(event) => updateDraft(key, event.target.value)}
                              className={inputClass}
                            />
                          </td>
                          <td className="p-1">
                            <input
                              type="number"
                              min={0}
                              max={999999999.99}
                              step={0.01}
                              placeholder="Auto"
                              value={draft[`${key}Override`] ?? ""}
                              onChange={(event) =>
                                updateDraft(`${key}Override`, event.target.value)
                              }
                              className={inputClass}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                  Leave an override blank to use Actual × Earned days ÷ Days in month.
                </p>
                <div className="mt-5 border-t border-gray-200 pt-4 dark:border-gray-800">
                  <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
                    Deductions (₹)
                  </h3>
                  <div className="payroll-details-grid mt-3 grid gap-3 sm:grid-cols-2">
                    {deductionFields.map(([key, label]) => (
                      <label key={key} className="text-xs font-medium text-gray-700 dark:text-gray-300">
                        {label}
                        <input
                          type="number"
                          min={0}
                          max={999999999.99}
                          step={0.01}
                          value={draft[key]}
                          onChange={(event) => updateDraft(key, event.target.value)}
                          className={`${inputClass} mt-1`}
                        />
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="payroll-panel">
                <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
                  Employee and company
                </h3>
                <div className="payroll-details-grid mt-3 grid gap-3 sm:grid-cols-2">
                  {employeeFields.map(([key, label, type]) => (
                    <label key={key} className="text-xs font-medium text-gray-700 dark:text-gray-300">
                      {label}
                      <input
                        type={type}
                        min={type === "date" ? "1900-01-01" : undefined}
                        max={type === "date" ? "2199-12-31" : undefined}
                        value={draft[key] ?? ""}
                        onChange={(event) => updateDraft(key, event.target.value)}
                        className={`${inputClass} mt-1`}
                      />
                    </label>
                  ))}
                </div>
                <div className="mt-5 border-t border-gray-200 pt-4 dark:border-gray-800">
                  <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
                    Bank and statutory details
                  </h3>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {identityFields.map(([key, label]) => (
                      <label key={key} className="text-xs font-medium text-gray-700 dark:text-gray-300">
                        {label}
                        <input
                          value={draft[key] ?? ""}
                          onChange={(event) => updateDraft(key, event.target.value)}
                          pattern={
                            identityValidators[key]?.source
                          }
                          maxLength={
                            key === "ifsc"
                              ? 11
                              : key === "pan"
                                ? 10
                              : key === "uan" || key === "aadhaar"
                                ? 12
                                : key === "esiId"
                                  ? 10
                                  : undefined
                          }
                          inputMode={
                            key === "uan" || key === "esiId" || key === "aadhaar"
                              ? "numeric"
                              : undefined
                          }
                          aria-invalid={invalidFields.has(key)}
                          className={`${inputClass} mt-1`}
                        />
                      </label>
                    ))}
                  </div>
                </div>
                <div className="mt-5 border-t border-gray-200 pt-4 dark:border-gray-800">
                  <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
                    Authorised signatory
                  </h3>
                  <label className="mt-3 block text-xs font-medium text-gray-700 dark:text-gray-300">
                    Signatory name
                    <input
                      value={draft.signatory ?? ""}
                      onChange={(event) => updateDraft("signatory", event.target.value)}
                      className={`${inputClass} mt-1`}
                    />
                  </label>
                  <label className="mt-3 flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-gray-300 px-3 py-3 text-xs font-medium text-gray-600 dark:border-gray-700 dark:text-gray-300">
                    <Upload size={15} />
                    Upload signature image
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleSignature}
                      className="sr-only"
                    />
                  </label>
                  {signatureError && (
                    <p role="alert" className="mt-2 text-xs text-error-600">
                      {signatureError}
                    </p>
                  )}
                  {draft.signature && (
                    <button
                      type="button"
                      onClick={removeSignature}
                      className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-error-600"
                    >
                      <X size={13} />
                      Remove signature
                    </button>
                  )}
                </div>
              </div>
            )}

            <p className="payroll-info">
              Live preview updates as you edit. Payroll setup is saved when you print.
            </p>
            {!valid && (
              <p role="status" className="mx-5 mb-4 rounded-lg bg-error-50 px-3 py-2 text-xs text-error-700 dark:bg-error-500/10 dark:text-error-300">
                {identityErrorKey
                  ? identityValidationMessages[identityErrorKey]
                  : invalidAttendance
                    ? "Unpaid absence and leave together must fit within eligible days."
                    : "Review missing or invalid fields in the setup tabs before printing."}
              </p>
            )}
            {loadError && (
              <p role="alert" className="mx-5 mb-4 rounded-lg bg-error-50 px-3 py-2 text-xs text-error-700 dark:bg-error-500/10 dark:text-error-300">
                {loadError}
              </p>
            )}
            <div className="payroll-editor-foot">
              <span className="text-xs text-gray-500 dark:text-gray-400">
                Amounts in Indian rupees
              </span>
              {tabIndex < tabLabels.length - 1 && (
                <button
                  type="button"
                  onClick={() => setTab(tabLabels[tabIndex + 1].id)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 dark:text-brand-300"
                >
                  Next · {tabLabels[tabIndex + 1].label}
                </button>
              )}
            </div>
          </section>

          <section className="payroll-card payroll-preview payroll-print-area">
            <div className="payroll-card-head payroll-hide-print">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-gray-900 dark:text-white">
                  Payslip preview
                </h2>
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${valid ? "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-300" : "bg-error-50 text-error-700"}`}>
                  {valid ? "Live" : "Needs review"}
                </span>
              </div>
              <label className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                <input
                  type="checkbox"
                  checked={maskIdentifiers}
                  onChange={(event) => setMaskIdentifiers(event.target.checked)}
                />
                Mask identifiers
              </label>
            </div>
            <div className="payroll-preview-body bg-gray-100 p-4 dark:bg-gray-900">
              <article className="payslip-document mx-auto max-w-3xl border-t-4 border-brand-500 bg-white p-5 text-gray-800 shadow-sm">
                <header className="payslip-header flex items-start justify-between gap-4 border-b border-gray-200 pb-4">
                  <div className="flex items-center gap-3">
                    <span className="payslip-company-mark grid size-9 place-items-center rounded-lg bg-brand-50 font-bold text-brand-700">
                      Y
                    </span>
                    <div>
                      <h3 className="text-base font-semibold">
                        {draft.company?.trim() || "Company name"}
                      </h3>
                      <p className="text-xs text-gray-500">
                        CIN {draft.cin?.trim() || "—"}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <h3 className="text-sm font-semibold">Payslip</h3>
                    <p className="text-xs text-gray-500">{formatMonth(month)}</p>
                  </div>
                </header>

                <dl className="payslip-meta mt-4 grid gap-3 sm:grid-cols-3">
                  {[...employeeFields.slice(2), ...identityFields].map(([key, label]) => (
                    <div key={key}>
                      <dt className="text-[10px] text-gray-500">{label}</dt>
                      <dd className="mt-0.5 text-xs font-semibold break-words">
                        {key === "joining" || key === "dob"
                          ? formatDate(draft[key] ?? "")
                          : previewValue(draft, key, maskIdentifiers)}
                      </dd>
                    </div>
                  ))}
                </dl>

                <dl className="payslip-days mt-4 grid grid-cols-3 rounded-lg bg-gray-50 p-3">
                  {[
                    ["Days in month", dayFormat.format(days.total)],
                    ["Earned days", valid ? dayFormat.format(days.earned) : "—"],
                    ["Loss of pay", dayFormat.format(days.loss)],
                  ].map(([label, value]) => (
                    <div key={label} className="border-r border-gray-200 px-3 first:pl-0 last:border-r-0">
                      <dt className="text-[10px] text-gray-500">{label}</dt>
                      <dd className="mt-1 text-xs font-semibold">{value}</dd>
                    </div>
                  ))}
                </dl>

                <div className="payslip-tables mt-4 grid gap-3 md:grid-cols-[1.15fr_.85fr]">
                  <section className="payslip-table overflow-hidden rounded-lg border border-gray-200">
                    <h3 className="bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-800">
                      Earnings (₹)
                    </h3>
                    <table className="w-full text-[11px]">
                      <thead>
                        <tr className="border-b border-gray-200 text-right text-gray-500">
                          <th className="p-2 text-left">Particulars</th>
                          <th className="p-2">Actual</th>
                          <th className="p-2">Earned</th>
                        </tr>
                      </thead>
                      <tbody>
                        {earnings.map((line) => (
                          <tr key={line.label} className="border-b border-gray-100">
                            <th scope="row" className="p-2 text-left font-medium">{line.label}</th>
                            <td className="p-2 text-right">{money(line.actual)}</td>
                            <td className="p-2 text-right">{money(line.earned)}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="bg-gray-50 font-semibold">
                        <tr>
                          <th scope="row" className="p-2 text-left">Total earnings</th>
                          <td className="p-2 text-right">{money(actualTotal)}</td>
                          <td className="p-2 text-right">{money(gross)}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </section>
                  <section className="payslip-table overflow-hidden rounded-lg border border-gray-200">
                    <h3 className="bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-800">
                      Deductions (₹)
                    </h3>
                    <table className="w-full text-[11px]">
                      <thead>
                        <tr className="border-b border-gray-200 text-right text-gray-500">
                          <th className="p-2 text-left">Particulars</th>
                          <th className="p-2">Actual</th>
                        </tr>
                      </thead>
                      <tbody>
                        {deductions.map((line) => (
                          <tr key={line.label} className="border-b border-gray-100">
                            <th scope="row" className="p-2 text-left font-medium">{line.label}</th>
                            <td className="p-2 text-right">{money(line.amount)}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="bg-gray-50 font-semibold">
                        <tr>
                          <th scope="row" className="p-2 text-left">Total deductions</th>
                          <td className="p-2 text-right">{money(deductionTotal)}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </section>
                </div>

                <div className="payslip-net mt-4 flex items-center justify-between gap-4 rounded-lg border border-brand-100 bg-brand-50 p-3">
                  <div>
                    <h3 className="text-xs font-semibold text-brand-800">Net pay</h3>
                    <p className="mt-1 text-[10px] text-brand-700">
                      {valid
                        ? payWords(net)
                        : "Resolve the setup fields to calculate net pay."}
                    </p>
                  </div>
                  <strong className="text-xl font-semibold text-brand-800">
                    {valid ? `${net < 0 ? "−" : ""}₹${money(Math.abs(net))}` : "—"}
                  </strong>
                </div>

                <footer className="payslip-footer mt-4 flex items-end justify-between gap-4 text-[10px] text-gray-500">
                  <span>Draft payslip</span>
                  <div className="text-right">
                    {draft.signature && (
                      <img
                        src={draft.signature}
                        alt="Authorised signatory"
                        className="ml-auto max-h-10 max-w-32 object-contain"
                      />
                    )}
                    <strong className="block text-xs text-gray-800">
                      {draft.signatory?.trim()}
                    </strong>
                    <span className="block border-t border-gray-300 pt-1">
                      Authorised signature
                    </span>
                  </div>
                </footer>
              </article>
            </div>
          </section>
        </div>
        <details className="payroll-research">
          <summary>Calculation basis and research</summary>
          <p>
            The prototype uses calendar days, excludes days before joining and prorates
            Basic, HRA and Other allowance. Earnings overrides and the four deduction
            amounts are editable.
          </p>
          <p>
            Frappe HR derives payable days from attendance or leave records. Zoho Payroll
            lets administrators adjust loss of pay, earnings and deductions for an
            individual employee before approving payroll.
          </p>
        </details>
      </div>

      <style data-payroll-style>{`
        .payroll-page {
          max-width: 1530px;
          margin: 0 auto;
          padding: 32px 32px 25px;
          color: #142235;
          font-family: "Segoe UI", Arial, sans-serif;
          font-size: 14px;
          line-height: 1.45;
        }
        .payroll-page-head {
          display: flex;
          align-items: flex-end;
          justify-content: space-between;
          gap: 16px;
          margin-bottom: 24px;
        }
        .payroll-eyebrow {
          color: #006b9c;
          font-size: 11px;
          font-weight: 750;
          letter-spacing: .13em;
          text-transform: uppercase;
        }
        .payroll-page h1 {
          margin: 5px 0 0;
          font-size: 34px;
          font-weight: 750;
          letter-spacing: -.035em;
          line-height: 1.2;
          color: #142235;
        }
        .payroll-subtitle {
          margin-top: 6px;
          color: #596b80;
        }
        .payroll-actions {
          display: flex;
          gap: 8px;
          flex-wrap: wrap;
        }
        .payroll-btn {
          min-height: 38px;
          border: 1px solid #e0e7ef;
          border-radius: 7px;
          padding: 9px 13px;
          background: #fff;
          color: #142235;
          font: inherit;
          font-weight: 650;
          white-space: nowrap;
          cursor: pointer;
        }
        .payroll-btn:hover {
          background: #f2f7fa;
        }
        .payroll-btn-primary {
          background: #007aad;
          border-color: #007aad;
          color: #fff;
        }
        .payroll-btn-primary:hover {
          background: #006a97;
        }
        .payroll-btn:disabled {
          opacity: .5;
          cursor: default;
        }
        .payroll-layout {
          display: grid;
          grid-template-columns: minmax(300px, .88fr) minmax(465px, 1.12fr);
          gap: 24px;
          align-items: start;
        }
        .payroll-card {
          min-width: 0;
          overflow: hidden;
          border: 1px solid #e0e7ef;
          border-radius: 13px;
          background: #fff;
          box-shadow: 0 2px 5px #16263908;
        }
        .payroll-card-head {
          min-height: 64px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 14px;
          padding: 15px 20px;
          border-bottom: 1px solid #e0e7ef;
        }
        .payroll-card-head h2 {
          margin: 0;
          font-size: 16px;
          font-weight: 750;
          letter-spacing: -.01em;
          color: #142235;
        }
        .payroll-pill {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          border-radius: 20px;
          padding: 4px 8px;
          background: #edf5fb;
          color: #285d7a;
          font-size: 11px;
          font-weight: 700;
          white-space: nowrap;
        }
        .payroll-scope {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 11px 12px;
          padding: 16px 20px;
        }
        .payroll-scope label,
        .payroll-panel label {
          display: grid;
          gap: 5px;
          color: #142235;
          font-size: 12px;
          font-weight: 650;
        }
        .payroll-page input,
        .payroll-page select {
          width: 100%;
          height: 36px;
          min-width: 0;
          min-height: 36px;
          border: 1px solid #d7e0ea;
          border-radius: 6px;
          padding: 7px 8px;
          background: #fff;
          color: #142235;
          font: inherit;
        }
        .payroll-page input:focus,
        .payroll-page select:focus {
          outline: 2px solid #91d7ef;
          outline-offset: 0;
          border-color: #62b8d9;
        }
        .payroll-page input[readonly] {
          background: #f3f6f9;
          color: #41566c;
        }
        .payroll-tabs {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 3px;
          padding: 0 13px;
          background: #f8fafc;
          border-block: 1px solid #e0e7ef;
        }
        .payroll-tab {
          width: 100%;
          display: flex;
          align-items: center;
          justify-content: center;
          border: 0;
          border-bottom: 2px solid transparent;
          padding: 11px 4px;
          background: transparent;
          color: #596b80;
          font: inherit;
          font-size: 12px;
          font-weight: 700;
          text-align: center;
          cursor: pointer;
        }
        .payroll-tab-active {
          border-color: #0086bd;
          background: #edf8fe;
          color: #006893;
        }
        .payroll-panel {
          padding: 16px 20px 18px;
        }
        .payroll-panel h3 {
          margin: 0 0 9px;
          font-size: 13px;
          font-weight: 750;
          color: #142235;
        }
        .payroll-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 11px 12px;
        }
        .payroll-pay-table {
          width: 100%;
        }
        .payroll-pay-table table {
          table-layout: fixed;
        }
        .payroll-pay-table table th:first-child {
          width: 36%;
        }
        .payroll-pay-table table th:nth-child(2),
        .payroll-pay-table table th:nth-child(3) {
          width: 32%;
        }
        .payroll-details-grid {
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 11px 12px;
        }
        .payroll-panel p {
          margin-top: 8px;
          color: #596b80;
          font-size: 12px;
        }
        .payroll-info {
          margin: 0 20px 17px;
          padding: 9px 11px;
          border-radius: 7px;
          background: #ebf7fe;
          color: #20536f;
          font-size: 12px;
        }
        .payroll-info-error {
          color: #a42323;
          font-weight: 650;
        }
        .payroll-panel table {
          width: 100%;
          border-collapse: collapse;
          table-layout: fixed;
        }
        .payroll-panel table :is(td, th) {
          padding: 4px;
          text-align: left;
          font-size: 12px;
        }
        .payroll-panel table th:first-child,
        .payroll-panel table td:first-child {
          padding-left: 0;
        }
        .payroll-panel table th {
          color: #596b80;
        }
        .payroll-panel table input {
          height: 33px;
          min-height: 33px;
        }
        .payroll-editor-foot {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          padding: 12px 20px;
          border-top: 1px solid #e0e7ef;
        }
        .payroll-editor-foot span {
          color: #596b80;
          font-size: 12px;
        }
        .payroll-editor-foot button {
          border: 0;
          background: transparent;
          color: #006893;
          font: inherit;
          font-size: 12px;
          font-weight: 650;
          cursor: pointer;
        }
        .payroll-preview .payroll-card-head {
          min-height: 64px;
        }
        .payroll-preview .payroll-card-head h2 {
          display: inline;
        }
        .payroll-preview .payroll-card-head label {
          display: flex;
          align-items: center;
          gap: 6px;
          color: #596b80;
          font-size: 11px;
          white-space: nowrap;
        }
        .payroll-preview .payroll-card-head input {
          width: 14px;
          min-height: 0;
          accent-color: #007aad;
        }
        .payroll-preview .payroll-card-head span {
          border-radius: 20px;
          padding: 4px 8px;
          background: #e6f7ef;
          color: #176145;
          font-size: 11px;
          font-weight: 700;
        }
        .payroll-preview-body {
          padding: 16px;
          background: #edf2f7;
        }
        .payroll-research {
          margin-top: 19px;
          color: #596b80;
          font-size: 12px;
        }
        .payroll-research summary {
          width: fit-content;
          color: #36566d;
          font-weight: 650;
          cursor: pointer;
        }
        .payroll-research p {
          max-width: 85ch;
          margin-top: 7px;
        }
        @media (max-width: 1130px) {
          .payroll-layout {
            gap: 14px;
          }
          .payroll-page {
            padding-inline: 19px;
          }
        }
        @media (max-width: 790px) {
          .payroll-layout {
            grid-template-columns: 1fr;
          }
          .payroll-page {
            padding: 21px 14px;
          }
          .payroll-page-head {
            align-items: flex-start;
            flex-direction: column;
          }
          .payroll-preview-body {
            padding: 10px;
          }
        }
        @media (max-width: 440px) {
          .payroll-scope,
          .payroll-grid {
            gap: 9px;
          }
          .payroll-panel,
          .payroll-scope,
          .payroll-card-head,
          .payroll-editor-foot {
            padding-inline: 12px;
          }
        }
        .payslip-document {
          box-sizing: border-box;
          color: #172a3b;
          background: #fff;
          font-family: "Segoe UI", Arial, sans-serif;
          font-size: 14px;
          line-height: 1.45;
          border: 1px solid #dae4ed;
          border-top: 4px solid #0082b0;
          border-radius: 7px;
          padding: 17px 18px 13px;
          box-shadow: 0 2px 5px #16263908;
        }
        .payslip-document h3,
        .payslip-document p,
        .payslip-document dl,
        .payslip-document dt,
        .payslip-document dd {
          margin: 0;
        }
        .payslip-header {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 12px;
          padding-bottom: 13px;
          border-color: #e0e7ef;
        }
        .payslip-header > div:first-child {
          display: flex;
          align-items: center;
          gap: 9px;
          min-width: 0;
        }
        .payslip-header h3 {
          font-size: 16px;
          line-height: 1.2;
          font-weight: 750;
        }
        .payslip-header p {
          margin-top: 4px;
          color: #596b80;
          font-size: 10px;
        }
        .payslip-header > div:last-child {
          text-align: right;
          flex: none;
        }
        .payslip-header > div:last-child h3 {
          font-size: 14px;
        }
        .payslip-company-mark {
          width: 30px;
          height: 30px;
          display: grid;
          place-items: center;
          flex: none;
          background: #e3f5fd;
          color: #00678f;
        }
        .payslip-meta {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 7px 9px;
          margin-top: 11px;
        }
        .payslip-meta dt {
          font-size: 9px;
          color: #506478;
        }
        .payslip-meta dd {
          font-size: 11px;
          margin-top: 1px;
          font-weight: 650;
        }
        .payslip-days {
          display: grid;
          margin-top: 12px;
          padding: 7px 9px;
          background: #f0f6fb;
          border-radius: 5px;
        }
        .payslip-days > div {
          padding-left: 11px;
          border-right: 1px solid #dae6ef;
        }
        .payslip-days > div:first-child {
          padding-left: 0;
        }
        .payslip-days > div:last-child {
          border-right: 0;
        }
        .payslip-days dt {
          font-size: 9px;
          color: #506478;
        }
        .payslip-days dd {
          margin-top: 1px;
          font-size: 11px;
          font-weight: 650;
        }
        .payslip-tables {
          display: grid;
          grid-template-columns: 1.15fr .85fr;
          gap: 9px;
          margin-top: 10px;
        }
        .payslip-table {
          border: 1px solid #dfe8f0;
          border-radius: 5px;
        }
        .payslip-table h3 {
          background: #eaf5fc;
          color: #165474;
          font-size: 11px;
          padding: 5px 6px;
        }
        .payslip-table table {
          width: 100%;
          border-collapse: collapse;
          font-size: 10px;
        }
        .payslip-table th,
        .payslip-table td {
          padding: 4px 5px;
          border-top: 1px solid #e6edf3;
        }
        .payslip-table tfoot {
          background: #f0f5fa;
        }
        .payslip-table th,
        .payslip-table td {
          text-align: right;
        }
        .payslip-table th:first-child,
        .payslip-table td:first-child {
          text-align: left;
        }
        .payslip-table th {
          color: #506478;
          font-weight: 650;
        }
        .payslip-net {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          margin-top: 10px;
          padding: 8px 10px;
          background: #e8f6fc;
          border: 1px solid #d7edf7;
          border-radius: 6px;
        }
        .payslip-net strong {
          font-size: 20px;
          color: #075c83;
        }
        .payslip-net h3 {
          font-size: 11px;
          color: #155474;
        }
        .payslip-net p {
          margin-top: 2px;
          color: #35596d;
          font-size: 10px;
        }
        .payslip-footer {
          display: flex;
          align-items: flex-end;
          justify-content: space-between;
          gap: 12px;
          margin-top: 10px;
          font-size: 9px;
        }
        .payslip-footer strong {
          font-size: 11px;
        }
        @media (max-width: 440px) {
          .payroll-preview-body {
            padding: 10px;
          }
          .payslip-document {
            padding: 10px;
          }
          .payslip-meta {
            gap: 7px 6px;
          }
          .payslip-tables {
            grid-template-columns: 1fr;
          }
        }
        @page {
          size: A4;
          margin: 12mm;
        }
        @media print {
          * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          html,
          body {
            width: 100%;
            margin: 0 !important;
            background: white !important;
          }
          body * { visibility: hidden !important; }
          body.payroll-print-frame * {
            visibility: visible !important;
          }
          body.payroll-print-frame {
            width: 100%;
            margin: 0 !important;
            background: #fff !important;
            color: #172a3b !important;
            font: 14px/1.45 "Segoe UI", Arial, sans-serif !important;
          }
          .payroll-print-area,
          .payroll-print-area * { visibility: visible !important; }
          .payroll-print-area {
            position: absolute !important;
            inset: 0 auto auto 0 !important;
            width: 100% !important;
            border: 0 !important;
            background: white !important;
            overflow: visible !important;
            break-before: avoid !important;
            break-after: avoid !important;
          }
          .payroll-hide-print { display: none !important; }
          .payroll-print-area > div { padding: 0 !important; background: white !important; }
          .payroll-print-area article,
          .payslip-document {
            max-width: none !important;
            width: 100% !important;
            margin: 0 !important;
            border: 1px solid #dae4ed !important;
            border-top: 4px solid #0082b0 !important;
            border-radius: 7px !important;
            padding: 16px 18px 13px !important;
            box-shadow: none !important;
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
          .payslip-header {
            display: flex !important;
            align-items: flex-start !important;
            justify-content: space-between !important;
            gap: 12px !important;
            padding-bottom: 13px !important;
            border-color: #e0e7ef !important;
          }
          .payslip-company-mark {
            width: 30px !important;
            height: 30px !important;
            display: grid !important;
            place-items: center !important;
            flex: none !important;
            background: #e3f5fd !important;
            color: #00678f !important;
          }
          .payslip-meta {
            display: grid !important;
            grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
            gap: 7px 9px !important;
            margin-top: 11px !important;
          }
          .payslip-meta dt {
            font-size: 9px !important;
            color: #506478 !important;
          }
          .payslip-meta dd {
            font-size: 11px !important;
            margin-top: 1px !important;
          }
          .payslip-days {
            display: grid !important;
            margin-top: 12px !important;
            padding: 7px 9px !important;
            background: #f0f6fb !important;
            border-radius: 5px !important;
          }
          .payslip-days > div {
            padding-left: 11px !important;
            border-right: 1px solid #dae6ef !important;
          }
          .payslip-days > div:first-child {
            padding-left: 0 !important;
          }
          .payslip-days > div:last-child {
            border-right: 0 !important;
          }
          .payslip-tables {
            display: grid !important;
            grid-template-columns: 1.15fr .85fr !important;
            gap: 9px !important;
            margin-top: 10px !important;
          }
          .payslip-table {
            border: 1px solid #dfe8f0 !important;
            border-radius: 5px !important;
          }
          .payslip-table h3 {
            background: #eaf5fc !important;
            color: #165474 !important;
            font-size: 11px !important;
            padding: 5px 6px !important;
          }
          .payslip-table table {
            font-size: 10px !important;
          }
          .payslip-table th,
          .payslip-table td {
            padding: 4px 5px !important;
            border-top: 1px solid #e6edf3 !important;
          }
          .payslip-table tfoot {
            background: #f0f5fa !important;
          }
          .payslip-net {
            display: flex !important;
            align-items: center !important;
            justify-content: space-between !important;
            gap: 10px !important;
            margin-top: 10px !important;
            padding: 8px 10px !important;
            background: #e8f6fc !important;
            border: 1px solid #d7edf7 !important;
            border-radius: 6px !important;
          }
          .payslip-net strong {
            font-size: 20px !important;
            color: #075c83 !important;
          }
          .payslip-footer {
            display: flex !important;
            align-items: flex-end !important;
            justify-content: space-between !important;
            gap: 12px !important;
            margin-top: 10px !important;
            font-size: 9px !important;
          }
        }
      `}</style>
    </>
  );
}
