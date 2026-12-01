import { request } from "@/api/client";

export type NotificationItem = {
  id: string; workspace_id: string; source_type: string; source_id: string;
  title: string; message: string; target_path: string; read_at: string | null; created_at: string;
};
export type NotificationList = { items: NotificationItem[]; total: number; unread_count: number; page: number; per_page: number };

export function listNotifications(unreadOnly = false, page = 1, perPage = 20) {
  const query = new URLSearchParams({ unread_only: String(unreadOnly), page: String(page), per_page: String(perPage) });
  return request<NotificationList>(`/notifications?${query}`);
}
export function markNotificationRead(id: string) {
  return request<NotificationItem>(`/notifications/${id}/read`, { method: "PATCH" });
}

export type CalendarOverviewItem = {
  date: string; workspace_id: string; workspace_name: string;
  task_count: number; meeting_count: number; call_count: number;
};
export function getGlobalCalendar(dateFrom: string, dateTo: string) {
  const query = new URLSearchParams({ date_from: dateFrom, date_to: dateTo });
  return request<CalendarOverviewItem[]>(`/calendar/overview?${query}`);
}
