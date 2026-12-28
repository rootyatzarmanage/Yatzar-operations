import { ApiRequestError, getAuthToken, request, setAuthToken } from "@/api/client";

export type AuthUser = {
  id: string;
  username: string;
  email: string;
  employee_name: string | null;
  display_name: string | null;
  role: string;
  photo: string | null;
  permissions: Array<{
    menu: string;
    create: boolean;
    view: boolean;
    update: boolean;
    delete: boolean;
    task_visibility: "individual" | "all";
    can_reallocate: boolean;
  }>;
  token?: string | null;
};

export async function loginRequest(identifier: string, password: string) {
  const user = await request<AuthUser>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ identifier, password }),
  });
  if (user.token) {
    setAuthToken(user.token);
  }
  return user;
}

export async function getCurrentUser() {
  const token = getAuthToken();
  let user: AuthUser;
  try {
    user = await request<AuthUser>("/auth/me", undefined, "check");
  } catch (error) {
    if (!(error instanceof ApiRequestError) || error.status !== 401 || !token || getAuthToken() !== token) {
      throw error;
    }
    // A renewed HttpOnly cookie can outlive the token saved by this tab.
    // Only retry the read-only session check.
    user = await request<AuthUser>("/auth/me", undefined, "cookie");
  }
  if (user.token && getAuthToken() === token) {
    setAuthToken(user.token);
  }
  return user;
}

export async function logoutRequest() {
  try {
    return await request<null>("/auth/logout", { method: "POST" });
  } finally {
    setAuthToken(null);
  }
}

export { getAuthToken, setAuthToken } from "@/api/client";
