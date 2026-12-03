import { request } from "@/api/client";

export type NotificationItem = {
  id: string; workspace_id: string; source_type: string; source_id: string;
  title: string; message: string; target_path: string; read_at: string | null; created_at: string;
};
export const NOTIFICATIONS_UPDATED_EVENT = "yatzar:notifications-updated";

export function notificationTargetPath(item: NotificationItem) {
  const sourceType = item.source_type.toLowerCase();
  const workspaceId = encodeURIComponent(item.workspace_id);
  const sourceId = encodeURIComponent(item.source_id);
  if (sourceType.includes("meeting")) {
    return `/workspace/${workspaceId}/meetings?meeting_id=${sourceId}`;
  }
  if (sourceType.includes("call")) {
    return `/workspace/${workspaceId}/calls?call_id=${sourceId}`;
  }
  return item.target_path;
}
export type NotificationList = { items: NotificationItem[]; total: number; unread_count: number; page: number; per_page: number };

export function listNotifications(unreadOnly = false, page = 1, perPage = 20) {
  const query = new URLSearchParams({ unread_only: String(unreadOnly), page: String(page), per_page: String(perPage) });
  return request<NotificationList>(`/notifications?${query}`);
}
export async function markNotificationRead(id: string) {
  const notification = await request<NotificationItem>(`/notifications/${id}/read`, { method: "PATCH" });
  window.dispatchEvent(new Event(NOTIFICATIONS_UPDATED_EVENT));
  return notification;
}

export type CalendarOverviewItem = {
  date: string; workspace_id: string; workspace_name: string;
  task_count: number; meeting_count: number; call_count: number;
};
export function getGlobalCalendar(dateFrom: string, dateTo: string) {
  const query = new URLSearchParams({ date_from: dateFrom, date_to: dateTo });
  return request<CalendarOverviewItem[]>(`/calendar/overview?${query}`);
}
