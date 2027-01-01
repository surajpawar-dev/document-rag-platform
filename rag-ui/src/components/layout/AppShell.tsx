import { Suspense } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { useTheme } from "../../hooks/useTheme";
import { ErrorBoundary } from "../ui/ErrorBoundary";
import { PageLoading } from "../ui/PageLoading";
import { Sidebar } from "./Sidebar";

export function AppShell() {
  useTheme();
  const { pathname } = useLocation();

  return (
    <div className="app-shell">
      <Sidebar />
      <main className="main-surface">
        {/* Keyed by page, so a failed page is shown again once the person moves to another. */}
        <ErrorBoundary key={pathname}>
          <Suspense fallback={<PageLoading />}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </main>
    </div>
  );
}
