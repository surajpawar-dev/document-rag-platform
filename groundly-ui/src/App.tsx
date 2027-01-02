import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { RequireAuth } from "./auth/RequireAuth";
import { AppShell } from "./components/layout/AppShell";
import { PageLoading } from "./components/ui/PageLoading";
import { pageLoaders } from "./pages/loaders";

// Each page loads when it is first opened, so the sign-in page does not wait for the rest.
const CheckPage = lazy(() => pageLoaders.check().then((module) => ({ default: module.CheckPage })));
const ChatPage = lazy(() => pageLoaders.chat().then((module) => ({ default: module.ChatPage })));
const CollectionsPage = lazy(() => pageLoaders.collections().then((module) => ({ default: module.CollectionsPage })));
const ChangesPage = lazy(() => pageLoaders.changes().then((module) => ({ default: module.ChangesPage })));
const ConflictsPage = lazy(() => pageLoaders.conflicts().then((module) => ({ default: module.ConflictsPage })));
const DocumentsPage = lazy(() => pageLoaders.documents().then((module) => ({ default: module.DocumentsPage })));
const GoogleCallbackPage = lazy(() => import("./pages/GoogleCallbackPage").then((module) => ({ default: module.GoogleCallbackPage })));
const LoginPage = lazy(() => import("./pages/LoginPage").then((module) => ({ default: module.LoginPage })));
const ResetPasswordPage = lazy(() => import("./pages/ResetPasswordPage").then((module) => ({ default: module.ResetPasswordPage })));
const VerifyEmailPage = lazy(() => import("./pages/VerifyEmailPage").then((module) => ({ default: module.VerifyEmailPage })));
const SharedChatPage = lazy(() => import("./pages/SharedChatPage").then((module) => ({ default: module.SharedChatPage })));
const WatchesPage = lazy(() => pageLoaders.watches().then((module) => ({ default: module.WatchesPage })));
const SettingsPage = lazy(() => pageLoaders.settings().then((module) => ({ default: module.SettingsPage })));

export default function App() {
  return (
    <Suspense fallback={<PageLoading />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/login/google" element={<GoogleCallbackPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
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
