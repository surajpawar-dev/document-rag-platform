import { Monitor, Moon, Sun } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { AccountCard } from "../components/settings/AccountCard";
import { ApiKeysCard } from "../components/settings/ApiKeysCard";
import { MyDataCard } from "../components/settings/MyDataCard";
import { SharedLinksCard } from "../components/settings/SharedLinksCard";
import { TwoStepCard } from "../components/settings/TwoStepCard";
import { UsageCard } from "../components/settings/UsageCard";
import { VoiceCard } from "../components/settings/VoiceCard";
import { PageHeader } from "../components/ui/PageHeader";
import { type Theme, useTheme } from "../hooks/useTheme";
import { apiConfig } from "../lib/config";

const themes: Array<{ value: Theme; label: string; icon: typeof Sun }> = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon }
];

export function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const { user } = useAuth();

  return (
    <div className="page-stack narrow">
      <PageHeader title="Settings" description="Your account, sign-in, voice, usage, API keys, your data and how the app looks." />

      {user ? (
        <>
          <section className="settings-section">
            <h2>Account</h2>
            <AccountCard />
          </section>
          <section className="settings-section">
            <h2>Two-step sign-in</h2>
            <TwoStepCard />
          </section>
        </>
      ) : null}

      <section className="settings-section">
        <h2>Appearance</h2>
        <div className="settings-row">
          <div>
            <strong>Theme</strong>
            <p>Dark is easier on the eyes at night.</p>
          </div>
          <div className="segmented" role="radiogroup" aria-label="Theme">
            {themes.map(({ value, label, icon: Icon }) => (
              <button type="button" key={value} role="radio" aria-checked={theme === value} className={theme === value ? "active" : ""} onClick={() => setTheme(value)}>
                <Icon size={15} aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="settings-section">
        <h2>Voice</h2>
        <VoiceCard />
      </section>

      <section className="settings-section">
        <h2>Usage</h2>
        <UsageCard />
      </section>

      <section className="settings-section">
        <h2>Shared links</h2>
        <SharedLinksCard />
      </section>

      {user ? (
        <section className="settings-section">
          <h2>API keys</h2>
          <ApiKeysCard />
        </section>
      ) : null}

      {user ? (
        <section className="settings-section">
          <h2>Your data</h2>
          <MyDataCard />
        </section>
      ) : null}

      <section className="settings-section">
        <h2>How search works</h2>
        <ul className="settings-notes">
          <li>
            <strong>General AI</strong> answers from the model alone, without searching your files.
          </li>
          <li>
            <strong>All documents, specific documents and collections</strong> search your files first and cite the passages they used.
          </li>
          <li>
            <strong>Collections</strong> can be shared with a teammate by their sign-in email. They can search it; only you can change it.
          </li>
          <li>
            <strong>Limits:</strong> each person has a daily limit on questions and uploads, and a total storage limit.
          </li>
        </ul>
      </section>

      <details className="settings-section settings-details">
        <summary>
          <Monitor size={15} aria-hidden="true" />
          Connection details
        </summary>
        <dl className="settings-dl">
          <dt>Questions</dt>
          <dd>{apiConfig.queryBase}/api/v1/query/stream</dd>
          <dt>Uploads</dt>
          <dd>{apiConfig.uploadBase}/api/uploads</dd>
          <dt>Documents</dt>
          <dd>{apiConfig.documentsBase}/documents</dd>
          <dt>Search index</dt>
          <dd>{apiConfig.embeddingBase}/api/v1/embeddings</dd>
        </dl>
      </details>
    </div>
  );
}
