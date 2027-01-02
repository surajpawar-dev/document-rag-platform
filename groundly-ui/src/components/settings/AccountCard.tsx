import { CheckCircle2, MailWarning } from "lucide-react";
import { type FormEvent, useState } from "react";
import { useAuth } from "../../auth/AuthContext";
import { changePassword, resendEmailCheck } from "../../lib/accountApi";

/** Who is signed in, whether the email is confirmed, and changing the password. */
export function AccountCard() {
  const { user } = useAuth();
  const [resent, setResent] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (!user) return null;
  const hasPassword = user.hasPassword !== false;

  async function resend() {
    setResent(null);
    try {
      await resendEmailCheck();
      setResent(`We sent a new link to ${user?.email}.`);
    } catch (failure) {
      setResent(failure instanceof Error ? failure.message : "The email could not be sent. Try again later.");
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (next !== repeat) {
      setError("The two new passwords don't match.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await changePassword(hasPassword ? current : undefined, next);
      setChanging(false);
      setDone(true);
      setCurrent("");
      setNext("");
      setRepeat("");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The password could not be changed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="account-card">
      <div className="settings-row">
        <div>
          <strong>{user.displayName || user.email}</strong>
          {user.displayName ? <p>{user.email}</p> : null}
        </div>
        {user.emailVerified === false ? (
          <span className="account-flag is-warning">
            <MailWarning size={14} aria-hidden="true" />
            Email not confirmed
          </span>
        ) : user.emailVerified ? (
          <span className="account-flag">
            <CheckCircle2 size={14} aria-hidden="true" />
            Email confirmed
          </span>
        ) : null}
      </div>
      {user.emailVerified === false ? (
        <div className="settings-row">
          <p className="settings-hint">{resent ?? "Confirm your address so you can reset your password if you forget it."}</p>
          <button type="button" className="secondary-button compact" onClick={() => void resend()}>
            Send the link again
          </button>
        </div>
      ) : null}

      <div className="settings-row">
        <div>
          <strong>Password</strong>
          <p>{done ? "Changed. Other devices were signed out." : hasPassword ? "Signed-in devices other than this one are signed out when you change it." : "You sign in with Google. Add a password to sign in with your email too."}</p>
        </div>
        {!changing ? (
          <button type="button" className="secondary-button compact" onClick={() => { setChanging(true); setDone(false); }}>
            {hasPassword ? "Change" : "Add a password"}
          </button>
        ) : null}
      </div>
      {changing ? (
        <form className="account-form" onSubmit={(event) => void submit(event)}>
          {hasPassword ? (
            <label>
              <span>Current password</span>
              <input type="password" value={current} onChange={(event) => setCurrent(event.target.value)} autoComplete="current-password" required autoFocus />
            </label>
          ) : (
            <p className="settings-hint">If you signed in more than 10 minutes ago, sign out and in again first.</p>
          )}
          <label>
            <span>New password</span>
            <input type="password" value={next} onChange={(event) => setNext(event.target.value)} autoComplete="new-password" minLength={8} required autoFocus={!hasPassword} />
          </label>
          <label>
            <span>Type it again</span>
            <input type="password" value={repeat} onChange={(event) => setRepeat(event.target.value)} autoComplete="new-password" minLength={8} required />
          </label>
          {error ? <p className="share-error" role="alert">{error}</p> : null}
          <div className="account-form-actions">
            <button type="button" className="secondary-button compact" onClick={() => { setChanging(false); setError(null); }}>
              Cancel
            </button>
            <button type="submit" className="primary-action compact" disabled={busy}>
              {busy ? "Saving…" : "Save password"}
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
