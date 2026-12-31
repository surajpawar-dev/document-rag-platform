import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "./AuthContext";

export function RequireAuth({ children }: { children: ReactNode }) {
  const { ready, settings, user } = useAuth();
  const location = useLocation();

  if (!ready) {
    return <div className="auth-loading muted">Loading…</div>;
  }
  if (settings.loginRequired && !user) {
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }
  return <>{children}</>;
}
