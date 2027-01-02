import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AuthCard } from "../components/auth/AuthCard";
import { exchangeGoogleCode } from "../lib/auth";

/** The auth service sends the browser here after Google, with a one-time code in the fragment. */
export function GoogleCallbackPage() {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    // StrictMode runs effects twice in development; the code works only once.
    if (started.current) return;
    started.current = true;

    const code = new URLSearchParams(window.location.hash.slice(1)).get("code");
    // Drop the code from the address bar and history straight away.
    window.history.replaceState(null, "", window.location.pathname);
    if (!code) {
      setError("Google sign-in did not complete. Try again.");
      return;
    }
    exchangeGoogleCode(code)
      .then(({ redirectPath, result }) => {
        const from = redirectPath || "/chat";
        if ("twoStep" in result) {
          navigate("/login", { replace: true, state: { from, twoStep: result.twoStep } });
        } else {
          navigate(from, { replace: true });
        }
      })
      .catch((caught: unknown) =>
        setError(caught instanceof Error ? caught.message : "Google sign-in did not complete. Try again.")
      );
  }, [navigate]);

  return error ? (
    <AuthCard title="Google sign-in did not finish">
      <div className="error-box" role="alert">
        {error}
      </div>
      <Link className="primary-action" to="/login" replace>
        Back to sign-in
      </Link>
    </AuthCard>
  ) : (
    <AuthCard title="Signing you in">
      <p className="muted auth-status">Finishing your Google sign-in…</p>
    </AuthCard>
  );
}
