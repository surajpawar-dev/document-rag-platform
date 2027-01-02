import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AuthCard } from "../components/auth/AuthCard";
import { resetPassword } from "../lib/auth";
import { takeFragmentToken } from "../lib/fragmentToken";

/** Opened from the reset email: choose a new password. Every signed-in device is signed out. */
export function ResetPasswordPage() {
  const navigate = useNavigate();
  const [token] = useState(takeFragmentToken);
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!token) {
    return (
      <AuthCard title="This link doesn't work" description="Reset links work once and for a short time. Ask for a new one from the sign-in page.">
        <Link className="primary-action" to="/login" replace>
          Back to sign-in
        </Link>
      </AuthCard>
    );
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (password !== repeat) {
      setError("The two passwords don't match.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await resetPassword(token, password);
      navigate("/login", { replace: true, state: { notice: "Your password was changed. Sign in with the new one." } });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The password could not be changed. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard title="Choose a new password" description="Use at least 8 characters. You'll be signed out everywhere else." onSubmit={(event) => void submit(event)}>
      <label>
        <span>New password</span>
        <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" minLength={8} required autoFocus />
      </label>
      <label>
        <span>Type it again</span>
        <input type="password" value={repeat} onChange={(event) => setRepeat(event.target.value)} autoComplete="new-password" minLength={8} required />
      </label>
      {error && (
        <div className="error-box" role="alert">
          {error}
        </div>
      )}
      <button className="primary-action" type="submit" disabled={busy}>
        {busy ? "Please wait…" : "Change password"}
      </button>
      <Link className="link-button" to="/login" replace>
        Back to sign-in
      </Link>
    </AuthCard>
  );
}
