import { request } from "@/api/client";
import type { AttendanceDaySummary } from "@/api/attendance";

export type PayrollRunStatus = "draft" | "reviewed" | "approved" | "published";

export type PayrollLineItem = {
  name: string;
  amount: number;
};

export type PayrollEmployee = {
  id: string;
  employee_code: string;
  employee_name: string;
  date_of_birth: string | null;
  date_of_joining: string | null;
  designation: string | null;
  department: string | null;
  work_location?: string | null;
  bank_name: string | null;
  bank_branch?: string | null;
  esi_number?: string | null;
  account_number: string | null;
  ifsc_code: string | null;
  pan_number: string | null;
  aadhar_number: string | null;
  uan_number: string | null;
};

export type PayrollSalaryHistoryItem = {
  effective_month: string;
  earnings: PayrollLineItem[];
  monthly_gross: number;
};

export type PayrollProfile = {
  company: string;
  cin: string;
  signatory: string;
  signature: string | null;
  basic: number;
  hra: number;
  allowance: number;
  epf: number;
  esi: number;
  pt: number;
  tds: number;
  effective_month?: string | null;
  salary_template?: string | null;
  earnings?: PayrollLineItem[];
  salary_history?: PayrollSalaryHistoryItem[];
};

export type PayrollAttendance = {
  days_in_month: number;
  eligible_days: number;
  earned_days: number;
  absent_days: number;
  leave_days: number;
  loss_of_pay_days: number;
  sick_document_loss_days?: number;
  leave_without_pay_days?: number;
  present_days: number;
  duty_days: number;
  holiday_days: number;
  weekend_days: number;
  pending_days: number;
  days?: AttendanceDaySummary[];
};

export type PayrollRunDetails = {
  earnings?: PayrollLineItem[];
  deductions?: PayrollLineItem[];
  bonus?: number;
  adjustment?: number;
  paid_leave_days?: number;
  unpaid_leave_days?: number;
  sick_document_loss_days?: number;
  leave_without_pay_days?: number;
  unpaid_absence_days?: number;
  attendance_absence_days?: number;
  note?: string;
  attendance_verified?: boolean;
  pay_verified?: boolean;
  prior_paid_version?: number;
  prior_paid_net?: number;
};

export type PayrollRun = {
  id: string;
  employee_id: string;
  payroll_month: string;
  status: PayrollRunStatus;
  version: number;
  gross_pay: number;
  total_deductions: number;
  net_pay: number;
  details: PayrollRunDetails;
  is_paid: boolean;
  paid_at: string | null;
  paid_note: string | null;
  updated_at: string | null;
};

export type PayrollEmployeeMonth = {
  employee: PayrollEmployee;
  profile: PayrollProfile;
  attendance: PayrollAttendance;
  run: PayrollRun | null;
};

export type PayrollPaymentItem = {
  run: PayrollRun;
  employee: PayrollEmployee;
  prior_paid_version: number | null;
  prior_paid_net: number | null;
};

export type PayrollRunPayload = {
  payroll_month: string;
  status: PayrollRunStatus;
  create_correction?: boolean;
  gross_pay: number;
  total_deductions: number;
  net_pay: number;
  details: PayrollRunDetails;
};

export function listMyPublishedPayslips() {
  return request<PayrollEmployeeMonth[]>("/payroll/my-payslips");
}

export function listPayrollEmployees() {
  return request<PayrollEmployee[]>("/payroll/employees");
}

export function getPayrollMonthOverview(payrollMonth: string) {
  return request<PayrollEmployeeMonth[]>(
    `/payroll/month?payroll_month=${encodeURIComponent(payrollMonth)}`,
  );
}

export function getPayrollEmployeeMonth(employeeId: string, payrollMonth: string) {
  return request<PayrollEmployeeMonth>(
    `/payroll/employees/${employeeId}/month?payroll_month=${encodeURIComponent(payrollMonth)}`,
  );
}

export function getPayrollProfile(employeeId: string) {
  return request<PayrollProfile>(
    `/payroll/employees/${employeeId}/profile`,
  );
}

export function savePayrollProfile(employeeId: string, payload: PayrollProfile) {
  return request<PayrollProfile>(
    `/payroll/employees/${employeeId}/profile`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    },
  );
}

export function savePayrollRun(employeeId: string, payload: PayrollRunPayload) {
  return request<PayrollRun>(
    `/payroll/employees/${employeeId}/runs`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}

export function discardPayrollDraft(runId: string) {
  return request<{ deleted_id: string }>(`/payroll/runs/${runId}`, {
    method: "DELETE",
  });
}

export function bulkUpdatePayrollStatus(
  payrollMonth: string,
  targetStatus: "approved" | "published",
) {
  return request<PayrollRun[]>("/payroll/runs/bulk-status", {
    method: "POST",
    body: JSON.stringify({
      payroll_month: payrollMonth,
      target_status: targetStatus,
    }),
  });
}

export function listPayrollPayments(payrollMonth: string) {
  return request<PayrollPaymentItem[]>(
    `/payroll/payments?payroll_month=${encodeURIComponent(payrollMonth)}`,
  );
}

export function recordPayrollPayment(runId: string, paidNote?: string | null) {
  return request<PayrollRun>(`/payroll/runs/${runId}/record-payment`, {
    method: "POST",
    body: JSON.stringify({
      paid_note: paidNote?.trim() || null,
    }),
  });
}
