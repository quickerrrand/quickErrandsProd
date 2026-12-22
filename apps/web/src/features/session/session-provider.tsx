"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ApiError,
  clearStoredSession,
  getStoredUser,
  SESSION_CHANGE_EVENT,
  type ApiUser,
} from "@/lib/api/api-client";
import { authApi } from "@/lib/api/auth.api";

export type SessionStatus =
  | "booting"
  | "authenticated"
  | "guest"
  | "unavailable";

export interface SessionState {
  status: SessionStatus;
  user: ApiUser | null;
}

interface SessionContextValue extends SessionState {
  refresh: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

function isValidUser(value: unknown): value is ApiUser {
  if (!value || typeof value !== "object") return false;
  const user = value as Partial<ApiUser>;
  return (
    typeof user.id === "string" &&
    user.id.length > 0 &&
    typeof user.email === "string" &&
    typeof user.fullName === "string" &&
    Array.isArray(user.roles) &&
    user.roles.every((role) => typeof role === "string") &&
    typeof user.activeRole === "string"
  );
}

function isInvalidSessionError(error: unknown) {
  return error instanceof ApiError && (error.status === 401 || error.status === 403);
}

/** Resolves the next session state, or null when a newer request superseded this one. */
async function resolveSession(isCurrent: () => boolean): Promise<SessionState | null> {
  const cachedUser = getStoredUser();
  try {
    const user = await authApi.getMe();
    if (!isCurrent()) return null;
    if (!isValidUser(user)) {
      clearStoredSession();
      return { status: "guest", user: null };
    }
    return { status: "authenticated", user };
  } catch (error) {
    if (!isCurrent()) return null;
    if (isInvalidSessionError(error) || !isValidUser(cachedUser)) {
      clearStoredSession();
      return { status: "guest", user: null };
    }
    return { status: "unavailable", user: cachedUser };
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({
    status: "booting",
    user: null,
  });
  const requestVersion = useRef(0);

  const refresh = useCallback(() => {
    const version = ++requestVersion.current;
    const isCurrent = () => requestVersion.current === version;
    // setState only in the promise callback so effects never update state synchronously.
    return resolveSession(isCurrent).then((next) => {
      if (next && isCurrent()) setState(next);
    });
  }, []);

  useEffect(() => {
    void refresh();
    return () => {
      requestVersion.current += 1;
    };
  }, [refresh]);

  useEffect(() => {
    const onSessionChange = (event: Event) => {
      if ((event as CustomEvent<"updated" | "cleared">).detail === "cleared") {
        requestVersion.current += 1;
        setState({ status: "guest", user: null });
        return;
      }
      void refresh();
    };
    window.addEventListener(SESSION_CHANGE_EVENT, onSessionChange);
    return () => window.removeEventListener(SESSION_CHANGE_EVENT, onSessionChange);
  }, [refresh]);

  const value = useMemo(() => ({ ...state, refresh }), [refresh, state]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

/** For providers that may render outside SessionProvider (isolated tests). */
export function useOptionalSession(): SessionContextValue | null {
  return useContext(SessionContext);
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) {
    throw new Error("useSession must be used within SessionProvider");
  }
  return value;
}

