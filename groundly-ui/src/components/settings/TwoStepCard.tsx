import { ShieldCheck } from "lucide-react";
import { type FormEvent, useState } from "react";
import { useAuth } from "../../auth/AuthContext";
import { newRecoveryCodes, startTwoStepSetup, turnOffTwoStep, turnOnTwoStep, type TwoStepSetup } from "../../lib/accountApi";
import { reloadUser } from "../../lib/auth";
import { RecoveryCodesBox } from "./RecoveryCodesBox";

type Step = "idle" | "scan" | "off" | "newCodes";

/** Turns two-step sign-in with an authenticator app on and off, and makes new recovery codes. */
export function TwoStepCard() {
  const { user, settings } = useAuth();
  const [step, setStep] = useState<Step>("idle");
  const [setup, setSetup] = useState<TwoStepSetup | null>(null);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!user) return null;
  if (!settings.twoStepAvailable) {
    return <p className="muted">Two-step sign-in is not set up on this server.</p>;
  }
  const on = Boolean(user.twoStepEnabled);

  const reset = () => {
    setStep("idle");
    setCode("");
    setPassword("");
    setError(null);
  };

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const begin = () =>
    run(async () => {
      setSetup(await startTwoStepSetup());
      setCode("");
      setStep("scan");
    });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      if (step === "scan") {
        setCodes(await turnOnTwoStep(code));
        setSetup(null);
      } else if (step === "off") {
        await turnOffTwoStep({ password, code });
      } else if (step === "newCodes") {
        setCodes(await newRecoveryCodes(code));
      }
      reset();
      await reloadUser();
    });
  };

  return (
    <div className="account-card">
      {codes ? <RecoveryCodesBox codes={codes} onDone={() => setCodes(null)} /> : null}

      <div className="settings-row">
        <div>
          <strong className="with-icon">
            {on ? <ShieldCheck size={15} aria-hidden="true" className="is-on" /> : null}
            {on ? "On" : "Off"}
          </strong>
          <p>{on ? "You'll be asked for a code from your authenticator app when you sign in." : "Ask for a code from an authenticator app, such as Google Authenticator or 1Password, when you sign in."}</p>
        </div>
        {step === "idle" ? (
          on ? (
            <div className="account-form-actions">
              <button type="button" className="secondary-button compact" onClick={() => setStep("newCodes")}>
                New recovery codes
              </button>
              <button type="button" className="secondary-button compact" onClick={() => setStep("off")}>
                Turn off
              </button>
            </div>
          ) : (
            <button type="button" className="primary-action compact" disabled={busy} onClick={() => void begin()}>
              Turn on
            </button>
          )
        ) : null}
      </div>
      {error && step === "idle" ? <p className="share-error" role="alert">{error}</p> : null}

      {step !== "idle" ? (
        <form className="account-form" onSubmit={submit}>
          {step === "scan" && setup ? (
            <div className="two-step-setup">
              <img src={setup.qrCode} alt="QR code to scan with your authenticator app" width={168} height={168} />
              <div>
                <p>Scan this with your authenticator app, then enter the 6-digit code it shows.</p>
                <p className="settings-hint">Can't scan it? Enter this key by hand:</p>
                <code className="setup-key">{setup.setupKey}</code>
              </div>
            </div>
          ) : null}
          {step === "off" && user.hasPassword !== false ? (
            <label>
              <span>Password</span>
              <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required autoFocus />
            </label>
          ) : null}
          <label>
            <span>{step === "scan" ? "Code from the app" : "Code from your app, or a recovery code"}</span>
            <input
              className={step === "scan" ? "code-input" : undefined}
              value={code}
              onChange={(event) => setCode(event.target.value)}
              inputMode={step === "scan" ? "numeric" : "text"}
              autoComplete="one-time-code"
              maxLength={step === "scan" ? 7 : 40}
              required
              autoFocus={step !== "off" || user.hasPassword === false}
            />
          </label>
          {error ? <p className="share-error" role="alert">{error}</p> : null}
          <div className="account-form-actions">
            <button type="button" className="secondary-button compact" onClick={reset}>
              Cancel
            </button>
            <button type="submit" className="primary-action compact" disabled={busy}>
              {busy ? "Checking…" : step === "scan" ? "Turn on" : step === "off" ? "Turn off" : "Make new codes"}
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
