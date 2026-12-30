import { request } from "@/api/client";

export type EmployeeRecord = {
  id: string;
  user_id?: string | null;
  workspaces?: Array<{ id: string; name: string }>;
  status?: number;
  employee_code: string;
  employee_name: string | null;
  display_name?: string | null;
  photo?: string | null;
  username?: string | null;
  login_email?: string | null;
  employee_type: string | null;
  department: string | null;
  designation?: string | null;
  work_location: string | null;
  employment_status: string | null;
  email: string | null;
  [key: string]: unknown;
};

type EmployeeListResponse = {
  items: EmployeeRecord[];
  total: number;
  page: number;
  per_page: number;
};

export async function listEmployees(): Promise<EmployeeRecord[]> {
  const records: EmployeeRecord[] = [];
  let page = 1;
  const perPage = 100;

  while (true) {
    const response = await request<EmployeeListResponse>(
      `/employees?page=${page}&per_page=${perPage}`,
    );
    records.push(...response.items);
    if (records.length >= response.total || response.items.length === 0) {
      return records;
    }
    page += 1;
  }
}

export function getEmployee(id: string) {
  return request<EmployeeRecord>(
    `/employees?employee_id=${encodeURIComponent(id)}`,
  );
}

export type EmployeeTimelineEvent = {
  id: string;
  kind: "joined" | "designation_changed";
  date: string;
  designation: string | null;
  previous_designation: string | null;
};

export function getEmployeeTimeline(id: string, signal: AbortSignal) {
  return request<EmployeeTimelineEvent[]>(`/employees/${encodeURIComponent(id)}/timeline`, { signal });
}

export function createEmployee(payload: Record<string, unknown>) {
  return request<EmployeeRecord>("/employees", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function submitEmployeeRecord(
  details: Record<string, unknown>,
  documents: Record<string, File>,
  employeeId?: string,
) {
  const body = new FormData();
  body.append("details", JSON.stringify(details));
  if (employeeId) body.append("employee_id", employeeId);
  for (const [documentType, file] of Object.entries(documents)) {
    body.append(documentType.replaceAll("-", "_"), file);
  }
  return request<EmployeeRecord>("/employees/submit", { method: "POST", body });
}

export function uploadEmployeeFile(employeeId: string, fileType: string, file: File) {
  const body = new FormData();
  body.append("file", file);
  return request<{ path: string }>(`/employees/${employeeId}/files/${fileType}`, {
    method: "POST",
    body,
  });
}

export function saveEmployeeDraftAsEmployee(id: string, payload: Record<string, unknown>) {
  return request<EmployeeRecord>(`/employees/${id}/save`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function updateEmployee(id: string, payload: Record<string, unknown>) {
  return request<EmployeeRecord>(`/employees/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function deleteEmployee(id: string) {
  return request<{ deleted_id: string }>(`/employees/${id}`, {
    method: "DELETE",
  });
}
