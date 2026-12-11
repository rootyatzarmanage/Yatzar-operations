import { request } from "@/api/client";

export type ActivityLog = {
  id: string;
  workspace_name: string | null;
  actor_name: string;
  menu_name: string;
  action: string;
  entity_type: string;
  entity_label: string | null;
  outcome: string;
  changed_fields: string[];
  changed_values: Record<string, { old?: unknown; new?: unknown }>;
  summary: string;
  event_at: string;
};

export type ActivityLogPage = { items: ActivityLog[]; total: number; page: number; per_page: number };

export function listActivityLogs(search = "", page = 1, perPage = 25): Promise<ActivityLogPage> {
  const query = new URLSearchParams({ page: String(page), per_page: String(perPage) });
  if (search.trim()) query.set("search", search.trim());
  return request<ActivityLogPage>(`/control-panel/activity-logs?${query.toString()}`);
}
