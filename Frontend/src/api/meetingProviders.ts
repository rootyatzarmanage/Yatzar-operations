import { request } from "@/api/client";

export type TeamsConnectionStatus = { connected: boolean; account: string | null };

export function getTeamsConnection(): Promise<TeamsConnectionStatus> {
  return request<TeamsConnectionStatus>("/meeting-providers/teams/status");
}

export function beginTeamsConnection(): Promise<{ authorization_url: string }> {
  return request<{ authorization_url: string }>("/meeting-providers/teams/connect", { method: "POST" });
}

export function createTeamsMeetingDraft(payload: { title: string; starts_at: string; ends_at: string }): Promise<{ meeting_provider_id: string; meeting_link: string }> {
  return request<{ meeting_provider_id: string; meeting_link: string }>("/meeting-providers/teams/meetings", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function disconnectTeams(): Promise<{ connected: false }> {
  return request<{ connected: false }>("/meeting-providers/teams/connection", { method: "DELETE" });
}
