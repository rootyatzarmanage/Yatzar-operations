import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { getCurrentUser, loginRequest, logoutRequest, getAuthToken, setAuthToken, type AuthUser } from "@/api/auth";
import { ApiRequestError } from "@/api/client";

type AuthContextValue = {
  user: AuthUser | null;
  isLoading: boolean;
  refreshUser: () => Promise<void>;
  signIn: (identifier: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
};

export function hasPermission(
  user: AuthUser | null,
  menu: string,
  action: "create" | "view" | "update" | "delete" | "reallocate" = "view",
) {
  if (user?.role === "Super Admin") return true;
  const normalizeMenu = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
  const expectedMenu = normalizeMenu(menu);
  return user?.permissions?.some(
    (permission) => normalizeMenu(permission.menu) === expectedMenu && (action === "reallocate" ? permission.can_reallocate : permission[action]),
  ) ?? false;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const sessionChange = useRef(0);
  const authTransition = useRef(false);
  const refreshInFlight = useRef<Promise<void> | null>(null);

  const refreshUser = useCallback(async () => {
    const token = getAuthToken();
    if (!token || authTransition.current) return;
    if (refreshInFlight.current) return refreshInFlight.current;

    const revision = sessionChange.current;
    const pending = (async () => {
      try {
        const currentUser = await getCurrentUser();
        if (revision === sessionChange.current && getAuthToken()) setUser(currentUser);
      } catch (error) {
        // A connection error or an outdated response does not end the session.
        if (revision === sessionChange.current && getAuthToken() === token &&
          error instanceof ApiRequestError && error.status === 401) {
          setAuthToken(null);
          setUser(null);
        }
      }
    })();
    refreshInFlight.current = pending;
    try {
      await pending;
    } finally {
      if (refreshInFlight.current === pending) refreshInFlight.current = null;
    }
  }, []);

  useEffect(() => {
    void refreshUser().finally(() => setIsLoading(false));
  }, [refreshUser]);

  useEffect(() => {
    const refreshWhenActive = () => {
      if (document.visibilityState === "visible") void refreshUser();
    };
    window.addEventListener("focus", refreshWhenActive);
    window.addEventListener("online", refreshWhenActive);
    document.addEventListener("visibilitychange", refreshWhenActive);
    window.addEventListener("auth:permissions-updated", refreshWhenActive);
    window.addEventListener("auth:check-session", refreshWhenActive);
    const interval = window.setInterval(refreshWhenActive, 60_000);
    return () => {
      window.removeEventListener("focus", refreshWhenActive);
      window.removeEventListener("online", refreshWhenActive);
      document.removeEventListener("visibilitychange", refreshWhenActive);
      window.removeEventListener("auth:permissions-updated", refreshWhenActive);
      window.removeEventListener("auth:check-session", refreshWhenActive);
      window.clearInterval(interval);
    };
  }, [refreshUser]);

  const signIn = async (identifier: string, password: string) => {
    sessionChange.current += 1;
    authTransition.current = true;
    try {
      const authenticatedUser = await loginRequest(identifier, password);
      setUser(authenticatedUser);
    } finally {
      authTransition.current = false;
    }
  };

  const signOut = async () => {
    sessionChange.current += 1;
    authTransition.current = true;
    try {
      await logoutRequest();
    } finally {
      setUser(null);
      setAuthToken(null);
      authTransition.current = false;
    }
  };

  return (
    <AuthContext.Provider value={{ user, isLoading, refreshUser, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
}
