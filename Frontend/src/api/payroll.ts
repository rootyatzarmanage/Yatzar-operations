import { request } from "@/api/client";

export type PayrollEmployee = {
  id: string;
  employee_code: string;
  employee_name: string;
  date_of_birth: string | null;
  date_of_joining: string | null;
  designation: string | null;
  department: string | null;
  bank_name: string | null;
  account_number: string | null;
  ifsc_code: string | null;
  pan_number: string | null;
  aadhar_number: string | null;
  uan_number: string | null;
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
};

export type PayrollAttendance = {
  days_in_month: number;
  eligible_days: number;
  earned_days: number;
  absent_days: number;
  leave_days: number;
  loss_of_pay_days: number;
  present_days: number;
  duty_days: number;
  holiday_days: number;
  weekend_days: number;
  pending_days: number;
};

export type PayrollEmployeeMonth = {
  employee: PayrollEmployee;
  profile: PayrollProfile;
  attendance: PayrollAttendance;
};

export type PayrollRunPayload = {
  payroll_month: string;
  gross_pay: number;
  total_deductions: number;
  net_pay: number;
  details: Record<string, unknown>;
};

export function listPayrollEmployees() {
  return request<PayrollEmployee[]>("/payroll/employees");
}

export function getPayrollEmployeeMonth(employeeId: string, payrollMonth: string) {
  return request<PayrollEmployeeMonth>(
    `/payroll/employees/${employeeId}/month?payroll_month=${encodeURIComponent(payrollMonth)}`,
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
  return request<{ id: string }>(
    `/payroll/employees/${employeeId}/runs`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}
