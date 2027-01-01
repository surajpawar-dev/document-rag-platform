import { CiteMark } from "../components/brand/CiteMark";
import { markSizeFor } from "../components/brand/brandSize";
import { Wordmark } from "../components/brand/Wordmark";
import { useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { googleSignInUrl } from "../lib/auth";

/** Height of the name's capitals on the sign-in card; the mark is sized to match. */
const BRAND_CAPS = 17;

const googleErrors: Record<string, string> = {
  google_cancelled: "Google sign-in was cancelled.",
  google_expired: "That Google sign-in took too long or was already used. Try again.",
  google_email_unverified: "Google has not verified this email address.",
  google_account_mismatch: "This account is linked to a different Google account.",
  google_no_account: "There is no account for this Google address. Ask an administrator for one.",
  google_domain_not_allowed: "This email domain cannot sign in here.",
  account_disabled: "This account is turned off."
};

type Mode = "signin" | "register";

export function LoginPage() {
  const { ready, settings, user, login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? "/chat";
  const googleError = new URLSearchParams(location.search).get("error");

  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState<string | null>(
    googleError ? (googleErrors[googleError] ?? "Google sign-in did not complete. Try again.") : null
  );
  const [busy, setBusy] = useState(false);

  if (ready && (!settings.loginRequired || user)) {
    return <Navigate to={from} replace />;
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === "register") {
        await register(email.trim(), password, displayName.trim());
      } else {
        await login(email.trim(), password);
      }
      navigate(from, { replace: true });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Sign-in failed. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <form className="auth-card glass-panel" onSubmit={submit}>
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <CiteMark size={markSizeFor(BRAND_CAPS)} />
          </span>
          <span className="brand-name">
            <Wordmark capHeight={BRAND_CAPS} />
          </span>
        </div>
        <div className="auth-title">
          <h1>{mode === "register" ? "Create your account" : "Welcome back"}</h1>
          <p>{mode === "register" ? "Start asking questions about your documents." : "Sign in to continue to your chats and documents."}</p>
        </div>

        {mode === "register" && (
          <label>
            <span>Name</span>
            <input value={displayName} onChange={(event) => setDisplayName(event.target.value)} autoComplete="name" />
          </label>
        )}
        <label>
          <span>Email</span>
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            required
            autoFocus
          />
        </label>
        <label>
          <span>Password</span>
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={mode === "register" ? "new-password" : "current-password"}
            minLength={mode === "register" ? 8 : undefined}
            required
          />
        </label>

        {error && <div className="error-box">{error}</div>}

        <button className="primary-action" type="submit" disabled={busy || !ready}>
          {busy ? "Please wait…" : mode === "register" ? "Create account" : "Sign in"}
        </button>

        {settings.googleEnabled && (
          <>
            <div className="auth-divider">
              <span>or</span>
            </div>
            <a className="google-button" href={googleSignInUrl(from)}>
              <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z" />
                <path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z" />
                <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
              </svg>
              Sign in with Google
            </a>
          </>
        )}

        {settings.registrationEnabled && (
          <button
            type="button"
            className="link-button"
            onClick={() => {
              setMode(mode === "register" ? "signin" : "register");
              setError(null);
            }}
          >
            {mode === "register" ? "Already have an account? Sign in" : "New here? Create an account"}
          </button>
        )}
      </form>
    </div>
  );
}
