import { request } from "@/api/client";
import type { EmployeeRecord } from "@/api/employees";

export type EmployeeProfile = Pick<
  EmployeeRecord,
  "id" | "employee_code" | "employee_name"
> &
  Record<string, unknown>;

export type UserProfile = {
  name: string;
  email: string;
  mobile: string;
  country: string;
  state: string;
  district: string;
  pincode: string;
  profile_image?: string | null;
};

export function getProfile() {
  return request<UserProfile>("/profile");
}

export function updateProfile(profile: UserProfile) {
  return request<UserProfile>("/profile", {
    method: "PUT",
    body: JSON.stringify(profile),
  });
}

export function uploadProfilePhoto(file: File) {
  const formData = new FormData();
  formData.append("file", file);
  return request<{ photo: string }>("/profile/photo", {
    method: "POST",
    body: formData,
  });
}

export function getEmployeeProfile() {
  return request<EmployeeProfile>("/profile/employee");
}

export function updateEmployeeProfile(profile: Record<string, unknown>) {
  return request<EmployeeProfile>("/profile/employee", {
    method: "PUT",
    body: JSON.stringify(profile),
  });
}

export function uploadEmployeeProfileFile(file: File) {
  const formData = new FormData();
  formData.append("file", file);
  return request<{ path: string }>("/profile/employee/files/id-proof", {
    method: "POST",
    body: formData,
  });
}

export function uploadEmployeeProfilePhoto(file: File) {
  const formData = new FormData();
  formData.append("file", file);
  return request<{ photo: string }>("/profile/employee/photo", {
    method: "POST",
    body: formData,
  });
}

export function changeEmployeeProfilePassword(password: {
  current_password: string;
  new_password: string;
  confirm_password: string;
}) {
  return request<null>("/profile/employee/change-password", {
    method: "POST",
    body: JSON.stringify(password),
  });
}
