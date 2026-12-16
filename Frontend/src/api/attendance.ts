import { request } from "@/api/client";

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
  created_at: string;
  updated_at: string;
};

export type OfficeShiftPolicy = {
  id: string;
  location_id: string;
  office_name: string;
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
};

export type EmployeeAttendanceSettings = {
  employee_work_location: string | null;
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
  late_grace_minutes: number;
  auto_absent_time: string;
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
};

export type ClientIpInfo = {
  ip_address: string | null;
  source: string;
};

export type AttendanceHoliday = {
  id: string;
  holiday_date: string;
  name: string;
  created_at: string;
};

export type YearlyLeavePolicy = {
  year: number;
  paid_holidays: number;
  on_duty_days: number;
  casual_leave_days: number;
  sick_leave_days: number;
  privilege_leave_days: number;
  carry_forward_days: number;
  planned_leave_notice_days: number;
  listed_holiday_count: number;
  is_saved: boolean;
  updated_at: string | null;
};

export type YearlyLeavePolicyPayload = {
  paid_holidays: number;
  on_duty_days: number;
  casual_leave_days: number;
  sick_leave_days: number;
  privilege_leave_days: number;
  carry_forward_days: number;
  planned_leave_notice_days: number;
};

export type MonthlyLeavePolicy = {
  year: number;
  month: number;
  max_on_duty_days: number;
  max_casual_leave_days: number;
  max_sick_leave_days: number;
  max_privilege_leave_days: number;
  holidays: AttendanceHoliday[];
  is_saved: boolean;
  updated_at: string | null;
};

export type MonthlyLeavePolicyPayload = {
  max_on_duty_days: number;
  max_casual_leave_days: number;
  max_sick_leave_days: number;
  max_privilege_leave_days: number;
};

export type EmployeeLeavePolicy = {
  yearly: YearlyLeavePolicy;
  monthly: MonthlyLeavePolicy;
  holidays: AttendanceHoliday[];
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

export function createAttendanceHoliday(payload: { holiday_date: string; name: string }) {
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
