import { useState } from "react";
import type { PayrollEmployee, PayrollProfile, PayrollRun } from "@/api/payroll";
import payslipLogo from "@/assets/payroll/payslip-logo.png";
import payslipSeal from "@/assets/payroll/payslip-seal.png";
import payslipSignature from "@/assets/payroll/payslip-signature.png";
import {
  type ComputedPaySummary,
  RUN_STATUS_META,
  formatMonthLabel,
} from "@/components/payroll/payrollMath";
import { rupeesInWords } from "@/utils/amountWords";
import "./payslip.css";

type PayslipPreviewSheetProps = {
  employee: PayrollEmployee;
  profile: PayrollProfile;
  payrollMonth: string;
  summary: ComputedPaySummary;
  run?: PayrollRun | null;
  statusOverride?: string;
  adminNote?: string;
};

const amount = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const issueDateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});

const componentLabels: Record<string, string> = {
  "house rent allowance (hra)": "HRA",
  "other allowance": "Other Allowance",
  "employee pf": "EPF",
  "professional tax": "PT",
  "income tax (tds)": "TDS",
};

function slipDate(value?: string | null) {
  return value ? value.slice(0, 10).split("-").reverse().join(".") : "—";
}

function DetailsTable({
  label,
  rows,
}: {
  label: string;
  rows: [string, string | number | null | undefined][];
}) {
  return (
    <table className="salary-slip-details" aria-label={label}>
      <tbody>
        {rows.map(([name, value]) => (
          <tr key={name}>
            <th scope="row">{name}</th>
            <td>{typeof value === "number" ? value : value?.trim() || "—"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function PayslipPreviewSheet({
  employee,
  profile,
  payrollMonth,
  summary,
  run,
  statusOverride,
  adminNote,
}: PayslipPreviewSheetProps) {
  const status = statusOverride ?? run?.status ?? "draft";
  const [issueDate] = useState(() => issueDateFormat.format(new Date()).replaceAll("/", "."));
  const isYatzar = /^yatzar creations (?:pvt\.? ltd\.?|private limited)$/i.test(
    profile.company.trim(),
  );
  const company = isYatzar ? "Yatzar Creations Private Limited" : profile.company;
  const cin = profile.cin || (isYatzar ? "U45309TZ2022PTC038512" : "");
  const signature = profile.signature;
  const signatureImage = signature && /^data:image\/(?:png|jpeg|webp);base64,/i.test(signature)
    ? signature
    : isYatzar ? payslipSignature : null;
  const earnings = summary.earnings.map(({ name, monthly, earned }) => ({
    name: componentLabels[name.toLowerCase()] ?? name,
    actual: amount.format(monthly),
    earned: amount.format(earned),
  }));
  if (summary.bonus !== 0) {
    earnings.push({ name: "Bonus", actual: "—", earned: amount.format(summary.bonus) });
  }
  if (summary.adjustment !== 0) {
    earnings.push({ name: "Adjustment", actual: "—", earned: amount.format(summary.adjustment) });
  }

  return (
    <div className="salary-slip-preview">
      <style media="print">{`@page { size: letter; margin: 0; }`}</style>
      <div className="salary-slip-scroll">
        <article className="payslip-print-sheet" aria-label="Salary Slip">
          <div className="salary-slip-heading">
            <img className="salary-slip-logo" src={payslipLogo} alt="Yatzar logo" />
            <div>
              <h2>{company}</h2>
              {cin && <p>(CIN: {cin})</p>}
            </div>
          </div>

          <div className="salary-slip-period">
            <h3>Salary Slip</h3>
            <div><strong>Period</strong><p>{formatMonthLabel(payrollMonth)}</p></div>
          </div>

          <div className="salary-slip-columns salary-slip-information">
            <DetailsTable
              label="Employee details"
              rows={[
                ["Employee Name", employee.employee_name],
                ["Employee Code", employee.employee_code],
                ["Date of Joining", slipDate(employee.date_of_joining)],
                ["Date of Birth", slipDate(employee.date_of_birth)],
                ["Designation", employee.designation],
                ["Days in Month", summary.daysInMonth],
                ["Earned Days", summary.payableDays],
                ["Loss of Pay", summary.lossDays],
              ]}
            />
            <DetailsTable
              label="Bank and statutory details"
              rows={[
                ["Bank Name", employee.bank_name],
                ["Branch Name", employee.bank_branch],
                ["IFSC Code", employee.ifsc_code],
                ["Account Number", employee.account_number],
                ["UAN Number", employee.uan_number],
                ["ESI Number", employee.esi_number],
                ["PAN Number", employee.pan_number],
                ["Aadhaar Number", employee.aadhar_number],
              ]}
            />
          </div>

          <div className="salary-slip-columns salary-slip-pay">
            <table className="salary-slip-line-items salary-slip-earnings" aria-label="Earning Details">
              <colgroup><col /><col /><col /></colgroup>
              <thead>
                <tr><th colSpan={3}>Earning Details</th></tr>
                <tr><th scope="col">Particulars</th><th scope="col">Actual</th><th scope="col">Earned</th></tr>
              </thead>
              <tbody>
                {earnings.map((row, index) => (
                  <tr key={`${row.name}-${index}`}>
                    <th scope="row">{row.name}</th>
                    <td>{row.actual}</td>
                    <td>{row.earned}</td>
                  </tr>
                ))}
              </tbody>
              <tbody className="salary-slip-total">
                <tr>
                  <th scope="row">Total Earning</th>
                  <td>{amount.format(summary.monthlyFixedTotal)}</td>
                  <td>{amount.format(summary.grossPay)}</td>
                </tr>
              </tbody>
            </table>

            <table className="salary-slip-line-items salary-slip-deductions" aria-label="Deduction Details">
              <thead>
                <tr><th colSpan={2}>Deduction Details</th></tr>
                <tr><th scope="col">Particulars</th><th scope="col">Amount</th></tr>
              </thead>
              <tbody>
                {summary.deductions.map(({ name, amount: deduction }, index) => (
                  <tr key={`${name}-${index}`}>
                    <th scope="row">{componentLabels[name.toLowerCase()] ?? name}</th>
                    <td>{amount.format(deduction)}</td>
                  </tr>
                ))}
              </tbody>
              <tbody className="salary-slip-total">
                <tr>
                  <th scope="row">Total Deduction</th>
                  <td>{amount.format(summary.totalDeductions)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <table className="salary-slip-net" aria-label="Net pay">
            <tbody>
              <tr><th scope="row">NET Pay</th><td>₹ {amount.format(summary.netPay)}</td></tr>
              <tr><th scope="row">NET Pay (in words)</th><td>{rupeesInWords(summary.netPay)}</td></tr>
            </tbody>
          </table>

          <div className="salary-slip-authorization">
            {isYatzar && (
              <img className="salary-slip-seal" src={payslipSeal} alt="Yatzar company seal" />
            )}
            <div className="salary-slip-signoff">
              <div>
                {signatureImage ? (
                  <img className="salary-slip-signature" src={signatureImage} alt={profile.signatory} />
                ) : (
                  <p>{signature || profile.signatory}</p>
                )}
                <strong>AUTHORIZED SIGNATURE</strong>
              </div>
              <div><p>{issueDate}</p><strong>DATE</strong></div>
            </div>
          </div>

          <footer className="salary-slip-footer">
            <p><em>For questions concerning this salary slip, please contact</em></p>
            <p>
              {company}
              {isYatzar && ", (+91) 88706 76664, sherly.jayanandaraj@yatzarcreations.com"}
            </p>
            {isYatzar && <p>yatzarcreations.com</p>}
          </footer>
        </article>
      </div>
      <div className="no-print mt-3 text-xs text-gray-500 dark:text-gray-400">
        {RUN_STATUS_META[status]?.label ?? status} · v{run?.version ?? 1}
        {run?.is_paid ? " · Payment Recorded" : ""}
      </div>
      {adminNote && (
        <div className="no-print mt-3 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200">
          Admin note: {adminNote}
        </div>
      )}
    </div>
  );
}
