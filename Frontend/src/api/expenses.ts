import { API_BASE, getAuthToken, request, setAuthToken } from "@/api/client";

export type ExpenseStatus = "pending" | "approved" | "rejected" | "paid";

export type ExpenseAttachment = {
  id: string;
  name: string;
  content_type: string;
  size: number;
};

export type Expense = {
  id: string;
  request_code: string;
  employee_id: string;
  employee_code: string;
  employee_name: string;
  expense_date: string;
  category: string;
  other_category: string | null;
  amount: number;
  remarks: string;
  status: ExpenseStatus;
  review_note: string | null;
  reviewed_at: string | null;
  payment_date: string | null;
  payment_reference: string | null;
  created_at: string;
  attachments: ExpenseAttachment[];
};

export type ExpenseCreate = {
  expense_date: string;
  category: string;
  other_category?: string;
  amount: number;
  remarks: string;
};

export async function listExpenses(): Promise<Expense[]> {
  return request<Expense[]>("/expenses");
}

export async function createExpenses(expenses: ExpenseCreate[]): Promise<Expense[]> {
  return request<Expense[]>("/expenses", {
    method: "POST",
    body: JSON.stringify({ expenses }),
  });
}

export async function uploadExpenseAttachment(
  expenseId: string,
  file: File,
): Promise<ExpenseAttachment> {
  const form = new FormData();
  form.append("file", file);
  return request<ExpenseAttachment>(
    `/expenses/${encodeURIComponent(expenseId)}/attachments`,
    { method: "POST", body: form },
  );
}

export async function reviewExpense(
  expenseId: string,
  status: "approved" | "rejected",
  reviewNote?: string,
): Promise<Expense> {
  return request<Expense>(`/expenses/${encodeURIComponent(expenseId)}/review`, {
    method: "PATCH",
    body: JSON.stringify({ status, review_note: reviewNote }),
  });
}

export async function recordExpensePayment(
  expenseId: string,
  paymentDate: string,
  paymentReference?: string,
): Promise<Expense> {
  return request<Expense>(`/expenses/${encodeURIComponent(expenseId)}/payment`, {
    method: "PATCH",
    body: JSON.stringify({
      payment_date: paymentDate,
      payment_reference: paymentReference || null,
    }),
  });
}

export async function downloadExpenseAttachment(
  expenseId: string,
  attachmentId: string,
): Promise<Blob> {
  const token = getAuthToken();
  const headers = new Headers();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(
    `${API_BASE}/expenses/${encodeURIComponent(expenseId)}/attachments/${encodeURIComponent(attachmentId)}`,
    { credentials: "include", headers },
  );
  const renewedToken = response.headers.get("X-Session-Token");
  if (response.ok && renewedToken && token && getAuthToken() === token) {
    setAuthToken(renewedToken);
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null) as
      | { detail?: string; message?: string }
      | null;
    throw new Error(
      body?.detail ?? body?.message ?? `Unable to download receipt (${response.status}).`,
    );
  }
  return response.blob();
}
