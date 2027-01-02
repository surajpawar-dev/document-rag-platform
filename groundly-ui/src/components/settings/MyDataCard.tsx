import { Download, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import { deleteAccount, downloadMyData } from "../../lib/accountApi";
import { clearSession } from "../../lib/auth";

/** Download everything kept about you, or delete the account and all of it. */
export function MyDataCard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!user) return null;
  const hasPassword = user.hasPassword !== false;
  const confirmWord = "DELETE";

  async function download() {
    setDownloading(true);
    setDownloadError(null);
    try {
      await downloadMyData();
    } catch (failure) {
      setDownloadError(failure instanceof Error ? failure.message : "Your data could not be downloaded.");
    } finally {
      setDownloading(false);
    }
  }

  async function remove(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { everythingDeleted } = await deleteAccount({ password, code });
      clearSession();
      navigate("/login", {
        replace: true,
        state: {
          notice: everythingDeleted
            ? "Your account and everything in it were deleted."
            : "Your account was deleted. A few files were still being read; they'll be removed by an administrator."
        }
      });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The account could not be deleted.");
      setBusy(false);
    }
  }

  return (
    <div className="account-card">
      <div className="settings-row">
        <div>
          <strong>Download your data</strong>
          <p>Your account, documents, collections, chats and answers, in one JSON file.</p>
        </div>
        <button type="button" className="secondary-button compact" disabled={downloading} onClick={() => void download()}>
          <Download size={14} aria-hidden="true" />
          {downloading ? "Preparing…" : "Download"}
        </button>
      </div>
      {downloadError ? <p className="share-error" role="alert">{downloadError}</p> : null}

      <div className="settings-row">
        <div>
          <strong>Delete your account</strong>
          <p>Removes your account, documents, collections, chats and answers for good.</p>
        </div>
        {!deleting ? (
          <button type="button" className="secondary-button compact danger-text" onClick={() => setDeleting(true)}>
            <Trash2 size={14} aria-hidden="true" />
            Delete
          </button>
        ) : null}
      </div>
      {deleting ? (
        <form className="account-form is-danger" onSubmit={(event) => void remove(event)}>
          <p>This can't be undone. Download your data first if you want a copy.</p>
          {hasPassword ? (
            <label>
              <span>Password</span>
              <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required autoFocus />
            </label>
          ) : (
            <p className="settings-hint">If you signed in more than 10 minutes ago, sign out and in again first.</p>
          )}
          {user.twoStepEnabled ? (
            <label>
              <span>Code from your app, or a recovery code</span>
              <input value={code} onChange={(event) => setCode(event.target.value)} autoComplete="one-time-code" maxLength={40} required />
            </label>
          ) : null}
          <label>
            <span>Type {confirmWord} to confirm</span>
            <input value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" required />
          </label>
          {error ? <p className="share-error" role="alert">{error}</p> : null}
          <div className="account-form-actions">
            <button type="button" className="secondary-button compact" onClick={() => { setDeleting(false); setError(null); setTyped(""); }}>
              Cancel
            </button>
            <button type="submit" className="primary-action compact is-danger" disabled={busy || typed.trim() !== confirmWord}>
              {busy ? "Deleting…" : "Delete my account"}
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
