import { readProblem } from "./problem";
import { apiConfig } from "./config";
import { type SendOptions, type SentResponse, sendWithProgress } from "./sendWithProgress";
import { markSplashDue } from "./splash";

export interface AuthUser {
  id: string;
  email: string;
  displayName?: string | null;
  roles: string[];
}

export interface AuthSettings {
  loginRequired: boolean;
  registrationEnabled: boolean;
  googleEnabled: boolean;
}

interface TokenResponse {
  accessToken: string;
  tokenType: string;
  expiresIn: number;
  refreshToken: string;
  user: AuthUser;
}

interface StoredSession {
  refreshToken: string;
  user: AuthUser;
}

export class AuthError extends Error {
  constructor(
    message: string,
    public readonly status?: number
  ) {
    super(message);
    this.name = "AuthError";
  }
}

const sessionKey = "groundly.session";
const authUrl = (path: string) => `${apiConfig.authBase}/api/v1/auth${path}`;

let accessToken: string | null = null;
let accessTokenExpiresAt = 0;
let refreshInFlight: Promise<boolean> | null = null;
const listeners = new Set<(user: AuthUser | null) => void>();

function readSession(): StoredSession | null {
  try {
    const value = localStorage.getItem(sessionKey);
    return value ? (JSON.parse(value) as StoredSession) : null;
  } catch {
    return null;
  }
}

function notify(user: AuthUser | null) {
  listeners.forEach((listener) => listener(user));
}

function storeTokens(tokens: TokenResponse) {
  accessToken = tokens.accessToken;
  // Renew 30 seconds early so a request never leaves with a token about to expire.
  accessTokenExpiresAt = Date.now() + Math.max(tokens.expiresIn - 30, 5) * 1000;
  localStorage.setItem(sessionKey, JSON.stringify({ refreshToken: tokens.refreshToken, user: tokens.user }));
  notify(tokens.user);
}

export function clearSession() {
  accessToken = null;
  accessTokenExpiresAt = 0;
  localStorage.removeItem(sessionKey);
  notify(null);
}

export function currentUser(): AuthUser | null {
  return readSession()?.user ?? null;
}

export function onSessionChange(listener: (user: AuthUser | null) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(authUrl(path), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  if (!response.ok) {
    const problem = await readProblem(response, `Request failed with status ${response.status}`);
    throw new AuthError(problem.message, response.status);
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
}

const noLogin: AuthSettings = { loginRequired: false, registrationEnabled: false, googleEnabled: false };

/**
 * Asks the auth service whether sign-in is needed. When the auth service cannot be reached the
 * platform is treated as running without login, which is the local default.
 */
export async function fetchAuthSettings(): Promise<AuthSettings> {
  try {
    const response = await fetch(authUrl("/settings"));
    if (!response.ok) {
      return noLogin;
    }
    const settings = (await response.json()) as Partial<AuthSettings>;
    return { ...noLogin, ...settings };
  } catch {
    return noLogin;
  }
}

export async function login(email: string, password: string) {
  const tokens = await postJson<TokenResponse>("/login", { email, password });
  storeTokens(tokens);
  markSplashDue();
  return tokens.user;
}

export async function register(email: string, password: string, displayName?: string) {
  await postJson<AuthUser>("/register", { email, password, displayName: displayName || undefined });
  return login(email, password);
}

/** Address that starts "Sign in with Google"; the browser comes back to /login/google. */
export function googleSignInUrl(redirectPath: string) {
  return `${apiConfig.authBase}/oauth2/google/authorize?redirect=${encodeURIComponent(redirectPath)}`;
}

/** Swaps the one-time code from the Google sign-in for tokens. Returns the page to open next. */
export async function exchangeGoogleCode(code: string) {
  const result = await postJson<{ tokens: TokenResponse; redirectPath: string }>("/google/exchange", { code });
  storeTokens(result.tokens);
  markSplashDue();
  return result.redirectPath;
}

export async function logout() {
  const refreshToken = readSession()?.refreshToken;
  clearSession();
  if (refreshToken) {
    try {
      await postJson<void>("/logout", { refreshToken });
    } catch {
      // the local session is gone either way
    }
  }
}

/** Gets new tokens with the stored refresh token. Parallel callers share one request. */
export function refreshSession(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;
  const refreshToken = readSession()?.refreshToken;
  if (!refreshToken) return Promise.resolve(false);

  refreshInFlight = postJson<TokenResponse>("/refresh", { refreshToken })
    .then((tokens) => {
      storeTokens(tokens);
      return true;
    })
    .catch((error: unknown) => {
      // Only a refusal ends the session; a network blip keeps it for the next try.
      if (error instanceof AuthError && (error.status === 400 || error.status === 401)) {
        clearSession();
      }
      return false;
    })
    .finally(() => {
      refreshInFlight = null;
    });
  return refreshInFlight;
}

async function validAccessToken(): Promise<string | null> {
  if (accessToken && Date.now() < accessTokenExpiresAt) return accessToken;
  if (!readSession()) return null;
  return (await refreshSession()) ? accessToken : null;
}

function withBearer(init: RequestInit | undefined, token: string | null): RequestInit {
  if (!token) return init ?? {};
  const headers = new Headers(init?.headers);
  headers.set("Authorization", `Bearer ${token}`);
  return { ...init, headers };
}

/**
 * fetch for the platform's own APIs: adds the access token, and on a 401 renews the token once
 * and repeats the request. Never use it for presigned storage URLs, which must not get the token.
 */
export async function authFetch(url: string, init?: RequestInit): Promise<Response> {
  const token = await validAccessToken();
  const response = await fetch(url, withBearer(init, token));
  if (response.status !== 401 || !readSession()) {
    return response;
  }
  accessToken = null;
  if (!(await refreshSession())) {
    return response;
  }
  return fetch(url, withBearer(init, accessToken));
}

/**
 * Like authFetch, for an upload whose progress the page shows: adds the access token, and on a
 * 401 renews the token once and sends the body again.
 */
export async function authSendWithProgress(url: string, options: SendOptions): Promise<SentResponse> {
  const withToken = (token: string | null): SendOptions =>
    token ? { ...options, headers: { ...options.headers, Authorization: `Bearer ${token}` } } : options;
  const sent = await sendWithProgress(url, withToken(await validAccessToken()));
  if (sent.status !== 401 || !readSession()) {
    return sent;
  }
  accessToken = null;
  if (!(await refreshSession())) {
    return sent;
  }
  return sendWithProgress(url, withToken(accessToken));
}

