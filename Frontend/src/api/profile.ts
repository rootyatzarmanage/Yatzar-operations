import { request } from "@/api/client";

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
