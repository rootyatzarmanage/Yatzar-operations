import { request } from "@/api/client";

export type Tag = {
  id: string;
  name: string;
  status: number;
  created_at: string;
  deleted_at: string | null;
  color: string;
};

export function listTags(includeInactive = false) {
  return request<Tag[]>(`/tags?include_inactive=${includeInactive}`);
}

export function createTag(name: string, workspace_id: string, color: string, status = 1) {
  return request<Tag>("/tags", {
    method: "POST",
    body: JSON.stringify({ name, workspace_id, color, status }),
  });
}

export function updateTag(id: string, body: { name?: string; status?: number; color?: string }) {
  return request<Tag>(`/tags/${id}`, {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export function deleteTag(id: string) {
  return request<null>(`/tags/${id}`, { method: "DELETE" });
}
