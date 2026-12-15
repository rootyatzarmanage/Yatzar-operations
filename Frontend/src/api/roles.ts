import { request } from "@/api/client";

export type PermissionValues = {
  create: boolean;
  view: boolean;
  update: boolean;
  delete: boolean;
  task_visibility: "individual" | "all";
  can_reallocate: boolean;
};

export type RoleRecord = {
  id: string;
  name: string;
  description: string | null;
  is_system: boolean;
  permissions: Array<PermissionValues & { menu: string }>;
};

export type RoleOption = Pick<RoleRecord, "id" | "name">;

export type ActivityVisibilityMode = "individual" | "all" | "other";
export type ActivityVisibilityGroup = { name: string; user_ids: string[] };
export type ActivityVisibilitySetting = {
  visibility: ActivityVisibilityMode;
  created_by_user_ids: string[];
  assigned_to_user_ids: string[];
  groups: ActivityVisibilityGroup[];
};
export type ActivityVisibilityMenu = "tasks" | "calls" | "meetings";
export type WorkspaceActivityVisibility = {
  workspace_id: string;
  members: Array<{ user_id: string; name: string }>;
  settings: Record<ActivityVisibilityMenu, ActivityVisibilitySetting>;
};

export function listRoles() {
  return request<RoleRecord[]>("/roles");
}

export function listRoleOptions() {
  return request<RoleOption[]>("/roles/options");
}

export function createRole(payload: {
  name: string;
  permissions: Record<string, PermissionValues>;
}) {
  return request<RoleRecord>("/roles", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateRole(
  id: string,
  payload: { name: string; permissions: Record<string, PermissionValues> },
) {
  return request<RoleRecord>(`/roles/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function deleteRole(id: string) {
  return request<{ deleted_id: string }>(`/roles/${id}`, {
    method: "DELETE",
  });
}

export function getRoleActivityVisibility(roleId: string, workspaceId: string) {
  const query = new URLSearchParams({ workspace_id: workspaceId });
  return request<WorkspaceActivityVisibility>(`/roles/${encodeURIComponent(roleId)}/activity-visibility?${query}`);
}

export function updateRoleActivityVisibility(
  roleId: string,
  workspaceId: string,
  settings: Record<ActivityVisibilityMenu, ActivityVisibilitySetting>,
) {
  const query = new URLSearchParams({ workspace_id: workspaceId });
  return request<WorkspaceActivityVisibility>(`/roles/${encodeURIComponent(roleId)}/activity-visibility?${query}`, {
    method: "PUT",
    body: JSON.stringify(settings),
  });
}
