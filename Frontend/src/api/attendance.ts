import { request, requestBlob } from "@/api/client";

export type LocationType = "office" | "site" | "client";
export type VerificationMode = "both" | "either" | "gps" | "ip";

export type AttendanceLocation = {
  id: string;
  name: string;
  location_type: LocationType;
  address: string | null;
  radius_meters: number;
  latitude: number | null;
  longitude: number | null;
  allowed_ips: string[];
  verification_mode: VerificationMode;
  is_default: boolean;
  created_at: string;
  updated_at: string;
};

export type PunchWindows = {
  morning_checkin_from: number;
  morning_checkin_until: number;
  afternoon_checkin_from: number;
  afternoon_checkin_until: number;
  morning_checkout_until: number;
  afternoon_checkout_until: number;
  full_checkout_until: number;
  auto_checkout: number;
};

export type OfficeShiftPolicy = {
  id: string;
  location_id: string;
  office_name: string;
  is_default: boolean;
  start_time: string;
  end_time: string;
  start_display: string;
  end_display: string;
  total_working_minutes: number;
  total_working_hours: number;
  total_working_display: string;
  morning_start_time: string;
  morning_end_time: string;
  morning_display: string;
  morning_total_minutes: number;
  morning_total_hours: number;
  morning_total_display: string;
  afternoon_start_time: string;
  afternoon_end_time: string;
  afternoon_display: string;
  afternoon_total_minutes: number;
  afternoon_total_hours: number;
  afternoon_total_display: string;
  half_day_minutes: number;
  half_day_hours: number;
  half_day_display: string;
  half_day_percentage: number;
  full_day_minutes: number;
  full_day_hours: number;
  full_day_display: string;
  break_allowance_minutes: number;
  break_allowance_hours: number;
  break_allowance_display: string;
  late_grace_minutes: number;
  late_after_time: string;
  late_after_display: string;
  auto_absent_time: string;
  auto_absent_display: string;
  cutoff_after_end_minutes: number;
  cutoff_after_end_display: string;
  updated_at: string;
  punch_windows?: PunchWindows | null;
};

export type ShiftAndLocationsData = {
  offices: OfficeShiftPolicy[];
  locations: AttendanceLocation[];
};

export type EmployeeAttendanceLocation = Omit<
  AttendanceLocation,
  "allowed_ips" | "created_at" | "updated_at"
> & {
  allowed_ip_count: number;
  shift_start_display: string | null;
  shift_end_display: string | null;
  late_grace_minutes: number | null;
};

export type EmployeeAttendanceSettings = {
  employee_work_location: string | null;
  default_location_id: string | null;
  offices: OfficeShiftPolicy[];
  locations: EmployeeAttendanceLocation[];
};

export type AttendanceLocationPayload = {
  name: string;
  location_type: LocationType;
  address: string | null;
  radius_meters: number;
  latitude: number | null;
  longitude: number | null;
  allowed_ips: string[];
  verification_mode: VerificationMode;
};

export type OfficeShiftPolicyUpdatePayload = {
  start_time: string;
  end_time: string;
  morning_start_time: string;
  morning_end_time: string;
  afternoon_start_time: string;
  afternoon_end_time: string;
  punch_windows?: PunchWindows | null;
};

export type AttendanceVerifyPayload = {
  latitude: number | null;
  longitude: number | null;
};

export type AttendanceVerifyResult = {
  location_id: string;
  location_name: string;
  location_type: LocationType;
  verification_mode: VerificationMode;
  detected_ip: string | null;
  distance_meters: number | null;
  radius_meters: number;
  gps_matched: boolean | null;
  ip_matched: boolean | null;
  is_valid: boolean;
  message: string;
  morning_checkin_window?: string | null;
  afternoon_checkin_window?: string | null;
  late_reason_required?: boolean;
  checkin_blocked_reason?: string | null;
};

export type ClientIpInfo = {
  ip_address: string | null;
  source: string;
};

export type AttendanceHoliday = {
  id: string;
  location_id: string | null;
  holiday_date: string;
  name: string;
  created_at: string;
};

export type AttendanceHolidayCalendar = {
  year: number;
  location_id: string;
  saturday_holiday_weeks: number[];
  holidays: AttendanceHoliday[];
};

export type YearlyLeavePolicy = {
  year: number;
  paid_holidays: number;
  on_duty_days: number;
  casual_leave_days: number;
  sick_leave_days: number;
  privilege_leave_days: number;
  paternity_leave_days: number;
  maternity_leave_days: number;
  sabbatical_leave_days: number;
  carry_forward_days: number;
  planned_leave_notice_days: number;
  listed_holiday_count: number;
  is_saved: boolean;
  updated_at: string | null;
};

export type YearlyLeavePolicyPayload = {
  on_duty_days: number;
  casual_leave_days: number;
  sick_leave_days: number;
  privilege_leave_days: number;
  paternity_leave_days: number;
  maternity_leave_days: number;
  sabbatical_leave_days: number;
};

export type MonthlyLeavePolicy = {
  year: number;
  month: number;
  max_on_duty_days: number;
  max_casual_leave_days: number;
  max_sick_leave_days: number;
  max_privilege_leave_days: number;
  max_paternity_leave_days: number;
  max_maternity_leave_days: number;
  max_sabbatical_leave_days: number;
  holidays: AttendanceHoliday[];
  is_saved: boolean;
  updated_at: string | null;
};

export type MonthlyLeavePolicyPayload = {
  max_on_duty_days: number;
  max_casual_leave_days: number;
  max_sick_leave_days: number;
  max_privilege_leave_days: number;
  max_paternity_leave_days: number;
  max_maternity_leave_days: number;
  max_sabbatical_leave_days: number;
};

export type LeaveUsageBucket = {
  duty: number;
  casual: number;
  sick: number;
  priv: number;
  lwp: number;
  paternity: number;
  maternity: number;
  sabbatical: number;
};

export type EmployeeLeavePolicy = {
  eligible_leave_types: AttendanceLeaveType[];
  medical_available_days: number;
  earned_leave_credit_days: number;
  yearly: YearlyLeavePolicy;
  monthly: MonthlyLeavePolicy;
  holidays: AttendanceHoliday[];
  yearly_used: LeaveUsageBucket;
  yearly_pending: LeaveUsageBucket;
  monthly_used: LeaveUsageBucket;
  monthly_pending: LeaveUsageBucket;
};

export type AttendanceEmployeeOption = {
  id: string;
  employee_code: string;
  employee_name: string;
  work_location: string | null;
  department: string | null;
};

export type AttendanceSlot = {
  status: "none" | "present" | "duty" | "leave" | "absent" | "weekend" | "holiday";
  label: string;
  pending: boolean;
};

export type AttendanceDaySummary = {
  attendance_date: string;
  day_name: string;
  day_number: number;
  is_today: boolean;
  is_weekend: boolean;
  is_holiday: boolean;
  holiday_name: string | null;
  is_live: boolean;
  can_request: boolean;
  can_regularize: boolean;
  in_minutes: number | null;
  in_display: string | null;
  in_status_text: string | null;
  is_late: boolean;
  checkin_rejected?: boolean;
  out_minutes: number | null;
  out_display: string | null;
  out_status_text: string | null;
  is_early: boolean;
  morning: AttendanceSlot;
  afternoon: AttendanceSlot;
  worked_minutes: number;
  worked_display: string;
  expected_minutes: number;
  payable_minutes?: number;
  shift_name?: string | null;
  reg_pending: boolean;
  is_flagged: boolean;
  flag_reason: string | null;
  location_name: string | null;
  check_in_note: string | null;
  check_out_note: string | null;
  caption: string;
};

export type AttendanceLiveCheckin = {
  record_id: string;
  check_in_at: string;
  check_in_minutes: number;
  check_in_display: string;
  place_name: string;
  is_flagged: boolean;
  note: string | null;
  checkout_opens_display?: string | null;
  checkout_opens_at?: string | null;
  checkout_closes_at?: string | null;
  auto_checkout_at?: string | null;
};

export type AttendanceAlert = {
  attendance_date: string;
  half_label: string;
  message: string;
};

export type AttendanceWeekTotals = {
  payable_days: number;
  present_days: number;
  duty_days: number;
  leave_days: number;
  holiday_days: number;
  weekend_days: number;
  absent_days: number;
  pending_days: number;
  worked_minutes: number;
  on_duty_credit_minutes: number;
  expected_minutes: number;
  deviation_minutes: number;
};

export type AttendanceShiftScale = {
  office_name: string;
  start_minutes: number;
  end_minutes: number;
  start_display: string;
  end_display: string;
  morning_start_minutes: number;
  morning_end_minutes: number;
  afternoon_start_minutes: number;
  afternoon_end_minutes: number;
  half_day_minutes: number;
  full_day_minutes: number;
  late_grace_minutes: number;
  auto_absent_minutes: number;
};

export type AttendanceWeeklySummary = {
  employee_id: string;
  employee_name: string;
  employee_code: string;
  work_location: string | null;
  date_of_joining: string | null;
  today: string;
  now_minutes: number;
  checkin_closes_at?: string | null;
  next_checkin_status_at?: string | null;
  week_start: string;
  week_end: string;
  shift: AttendanceShiftScale;
  live_checkin: AttendanceLiveCheckin | null;
  alert: AttendanceAlert | null;
  days: AttendanceDaySummary[];
  totals: AttendanceWeekTotals;
  pending_approvals_count: number;
};

export type AttendanceMonthlySummary = {
  employee_id: string;
  employee_name: string;
  employee_code: string;
  work_location: string | null;
  date_of_joining: string | null;
  today: string;
  now_minutes: number;
  checkin_closes_at?: string | null;
  next_checkin_status_at?: string | null;
  month: string;
  month_start: string;
  month_end: string;
  shift: AttendanceShiftScale;
  live_checkin: AttendanceLiveCheckin | null;
  alert: AttendanceAlert | null;
  days: AttendanceDaySummary[];
  totals: AttendanceWeekTotals;
  pending_approvals_count: number;
};

export type AttendanceRequestItem = {
  id: string;
  employee_id: string;
  employee_name: string;
  employee_code: string;
  department: string | null;
  request_type: "duty" | "leave" | "reg" | "flag";
  request_date: string;
  slot: "full" | "morning" | "afternoon";
  slot_display: string;
  leave_key: AttendanceLeaveType | null;
  detail_label: string;
  reason: string | null;
  detail_summary: string;
  location_name: string | null;
  check_in_note: string | null;
  check_out_note: string | null;
  requested_in_minutes: number | null;
  requested_out_minutes: number | null;
  status: "pending" | "approved" | "rejected";
  review_note: string | null;
  reviewed_at: string | null;
  created_at: string;
};

export type AttendanceApprovalList = {
  items: AttendanceRequestItem[];
  total: number;
  page: number;
  per_page: number;
  pending_count: number;
};

export type GeocodeResult = {
  display_name: string;
  latitude: number;
  longitude: number;
};

export function getShiftAndLocations() {
  return request<ShiftAndLocationsData>("/attendance/shift-locations");
}

export function getEmployeeAttendanceSettings() {
  return request<EmployeeAttendanceSettings>(
    "/attendance/employee/shift-locations",
  );
}

export function setEmployeeDefaultLocation(locationId: string | null) {
  return request<EmployeeAttendanceSettings>("/attendance/employee/default-location", {
    method: "PUT",
    body: JSON.stringify({ location_id: locationId }),
  });
}

export function getEmployeeLeavePolicy(year: number, month: number) {
  return request<EmployeeLeavePolicy>(
    `/attendance/employee/leave-policy?year=${year}&month=${month}`,
  );
}

export function createAttendanceLocation(payload: AttendanceLocationPayload) {
  return request<AttendanceLocation>("/attendance/locations", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateAttendanceLocation(id: string, payload: AttendanceLocationPayload) {
  return request<AttendanceLocation>(`/attendance/locations/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function deleteAttendanceLocation(id: string) {
  return request<{ deleted_id: string }>(`/attendance/locations/${id}`, {
    method: "DELETE",
  });
}

export function setDefaultAttendanceLocation(id: string) {
  return request<AttendanceLocation>(`/attendance/locations/${id}/default`, {
    method: "POST",
  });
}

export function updateOfficeShiftPolicy(locationId: string, payload: OfficeShiftPolicyUpdatePayload) {
  return request<OfficeShiftPolicy>(`/attendance/shifts/${locationId}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function getClientIp() {
  return request<ClientIpInfo>("/attendance/client-ip");
}

export function verifyAttendanceLocation(locationId: string, payload: AttendanceVerifyPayload) {
  return request<AttendanceVerifyResult>(`/attendance/locations/${locationId}/verify`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function geocodeAttendanceAddress(query: string) {
  return request<GeocodeResult[]>(`/attendance/locations/geocode?q=${encodeURIComponent(query)}`);
}

export function reverseGeocodeAttendanceCoords(lat: number, lng: number) {
  return request<GeocodeResult | null>(
    `/attendance/locations/reverse-geocode?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`,
  );
}

export function getYearlyLeavePolicy(year: number) {
  return request<YearlyLeavePolicy>(`/attendance/leave-policy/yearly?year=${year}`);
}

export function saveYearlyLeavePolicy(year: number, payload: YearlyLeavePolicyPayload) {
  return request<YearlyLeavePolicy>(`/attendance/leave-policy/yearly/${year}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function getMonthlyLeavePolicy(year: number, month: number) {
  return request<MonthlyLeavePolicy>(
    `/attendance/leave-policy/monthly?year=${year}&month=${month}`,
  );
}

export function saveMonthlyLeavePolicy(
  year: number,
  month: number,
  payload: MonthlyLeavePolicyPayload,
) {
  return request<MonthlyLeavePolicy>(
    `/attendance/leave-policy/monthly/${year}/${month}`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    },
  );
}

export function getAttendanceHolidayCalendar(year: number, locationId: string) {
  return request<AttendanceHolidayCalendar>(`/attendance/holidays?year=${year}&location_id=${encodeURIComponent(locationId)}`);
}

export function saveAttendanceSaturdayPolicy(locationId: string, payload: { saturday_holiday_weeks: number[] }) {
  return request<AttendanceHolidayCalendar>(`/attendance/holidays/saturday-policy/${encodeURIComponent(locationId)}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function createAttendanceHoliday(payload: { holiday_date: string; name: string; location_id: string }) {
  return request<AttendanceHoliday>("/attendance/holidays", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteAttendanceHoliday(holidayId: string) {
  return request<{ deleted_id: string }>(`/attendance/holidays/${holidayId}`, {
    method: "DELETE",
  });
}

export function getEmployeeClientIp() {
  return request<ClientIpInfo>("/attendance/employee/client-ip");
}

export function getEmployeeAttendanceSummary(weekStart?: string, signal?: AbortSignal) {
  const sp = new URLSearchParams();
  if (weekStart) sp.set("week_start", weekStart);
  const qs = sp.toString() ? `?${sp.toString()}` : "";
  return request<AttendanceWeeklySummary>(`/attendance/employee/summary${qs}`, { signal });
}

export function getEmployeeAttendanceMonthlySummary(month?: string, signal?: AbortSignal) {
  const sp = new URLSearchParams();
  if (month) sp.set("month", month);
  const qs = sp.toString() ? `?${sp.toString()}` : "";
  return request<AttendanceMonthlySummary>(`/attendance/employee/monthly-summary${qs}`, { signal });
}

export function verifyEmployeeCheckIn(payload: {
  location_id: string;
  latitude: number | null;
  longitude: number | null;
}) {
  return request<AttendanceVerifyResult>("/attendance/employee/verify-checkin", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function employeeCheckIn(payload: {
  location_id: string;
  latitude: number | null;
  longitude: number | null;
  note: string | null;
  late_reason?: string;
  selfie: Blob;
}) {
  const body = new FormData();
  body.set("location_id", payload.location_id);
  if (payload.latitude !== null && payload.longitude !== null) {
    body.set("latitude", String(payload.latitude));
    body.set("longitude", String(payload.longitude));
  }
  if (payload.note) body.set("note", payload.note);
  if (payload.late_reason) body.set("late_reason", payload.late_reason);
  body.set("selfie", payload.selfie, "selfie.jpg");
  return request<AttendanceWeeklySummary>("/attendance/employee/check-in", {
    method: "POST",
    body,
  });
}

export function employeeCheckOut(payload: { note: string | null; selfie: Blob }) {
  const body = new FormData();
  if (payload.note) body.set("note", payload.note);
  body.set("selfie", payload.selfie, "selfie.jpg");
  return request<AttendanceWeeklySummary>("/attendance/employee/check-out", {
    method: "POST",
    body,
  });
}

export function recordAdminAttendance(payload: {
  employee_id: string;
  attendance_date: string;
  check_in_time: string;
  check_out_time: string;
  note?: string;
}) {
  return request<null>("/attendance/records", { method: "POST", body: JSON.stringify(payload) });
}

export function createEmployeeAttendanceRequest(payload: {
  request_type: "duty" | "leave" | "reg";
  request_date: string;
  request_end_date?: string;
  slot: "full" | "morning" | "afternoon";
  leave_key?: Exclude<AttendanceLeaveType, "duty"> | null;
  location_id?: string | null;
  site_name?: string | null;
  check_in_time?: string | null;
  check_out_time?: string | null;
  reason?: string | null;
}, files: File[] = []) {
  const details = JSON.stringify(payload);
  if (files.length) {
    const body = new FormData();
    body.set("details", details);
    files.forEach((file) => body.append("files", file));
    return request<AttendanceRequestItem>("/attendance/employee/requests", { method: "POST", body });
  }
  return request<AttendanceRequestItem>("/attendance/employee/requests", {
    method: "POST",
    body: details,
  });
}

export function listAttendanceEmployees() {
  return request<AttendanceEmployeeOption[]>("/attendance/employees");
}

export function getAdminEmployeeSummary(
  employeeId: string,
  weekStart?: string,
  signal?: AbortSignal,
) {
  const params = new URLSearchParams({ employee_id: employeeId });
  if (weekStart) params.set("week_start", weekStart);
  return request<AttendanceWeeklySummary>(`/attendance/summary?${params.toString()}`, { signal });
}

export function getAdminEmployeeMonthlySummary(
  employeeId: string,
  month?: string,
  signal?: AbortSignal,
) {
  const params = new URLSearchParams({ employee_id: employeeId });
  if (month) params.set("month", month);
  return request<AttendanceMonthlySummary>(`/attendance/monthly-summary?${params.toString()}`, { signal });
}

export function listAttendanceApprovals(params: {
  search?: string;
  request_type?: string;
  status?: string;
  sort_by?: string;
  sort_dir?: string;
  page?: number;
  per_page?: number;
}) {
  const sp = new URLSearchParams();
  if (params.search) sp.set("search", params.search);
  if (params.request_type) sp.set("request_type", params.request_type);
  if (params.status) sp.set("status", params.status);
  if (params.sort_by) sp.set("sort_by", params.sort_by);
  if (params.sort_dir) sp.set("sort_dir", params.sort_dir);
  if (params.page) sp.set("page", String(params.page));
  if (params.per_page) sp.set("per_page", String(params.per_page));
  return request<AttendanceApprovalList>(`/attendance/approvals?${sp.toString()}`);
}

export function decideAttendanceApproval(
  requestId: string,
  payload: {
    decision: "approved" | "rejected";
    review_note?: string | null;
    check_in_time?: string;
    check_out_time?: string;
  },
) {
  return request<AttendanceRequestItem>(`/attendance/approvals/${requestId}/decide`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function bulkDecideAttendanceApprovals(payload: {
  request_ids: string[];
  decision: "approved" | "rejected";
  review_note?: string | null;
}) {
  return request<AttendanceRequestItem[]>("/attendance/approvals/bulk-decide", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export type AttendanceSmtpSettings = {
  platform_name: string;
  mailer: "smtp";
  status: "Enabled" | "Disabled";
  host: string;
  port: number;
  username: string;
  encryption: "TLS" | "SSL" | "none";
  from_address: string;
  from_name: string;
};

type AttendanceSmtpStatus = {
  settings: AttendanceSmtpSettings | null;
  has_password: boolean;
  server_default_available: boolean;
};

export function getAttendanceSmtp() {
  return request<AttendanceSmtpStatus>("/attendance/smtp");
}

export function saveAttendanceSmtp(settings: AttendanceSmtpSettings & { password?: string }) {
  return request<AttendanceSmtpStatus>("/attendance/smtp", {
    method: "PUT",
    body: JSON.stringify(settings),
  });
}


export type AttendanceLeaveType = "casual" | "priv" | "lwp" | "paternity" | "maternity" | "sabbatical" | "sick" | "duty";

export type AttendanceLeaveAttachment = {
  id: string;
  name: string;
  content_type: string;
};

export type AttendanceLeaveDocument = {
  id: string;
  request_date: string;
  leave_type: AttendanceLeaveType;
  slot_display: string;
  can_upload: boolean;
  request_status: "pending" | "approved";
  document_due_date: string | null;
  proof_received_by_deadline: boolean;
  casual_days_charged: number;
  loss_of_pay_days: number;
  note: string | null;
  attachments: AttendanceLeaveAttachment[];
};

export function listAttendanceLeaveDocuments(
  filters: { employeeId?: string; leaveType?: AttendanceLeaveType; month?: string; page: number; perPage: number },
  signal?: AbortSignal,
) {
  const params = new URLSearchParams({ page: String(filters.page), per_page: String(filters.perPage) });
  if (filters.employeeId) params.set("employee_id", filters.employeeId);
  if (filters.leaveType) params.set("leave_type", filters.leaveType);
  if (filters.month) params.set("month", filters.month);
  const path = filters.employeeId ? "/attendance/leave-documents" : "/attendance/employee/leave-documents";
  return request<{ items: AttendanceLeaveDocument[]; total: number; eligible_leave_types?: AttendanceLeaveType[] | null }>(`${path}?${params}`, { signal });
}

export function saveAttendanceLeaveDocuments(requestId: string, note: string, files: File[]) {
  const body = new FormData();
  body.set("note", note);
  files.forEach((file) => body.append("files", file));
  return request<AttendanceLeaveDocument>(`/attendance/employee/leave-documents/${requestId}`, {
    method: "PUT",
    body,
  });
}

export function getAttendanceLeaveAttachment(
  requestId: string, attachmentId: string, employeeId?: string, signal?: AbortSignal,
) {
  const path = employeeId
    ? `/attendance/leave-documents/${employeeId}`
    : "/attendance/employee/leave-documents";
  return requestBlob(`${path}/${requestId}/files/${attachmentId}`, signal);
}
