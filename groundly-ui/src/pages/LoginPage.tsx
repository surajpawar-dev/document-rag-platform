import { useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { AuthCard } from "../components/auth/AuthCard";
import { GoogleButton } from "../components/auth/GoogleButton";
import { AuthError, completeTwoStep, forgotPassword, type SignInResult, type TwoStepChallenge } from "../lib/auth";

const googleErrors: Record<string, string> = {
  google_cancelled: "Google sign-in was cancelled.",
  google_expired: "That Google sign-in took too long or was already used. Try again.",
  google_email_unverified: "Google has not verified this email address.",
  google_account_mismatch: "This account is linked to a different Google account.",
  google_no_account: "There is no account for this Google address. Ask an administrator for one.",
  google_domain_not_allowed: "This email domain cannot sign in here.",
  account_disabled: "This account is turned off."
};

type Mode = "signin" | "register" | "forgot" | "forgotSent" | "checkEmail" | "code";

interface LoginState {
  from?: string;
  /** Set by the Google sign-in when the account still needs a code. */
  twoStep?: TwoStepChallenge;
  /** A short note to show once, such as after a password reset. */
  notice?: string;
}

const titles: Record<Mode, { title: string; description: string }> = {
  signin: { title: "Welcome back", description: "Sign in to continue to your chats and documents." },
  register: { title: "Create your account", description: "Start asking questions about your documents." },
  forgot: { title: "Reset your password", description: "Enter your email and we'll send you a link to set a new password." },
  forgotSent: { title: "Check your email", description: "If there's an account for that address, a reset link is on its way." },
  checkEmail: { title: "Confirm your email", description: "We sent you a link. Open it, then sign in here." },
  code: { title: "Two-step sign-in", description: "Enter the 6-digit code from your authenticator app." }
};

export function LoginPage() {
  const { ready, settings, user, login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state as LoginState | null) ?? {};
  const from = state.from ?? "/chat";
  const googleError = new URLSearchParams(location.search).get("error");

  const [mode, setMode] = useState<Mode>(state.twoStep ? "code" : "signin");
  const [challenge, setChallenge] = useState<TwoStepChallenge | null>(state.twoStep ?? null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [code, setCode] = useState("");
  const [useRecoveryCode, setUseRecoveryCode] = useState(false);
  const [notice, setNotice] = useState<string | null>(state.notice ?? null);
  const [error, setError] = useState<string | null>(
    googleError ? (googleErrors[googleError] ?? "Google sign-in did not complete. Try again.") : null
  );
  const [busy, setBusy] = useState(false);

  if (ready && (!settings.loginRequired || user)) {
    return <Navigate to={from} replace />;
  }

  const switchTo = (next: Mode) => {
    setMode(next);
    setError(null);
    setNotice(null);
  };

  const afterSignIn = (result: SignInResult) => {
    if ("twoStep" in result) {
      setChallenge(result.twoStep);
      setCode("");
      switchTo("code");
      return;
    }
    navigate(from, { replace: true });
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === "register") {
        const result = await register(email.trim(), password, displayName.trim());
        if ("checkEmail" in result) {
          setPassword("");
          switchTo("checkEmail");
        } else {
          afterSignIn(result);
        }
      } else if (mode === "forgot") {
        await forgotPassword(email);
        switchTo("forgotSent");
      } else if (mode === "code" && challenge) {
        await completeTwoStep(challenge.challenge, code);
        navigate(from, { replace: true });
      } else {
        afterSignIn(await login(email.trim(), password));
      }
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Sign-in failed. Try again.";
      if (mode === "code" && caught instanceof AuthError && caught.code === "TWO_STEP_SIGN_IN_EXPIRED") {
        setPassword("");
        setChallenge(null);
        switchTo("signin");
      }
      setError(message);
    } finally {
      setBusy(false);
    }
  };

  const { title, description } = titles[mode];
  const showsPasswordForm = mode === "signin" || mode === "register";

  return (
    <AuthCard title={title} description={description} onSubmit={(event) => void submit(event)}>
      {notice ? (
        <div className="notice-box" role="status">
          {notice}
        </div>
      ) : null}

      {mode === "register" && (
        <label>
          <span>Name</span>
          <input value={displayName} onChange={(event) => setDisplayName(event.target.value)} autoComplete="name" />
        </label>
      )}
      {(showsPasswordForm || mode === "forgot") && (
        <label>
          <span>Email</span>
          <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required autoFocus />
        </label>
      )}
      {showsPasswordForm && (
        <div className="auth-field">
          <div className="label-row">
            <label htmlFor="login-password">Password</label>
            {mode === "signin" && (
              <button type="button" className="link-button" onClick={() => switchTo("forgot")}>
                Forgot password?
              </button>
            )}
          </div>
          <input
            id="login-password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={mode === "register" ? "new-password" : "current-password"}
            minLength={mode === "register" ? 8 : undefined}
            required
          />
        </div>
      )}
      {mode === "code" && (
        <label>
          <span>{useRecoveryCode ? "Recovery code" : "Code"}</span>
          <input
            className={useRecoveryCode ? undefined : "code-input"}
            value={code}
            onChange={(event) => setCode(event.target.value)}
            inputMode={useRecoveryCode ? "text" : "numeric"}
            autoComplete="one-time-code"
            pattern={useRecoveryCode ? undefined : "[0-9 ]{6,7}"}
            maxLength={useRecoveryCode ? 40 : 7}
            placeholder={useRecoveryCode ? "xxxxx-xxxxx" : "123456"}
            required
            autoFocus
          />
        </label>
      )}

      {error && (
        <div className="error-box" role="alert">
          {error}
        </div>
      )}

      {mode !== "forgotSent" && mode !== "checkEmail" && (
        <button className="primary-action" type="submit" disabled={busy || !ready}>
          {busy ? "Please wait…" : { signin: "Sign in", register: "Create account", forgot: "Send reset link", code: "Verify" }[mode]}
        </button>
      )}

      {showsPasswordForm && settings.googleEnabled && (
        <>
          <div className="auth-divider">
            <span>or</span>
          </div>
          <GoogleButton redirectPath={from} />
        </>
      )}

      {mode === "code" && (
        <button
          type="button"
          className="link-button"
          onClick={() => {
            setUseRecoveryCode(!useRecoveryCode);
            setCode("");
            setError(null);
          }}
        >
          {useRecoveryCode ? "Use a code from your app" : "Lost your phone? Use a recovery code"}
        </button>
      )}

      {mode === "signin" && settings.registrationEnabled && (
        <button type="button" className="link-button" onClick={() => switchTo("register")}>
          New here? Create an account
        </button>
      )}
      {mode !== "signin" && (
        <button
          type="button"
          className={mode === "forgotSent" || mode === "checkEmail" ? "primary-action" : "link-button"}
          onClick={() => {
            setChallenge(null);
            setCode("");
            switchTo("signin");
          }}
        >
          {mode === "register" ? "Already have an account? Sign in" : "Back to sign-in"}
        </button>
      )}
    </AuthCard>
  );
}
