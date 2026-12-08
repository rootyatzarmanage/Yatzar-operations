import { request } from "@/api/client";

export type StickyNoteData = { id: string; title: string; content: string };
export type UtilityReminderData = { id: string; title: string; due_at: string; completed: boolean };
export type UtilityData = { notes: StickyNoteData[]; reminders: UtilityReminderData[] };
export type TriggeredReminder = {
  id: string; source_type: string; source_id: string; title: string; message: string;
  target_path: string; due_at: string; completed: boolean; created_at: string;
};
export type Announcement = { id: string; title: string; message: string; created_at: string; read_at: string | null };
export type AnnouncementRecipient = { user_id: string; name: string; email: string };

export function getUtilityData() { return request<UtilityData>("/utility/data"); }
export function saveUtilityData(payload: UtilityData) {
  return request<UtilityData>("/utility/data", { method: "PUT", body: JSON.stringify(payload) });
}
export function listTriggeredReminders() { return request<TriggeredReminder[]>("/utility/reminders"); }
export function updateTriggeredReminder(id: string, completed: boolean) {
  return request<TriggeredReminder>(`/utility/reminders/${id}`, { method: "PATCH", body: JSON.stringify({ completed }) });
}
export function deleteTriggeredReminder(id: string) {
  return request<{ deleted_id: string }>(`/utility/reminders/${id}`, { method: "DELETE" });
}
export function listAnnouncements() { return request<Announcement[]>("/announcements"); }
export function listSentAnnouncements() { return request<Announcement[]>("/announcements/sent"); }
export function markAnnouncementRead(id: string) {
  return request<Announcement>(`/announcements/${id}/read`, { method: "PATCH" });
}
export function listAnnouncementRecipients() { return request<AnnouncementRecipient[]>("/announcements/recipients"); }
export function createAnnouncement(payload: { title: string; message: string; all_employees: boolean; recipient_ids: string[] }) {
  return request<Announcement>("/announcements", { method: "POST", body: JSON.stringify(payload) });
}
