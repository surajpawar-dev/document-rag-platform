import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { RequireAuth } from "./auth/RequireAuth";
import { AppShell } from "./components/layout/AppShell";
import { PageLoading } from "./components/ui/PageLoading";

// Each page loads when it is first opened, so the sign-in page does not wait for the rest.
const CheckPage = lazy(() => import("./pages/CheckPage").then((module) => ({ default: module.CheckPage })));
const ChatPage = lazy(() => import("./pages/ChatPage").then((module) => ({ default: module.ChatPage })));
const CollectionsPage = lazy(() => import("./pages/CollectionsPage").then((module) => ({ default: module.CollectionsPage })));
const ChangesPage = lazy(() => import("./pages/ChangesPage").then((module) => ({ default: module.ChangesPage })));
const ConflictsPage = lazy(() => import("./pages/ConflictsPage").then((module) => ({ default: module.ConflictsPage })));
const DocumentsPage = lazy(() => import("./pages/DocumentsPage").then((module) => ({ default: module.DocumentsPage })));
const GoogleCallbackPage = lazy(() => import("./pages/GoogleCallbackPage").then((module) => ({ default: module.GoogleCallbackPage })));
const LoginPage = lazy(() => import("./pages/LoginPage").then((module) => ({ default: module.LoginPage })));
const SharedChatPage = lazy(() => import("./pages/SharedChatPage").then((module) => ({ default: module.SharedChatPage })));
const WatchesPage = lazy(() => import("./pages/WatchesPage").then((module) => ({ default: module.WatchesPage })));
const SettingsPage = lazy(() => import("./pages/SettingsPage").then((module) => ({ default: module.SettingsPage })));

export default function App() {
  return (
    <Suspense fallback={<PageLoading />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/login/google" element={<GoogleCallbackPage />} />
        <Route path="/share/:token" element={<SharedChatPage />} />
        <Route
          element={
            <RequireAuth>
              <AppShell />
            </RequireAuth>
          }
        >
          <Route index element={<Navigate to="/chat" replace />} />
          <Route path="/chat" element={<ChatPage />} />
          <Route path="/check" element={<CheckPage />} />
          <Route path="/conflicts" element={<ConflictsPage />} />
          <Route path="/documents" element={<DocumentsPage />} />
          <Route path="/documents/:id/changes" element={<ChangesPage />} />
          <Route path="/collections" element={<CollectionsPage />} />
          <Route path="/watched" element={<WatchesPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/chat" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
