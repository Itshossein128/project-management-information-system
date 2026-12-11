import { retainStatusUndoStateForUser } from "@/app/lib/project-status-undo-state";
import { clearProjectSessionQueries } from "@/app/lib/react-query";
import { retainRestoreAttemptsForUser } from "@/app/lib/project-archive-restore-pending";
import { CANONICAL_SPECIALTY_UNITS } from "@/config/business-departments.config";
import { ROLES } from "@/config/roles";
import * as React from "react";
import { matchPath } from "react-router";
import { apiJson, restoreSessionFromServer } from "src/app/lib/api-client";
import {
  clearStoredAuth,
  getStoredAccessToken,
  getStoredActorId,
  getStoredRefreshToken,
  hasStoredSession,
  setStoredAuth,
  subscribeAuthStorage,
  syncAuthCookieFromStorage,
} from "src/app/lib/auth-storage";
import type { AuthUser } from "src/app/lib/auth-types";
import { PATHS } from "src/app/routeVars";

interface LoginCredentials {
  phone_number?: string;
  username?: string;
  password: string;
}

interface RegisterCredentials {
  phone_number: string;
  first_name: string;
  last_name: string;
  password: string;
  password_confirm: string;
}

interface AuthApiResponse {
  access: string;
  refresh: string;
  user: AuthUser;
}

interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (creds: LoginCredentials) => Promise<void>;
  register: (creds: RegisterCredentials) => Promise<void>;
  establishSession: (data: AuthApiResponse) => void;
  logout: () => Promise<void>;
  hasRole: (role: ROLES) => boolean;
  restoreSession: () => Promise<void>;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

function normalizeRoles(roles: string[] | undefined): ROLES[] {
  if (!roles) return [];
  const validRoles = Object.values(ROLES);
  return roles.filter((r): r is ROLES => validRoles.includes(r as ROLES));
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // SSR and the first client render must agree. Restore browser-only storage
  // after mounting and keep protected UI hidden until the server validates it.
  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  // Offline/unit-report queues are actor-scoped (see offlineWrite/offlineDB).
  // On account switch or logout, clear project session queries so the next
  // account cannot submit or display the previous actor's queued work.
  const queryActor = React.useRef(user?.id);
  const prepareQueryActor = React.useCallback((next?: string) => {
    if (queryActor.current !== next) {
      clearProjectSessionQueries();
      queryActor.current = next;
    }
  }, []);

  React.useEffect(() => {
    if (!isLoading) { retainRestoreAttemptsForUser(user?.id); retainStatusUndoStateForUser(user?.id); }
  }, [user?.id, isLoading]);

  const completeSession = React.useCallback((data: AuthApiResponse) => {
    const raw = data.user as AuthUser & { groups?: string[] };
    const userWithRoles: AuthUser = {
      ...data.user,
      id: String(data.user.id),
      roles: normalizeRoles(raw.roles ?? raw.groups ?? []),
    };
    retainRestoreAttemptsForUser(userWithRoles.id);
    retainStatusUndoStateForUser(userWithRoles.id);
    prepareQueryActor(userWithRoles.id);
    setStoredAuth({ access: data.access, refresh: data.refresh }, userWithRoles);
    setUser(userWithRoles);
  }, [prepareQueryActor]);

  const login = React.useCallback(async (creds: LoginCredentials) => {
    setIsLoading(true);
    try {
      const data = await apiJson<AuthApiResponse>("/auth/login/", {
        method: "POST",
        body: JSON.stringify(creds),
      });
      completeSession(data);
    } finally {
      setIsLoading(false);
    }
  }, [completeSession]);

  const register = React.useCallback(async (creds: RegisterCredentials) => {
    setIsLoading(true);
    try {
      const data = await apiJson<AuthApiResponse>("/auth/register/", {
        method: "POST",
        body: JSON.stringify(creds),
      });
      completeSession(data);
    } finally {
      setIsLoading(false);
    }
  }, [completeSession]);

  const logout = React.useCallback(async () => {
    const refresh = getStoredRefreshToken();
    if (refresh) {
      try {
        await apiJson("/auth/logout/", {
          method: "POST",
          body: JSON.stringify({ refresh }),
        });
      } catch {
        /* ignore */
      }
    }
    retainRestoreAttemptsForUser();
    retainStatusUndoStateForUser();
    clearStoredAuth();
    prepareQueryActor();
    setUser(null);
  }, [prepareQueryActor]);

  const hasRole = React.useCallback(
    (role: ROLES) => (user?.roles ?? []).includes(role),
    [user?.roles],
  );

  const restoreSession = React.useCallback(async () => {
    const unitRoute = matchPath(`/${PATHS.PROJECT}/:projectId/:unit`, window.location.pathname);
    const isUnitReport = CANONICAL_SPECIALTY_UNITS.some((unit) => unit === unitRoute?.params.unit);
    const actor = getStoredActorId();
    const profile = await restoreSessionFromServer(isUnitReport);
    if (actor !== getStoredActorId()) return;
    if (profile) {
      const withRoles: AuthUser = {
        ...profile,
        id: String(profile.id),
        roles: normalizeRoles(profile.roles ?? (profile as AuthUser & { groups?: string[] }).groups),
      };
      prepareQueryActor(withRoles.id);
      setUser(withRoles);
      const access = getStoredAccessToken();
      const refresh = getStoredRefreshToken();
      if (access && refresh) {
        setStoredAuth({ access, refresh }, withRoles);
      }
    } else {
      prepareQueryActor();
      setUser(null);
    }
  }, [prepareQueryActor]);

  React.useEffect(() => {
    // Keep SSR cookie aligned with localStorage so hard reloads don't bounce to /login.
    syncAuthCookieFromStorage();
  }, []);

  React.useEffect(() => {
    if (!hasStoredSession()) {
      setIsLoading(false);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        await restoreSession();
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [restoreSession]);

  React.useEffect(() => {
    // api-client clearAuth() wipes storage without going through logout(); keep React state in sync.
    // Sync immediately in case a 401 cleared storage before this effect subscribed.
    const syncFromStorage = () => {
      if (!hasStoredSession()) {
        prepareQueryActor();
        setUser(null);
      }
    };
    syncFromStorage();
    return subscribeAuthStorage(syncFromStorage);
  }, [prepareQueryActor]);

  const value: AuthContextValue = {
    user,
    isAuthenticated: !!user,
    isLoading,
    login,
    register,
    establishSession: completeSession,
    logout,
    hasRole,
    restoreSession,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
