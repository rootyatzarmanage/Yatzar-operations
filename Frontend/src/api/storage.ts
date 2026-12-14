import { API_BASE } from "@/api/client";

export function getStorageFileUrl(path: string | null | undefined) {
  if (!path) return "";
  if (/^https?:\/\//i.test(path) || path.startsWith("data:")) return path;
  const backendOrigin = API_BASE.startsWith("/") ? "" : API_BASE.replace(/\/api\/v1\/?$/, "");
  const cleanPath = path.replace(/^\/+/, "").replace(/^storage\//, "");
  const profilePhoto = cleanPath.match(/^teams\/([0-9a-f-]{36})\/profile-photo\/([^/]+)$/i);
  if (profilePhoto) return `${backendOrigin}/storage/teams/${profilePhoto[1]}/profile-photo/${encodeURIComponent(profilePhoto[2])}`;
  return `${backendOrigin}/storage/workspaces/${cleanPath}`;
}
