import { KeyRound, Plus, Trash2 } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { type ApiKey, apiKeyTokenUrl, createApiKey, listApiKeys, revokeApiKey } from "../../lib/apiKeysApi";
import { ApiError } from "../../lib/http";
import { CopyButton } from "../ui/CopyButton";
import { EmptyState } from "../ui/EmptyState";

const lifetimes = [
  { label: "30 days", days: 30 },
  { label: "90 days", days: 90 },
  { label: "1 year", days: 365 },
  { label: "Never expires", days: null }
] as const;

const dateFormat: Intl.DateTimeFormatOptions = { dateStyle: "medium" };

function when(value: string) {
  return new Date(value).toLocaleDateString([], dateFormat);
}

function absoluteUrl(path: string) {
  return new URL(path, window.location.origin).toString();
}

/** Personal API keys for scripts and other apps: make one, copy it once, revoke it later. */
export function ApiKeysCard() {
  const [keys, setKeys] = useState<ApiKey[] | null>(null);
  const [name, setName] = useState("");
  const [lifetime, setLifetime] = useState("90");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [newSecret, setNewSecret] = useState<{ name: string; secret: string } | null>(null);

  useEffect(() => {
    let active = true;
    listApiKeys()
      .then((list) => active && setKeys(list))
      .catch((failure: unknown) => {
        if (!active) return;
        if (failure instanceof ApiError && failure.status === 404) setUnavailable(true);
        else setError("API keys could not be loaded right now.");
        setKeys([]);
      });
    return () => {
      active = false;
    };
  }, []);

  async function create(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setBusy(true);
    setError(null);
    try {
      const created = await createApiKey(trimmed, lifetime === "never" ? null : Number(lifetime));
      setKeys((current) => [created.key, ...(current ?? [])]);
      setNewSecret({ name: created.key.name, secret: created.secret });
      setName("");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The key could not be made.");
    } finally {
      setBusy(false);
    }
  }

  async function revoke(key: ApiKey) {
    if (!window.confirm(`Revoke ${key.name}? Anything using this key stops working straight away.`)) return;
    setError(null);
    try {
      await revokeApiKey(key.id);
      setKeys((current) => (current ?? []).filter((item) => item.id !== key.id));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The key could not be revoked.");
    }
  }

  if (unavailable) {
    return <p className="muted">API keys are turned off on this server.</p>;
  }

  const tokenUrl = absoluteUrl(apiKeyTokenUrl);
  const example = `curl -s -X POST ${tokenUrl} \\\n  -H 'Content-Type: application/json' \\\n  -d '{"apiKey":"gly_..."}'`;

  return (
    <div className="api-keys">
      <p className="settings-hint">Let a script or another app ask questions and upload files as you. Keys never have admin rights.</p>

      {newSecret ? (
        <div className="new-key" role="status">
          <div className="new-key-head">
            <KeyRound size={16} aria-hidden="true" />
            <strong>Copy the key for {newSecret.name} now. You won't be able to see it again.</strong>
          </div>
          <div className="new-key-value">
            <code>{newSecret.secret}</code>
            <CopyButton text={newSecret.secret} label="Copy key" showText className="secondary-button compact" />
          </div>
          <button type="button" className="link-button" onClick={() => setNewSecret(null)}>
            I've saved it
          </button>
        </div>
      ) : null}

      <form className="api-key-form" onSubmit={(event) => void create(event)}>
        <input value={name} onChange={(event) => setName(event.target.value)} placeholder="What it's for, like Nightly import" maxLength={100} aria-label="Key name" />
        <select value={lifetime} onChange={(event) => setLifetime(event.target.value)} aria-label="Key lifetime">
          {lifetimes.map((option) => (
            <option key={option.label} value={option.days === null ? "never" : String(option.days)}>
              {option.label}
            </option>
          ))}
        </select>
        <button type="submit" className="primary-action" disabled={busy || !name.trim()}>
          <Plus size={15} aria-hidden="true" />
          Create key
        </button>
      </form>
      {error ? <p className="share-error">{error}</p> : null}

      {keys === null ? (
        <div className="skeleton-stack" aria-label="Loading API keys">
          <span className="skeleton" />
          <span className="skeleton" />
        </div>
      ) : keys.length === 0 ? (
        <EmptyState
          className="is-compact"
          icon={<KeyRound size={16} />}
          title="No API keys yet"
          hint="Create a key above to ask Groundly from your own scripts and tools."
        />
      ) : (
        <ul className="api-key-list">
          {keys.map((key) => (
            <li key={key.id}>
              <div className="api-key-text">
                <strong>{key.name}</strong>
                <span>
                  <code>{key.prefix}…</code> · Made {when(key.createdAt)} · {key.lastUsedAt ? `Last used ${when(key.lastUsedAt)}` : "Never used"} ·{" "}
                  {key.expiresAt ? `Expires ${when(key.expiresAt)}` : "Never expires"}
                </span>
              </div>
              <button type="button" className="icon-button danger" title={`Revoke ${key.name}`} aria-label={`Revoke ${key.name}`} onClick={() => void revoke(key)}>
                <Trash2 size={15} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <details className="api-key-help">
        <summary>How to use a key</summary>
        <p>Swap the key for an access token, then send the token as a Bearer token to the other APIs. Tokens last about 15 minutes; swap the key again when one runs out.</p>
        <pre>
          <code>{example}</code>
        </pre>
      </details>
    </div>
  );
}
