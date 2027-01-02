import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { AuthCard } from "../components/auth/AuthCard";
import { reloadUser, verifyEmail } from "../lib/auth";
import { takeFragmentToken } from "../lib/fragmentToken";

type Outcome = "checking" | "done" | "failed";

/** Opened from the confirmation email. Works whether or not the person is signed in. */
export function VerifyEmailPage() {
  const { user } = useAuth();
  const [outcome, setOutcome] = useState<Outcome>("checking");
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    // StrictMode runs effects twice in development; the token works only once.
    if (started.current) return;
    started.current = true;
    const token = takeFragmentToken();
    if (!token) {
      setOutcome("failed");
      return;
    }
    verifyEmail(token)
      .then(() => {
        setOutcome("done");
        void reloadUser();
      })
      .catch((caught: unknown) => {
        setError(caught instanceof Error ? caught.message : null);
        setOutcome("failed");
      });
  }, []);

  const next = user ? { to: "/chat", label: "Go to your chats" } : { to: "/login", label: "Sign in" };

  if (outcome === "checking") {
    return (
      <AuthCard title="Confirming your email">
        <p className="muted auth-status">One moment…</p>
      </AuthCard>
    );
  }
  return outcome === "done" ? (
    <AuthCard title="Email confirmed" description="Thanks, your address is confirmed.">
      <Link className="primary-action" to={next.to} replace>
        {next.label}
      </Link>
    </AuthCard>
  ) : (
    <AuthCard
      title="This link doesn't work"
      description={error ?? "Confirmation links work once and for a limited time. You can send a new one from Settings."}
    >
      <Link className="primary-action" to={user ? "/settings" : "/login"} replace>
        {user ? "Open Settings" : "Back to sign-in"}
      </Link>
    </AuthCard>
  );
}
