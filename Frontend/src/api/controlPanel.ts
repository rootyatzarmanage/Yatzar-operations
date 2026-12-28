import { request } from "@/api/client";

export type EmailNotificationSettings = {
  to_emails: string[];
  cc_emails: string[];
  summary_subject: string;
  summary_template: string;
};

export type RecipientLists = { to_emails: string[]; cc_emails: string[] };
export type ActivityNotificationRecipients = { calls: RecipientLists; meetings: RecipientLists; tasks: RecipientLists; inventory: RecipientLists; attendance: RecipientLists; attendance_req: RecipientLists };
export function getActivityNotificationRecipients() {
  return request<ActivityNotificationRecipients>("/control-panel/activity-notification-recipients");
}
export function saveActivityNotificationRecipients(recipients: ActivityNotificationRecipients) {
  return request<ActivityNotificationRecipients>("/control-panel/activity-notification-recipients", {
    method: "PUT", body: JSON.stringify(recipients),
  });
}

export type ActivityMailSetting = { activity_type: "calls" | "meetings"; enabled: boolean; lead_minutes: number; at_time_enabled: boolean; subject: string; template: string };
export type TaskMailSetting = { activity_type: "tasks"; enabled: boolean; popup_lead_minutes: number; subject: string; template: string };
export type ActivityMailSettings = { calls: ActivityMailSetting; meetings: ActivityMailSetting; tasks: TaskMailSetting };
export function getActivityMailSettings() { return request<ActivityMailSettings>("/control-panel/activity-mail-settings"); }
export function saveActivityMailSettings(settings: ActivityMailSettings) {
  const calls = { enabled: settings.calls.enabled, lead_minutes: settings.calls.lead_minutes, at_time_enabled: settings.calls.at_time_enabled, subject: settings.calls.subject, template: settings.calls.template };
  const meetings = { enabled: settings.meetings.enabled, lead_minutes: settings.meetings.lead_minutes, at_time_enabled: settings.meetings.at_time_enabled, subject: settings.meetings.subject, template: settings.meetings.template };
  return request<ActivityMailSettings>("/control-panel/activity-mail-settings", { method: "PUT", body: JSON.stringify({ calls, meetings, tasks: { enabled: settings.tasks.enabled, popup_lead_minutes: settings.tasks.popup_lead_minutes, subject: settings.tasks.subject, template: settings.tasks.template } }) });
}

export function getEmailNotificationSettings() {
  return request<EmailNotificationSettings>("/control-panel/email-notifications");
}

export function saveEmailNotificationSettings(settings: EmailNotificationSettings) {
  return request<EmailNotificationSettings>("/control-panel/email-notifications", {
    method: "PUT",
    body: JSON.stringify(settings),
  });
}

export type AttendanceMailTemplates = Record<string, { subject: string; template: string }>;

export function getAttendanceMailTemplates() {
  return request<AttendanceMailTemplates>("/control-panel/attendance-mail-templates");
}

export function saveAttendanceMailTemplates(templates: AttendanceMailTemplates) {
  return request<AttendanceMailTemplates>("/control-panel/attendance-mail-templates", {
    method: "PUT", body: JSON.stringify(templates),
  });
}
