import { request } from "@/api/client";

export type TaskApi = {
  id: string;
  subject: string;
  due_date: string | null;
  due_time: string | null;
  task_owner_id: string;
  task_owner_name: string | null;
  completed_by: string | null;
  completed_by_name: string | null;
  reply: string | null;
  reply_by: string | null;
  reply_by_name: string | null;
  reply_at: string | null;
  assigned_to: string | null;
  assigned_to_name: string | null;
  contact_selection: ContactSelectionApi;
  account: string | null;
  status: string;
  priority: string;
  reminder_enabled: boolean;
  reminder_at: string | null;
  reminder_type: string | null;
  repeat_enabled: boolean;
  description: string | null;
  created_at: string;
  updated_at: string;
};

export type ContactSelectionApi = {
  selection_type: "name" | "tag";
  tag_id: string | null;
  contact_ids: string[];
};

export type TaskPayload = {
  subject: string;
  assigned_to?: string | null;
  due_date?: string | null;
  due_time?: string | null;
  contact_selection?: ContactSelectionApi;
  account?: string | null;
  status?: string;
  priority?: string;
  reminder_enabled?: boolean;
  reminder_at?: string | null;
  reminder_type?: string | null;
  repeat_enabled?: boolean;
  description?: string | null;
};

export type TaskReallocationPerson = { user_id: string; name: string };
export type FormerTaskAssignee = TaskReallocationPerson & { pending_tasks: number; completed_tasks: number };
export type TaskReallocationOptions = {
  former_assignees: FormerTaskAssignee[];
  active_members: TaskReallocationPerson[];
};
export type TaskReallocationPreview = {
  from_user: TaskReallocationPerson;
  to_user: TaskReallocationPerson;
  task_count: number;
  pending_count: number;
  completed_count: number;
  tasks: Array<{
    id: string;
    subject: string;
    status: string;
    task_owner_name: string;
    assigned_to_name: string;
    completed_by_name: string | null;
  }>;
};

export function getTaskReallocationOptions(workspaceId: string) {
  return request<TaskReallocationOptions>(`/tasks/reallocation-options?workspace_id=${encodeURIComponent(workspaceId)}`);
}

export function getTaskReallocationPreview(workspaceId: string, fromUserId: string, toUserId: string) {
  const query = new URLSearchParams({ workspace_id: workspaceId, from_user_id: fromUserId, to_user_id: toUserId });
  return request<TaskReallocationPreview>(`/tasks/reallocation-preview?${query}`);
}

export function reallocateTasks(payload: { workspace_id: string; from_user_id: string; assignments: Array<{ task_id: string; to_user_id: string }> }) {
  return request<{ moved_count: number; pending_count: number; completed_count: number }>("/tasks/reallocate", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateAssignedTask(taskId: string, payload: { status?: string; reply?: string }) {
  return request<{ task: TaskApi }>(`/tasks/${taskId}/assignee-update`, { method: "PATCH", body: JSON.stringify(payload) });
}

export function listTasks(search = ""): Promise<TaskApi[]> {
  const query = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : "";
  return request<TaskApi[]>(`/tasks${query}`);
}

export function createTask(payload: TaskPayload): Promise<TaskApi> {
  return request<TaskApi>("/tasks", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateTask(
  taskId: string,
  payload: Partial<TaskPayload>,
): Promise<TaskApi> {
  return request<TaskApi>(`/tasks/${taskId}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function deleteTask(taskId: string): Promise<null> {
  return request<null>(`/tasks/${taskId}`, { method: "DELETE" });
}
