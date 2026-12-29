import { request } from "@/api/client";
import type { EmployeeRecord } from "@/api/employees";

export type EmployeeProfile = Pick<
  EmployeeRecord,
  "id" | "employee_code" | "employee_name"
> & Record<string, unknown> & {
  bank_branch?: string | null;
  experiences: EmployeeExperience[];
};

export type EmployeeExperience = {
  id: string;
  job_title: string;
  organization: string;
  location: string | null;
  location_type: string | null;
  employment_type: string | null;
  source: string | null;
  is_current: boolean;
  start_month: number;
  start_year: number;
  end_month: number | null;
  end_year: number | null;
  highlights: string | null;
  skills: string | null;
};

export type EmployeeExperiencePayload = Omit<
  EmployeeExperience,
  "id" | "location" | "location_type" | "employment_type" | "source" |
    "end_month" | "end_year" | "highlights" | "skills"
> & {
  location: string | null;
  location_type: string | null;
  employment_type: string | null;
  source: string | null;
  end_month: number | null;
  end_year: number | null;
  highlights: string | null;
  skills: string | null;
  end_current_experience_id?: string | null;
};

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

export function uploadEmployeeProfileFile(fileType: string, file: File) {
  const formData = new FormData();
  formData.append("file", file);
  return request<{ path: string }>(`/profile/employee/files/${fileType}`, {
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

export function createEmployeeExperience(experience: EmployeeExperiencePayload) {
  return request<EmployeeExperience>("/profile/employee/experiences", {
    method: "POST",
    body: JSON.stringify(experience),
  });
}

export function updateEmployeeExperience(
  experienceId: string,
  experience: EmployeeExperiencePayload,
) {
  return request<EmployeeExperience>(
    `/profile/employee/experiences/${encodeURIComponent(experienceId)}`,
    {
      method: "PUT",
      body: JSON.stringify(experience),
    },
  );
}

export function deleteEmployeeExperience(experienceId: string) {
  return request<{ deleted_id: string }>(
    `/profile/employee/experiences/${encodeURIComponent(experienceId)}`,
    { method: "DELETE" },
  );
}
