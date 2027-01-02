import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  currentUser,
  fetchAuthSettings,
  login as loginRequest,
  logout as logoutRequest,
  onSessionChange,
  refreshSession,
  register as registerRequest,
  type AuthSettings,
  type AuthUser,
  type SignInResult
} from "../lib/auth";

interface AuthState {
  /** False until the auth settings and any saved session have been checked. */
  ready: boolean;
  settings: AuthSettings;
  user: AuthUser | null;
  login: (email: string, password: string) => Promise<SignInResult>;
  register: (email: string, password: string, displayName?: string) => Promise<SignInResult | { checkEmail: true }>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<AuthSettings>({
    loginRequired: false,
    registrationEnabled: false,
    googleEnabled: false,
    twoStepAvailable: false,
    emailCheckRequired: false
  });
  const [user, setUser] = useState<AuthUser | null>(currentUser());

  useEffect(() => onSessionChange(setUser), []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const loaded = await fetchAuthSettings();
      // A saved session gets a fresh access token now, so the first page load is not refused.
      if (loaded.loginRequired && currentUser()) {
        await refreshSession();
      }
      if (!cancelled) {
        setSettings(loaded);
        setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback((email: string, password: string) => loginRequest(email, password), []);

  const register = useCallback(
    (email: string, password: string, displayName?: string) => registerRequest(email, password, displayName),
    []
  );

  const logout = useCallback(async () => {
    await logoutRequest();
  }, []);

  const value = useMemo(
    () => ({ ready, settings, user, login, register, logout }),
    [ready, settings, user, login, register, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return value;
}
