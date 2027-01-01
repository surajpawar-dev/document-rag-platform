import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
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
      .then((redirectPath) => navigate(redirectPath || "/chat", { replace: true }))
      .catch((caught: unknown) =>
        setError(caught instanceof Error ? caught.message : "Google sign-in did not complete. Try again.")
      );
  }, [navigate]);

  return (
    <div className="auth-page">
      <div className="auth-card glass-panel">
        {error ? (
          <>
            <div className="error-box">{error}</div>
            <Link className="primary-action" to="/login" replace>
              Back to sign-in
            </Link>
          </>
        ) : (
          <p className="muted">Signing you in with Google…</p>
        )}
      </div>
    </div>
  );
}
