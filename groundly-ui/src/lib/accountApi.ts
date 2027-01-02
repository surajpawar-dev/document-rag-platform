import { type TokenResponse, authFetch, freshAccessToken, storeTokens } from "./auth";
import { apiConfig } from "./config";
import { requestJson } from "./http";

const accountUrl = (path: string) => `${apiConfig.authBase}/api/v1/auth${path}`;
const documentsDataUrl = `${apiConfig.documentsBase}/me/data`;
const chatsDataUrl = `${apiConfig.queryBase}/api/v1/me/data`;

export interface TwoStepSetup {
  setupKey: string;
  otpauthUri: string;
  /** An SVG picture of the QR code, as a data: address. */
  qrCode: string;
  issuer: string;
  accountName: string;
}

interface RecoveryCodes {
  codes: string[];
}

interface DocumentsDeletion {
  stillProcessing: number;
  done: boolean;
}

/** What to send to confirm a risky step: the password, and a code when two-step sign-in is on. */
export interface Confirmation {
  password?: string;
  code?: string;
}

function post<T>(path: string, body?: unknown) {
  return requestJson<T>(accountUrl(path), { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });
}

function clean(confirmation: Confirmation) {
  return {
    password: confirmation.password || undefined,
    code: confirmation.code?.trim() || undefined
  };
}

/** Changes the password. Every other device is signed out, so new tokens come back for this one. */
export async function changePassword(currentPassword: string | undefined, newPassword: string) {
  storeTokens(await post<TokenResponse>("/me/password", { currentPassword: currentPassword || undefined, newPassword }));
}

export function resendEmailCheck() {
  return post<void>("/me/email/resend");
}

export function startTwoStepSetup() {
  return post<TwoStepSetup>("/me/two-step/setup");
}

export async function turnOnTwoStep(code: string) {
  return (await post<RecoveryCodes>("/me/two-step/enable", { code: code.trim() })).codes;
}

export function turnOffTwoStep(confirmation: Confirmation) {
  return post<void>("/me/two-step/disable", clean(confirmation));
}

export async function newRecoveryCodes(code: string) {
  return (await post<RecoveryCodes>("/me/two-step/recovery-codes", { code: code.trim() })).codes;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function readJson(url: string) {
  const response = await authFetch(url, { headers: { Accept: "application/json" } });
  if (!response.ok) {
    throw new Error("Some of your data could not be read. Try again in a moment.");
  }
  return response.json() as Promise<unknown>;
}

/** Everything Groundly keeps about the signed-in person, from every service, as one JSON file. */
export async function downloadMyData() {
  const [account, documents, chats] = await Promise.all([
    readJson(accountUrl("/me/export")),
    readJson(documentsDataUrl),
    readJson(chatsDataUrl)
  ]);
  const file = JSON.stringify({ exportedAt: new Date().toISOString(), account, documents, chats }, null, 2);
  const url = URL.createObjectURL(new Blob([file], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `groundly-data-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Deletes the account, then the person's documents, collections, chats and answers.
 * The account goes first because it checks the password; the access token it leaves behind
 * still works for a few minutes, which is all the other deletes need. Documents still being
 * read are waited for and deleted once they settle.
 */
export async function deleteAccount(confirmation: Confirmation, options: { attempts?: number; pause?: number } = {}) {
  const attempts = options.attempts ?? 6;
  const pause = options.pause ?? 2000;
  await freshAccessToken();
  await post<void>("/me/delete", clean(confirmation));

  let documentsLeft = true;
  for (let attempt = 0; attempt < attempts && documentsLeft; attempt += 1) {
    if (attempt > 0) await wait(pause);
    try {
      documentsLeft = !(await requestJson<DocumentsDeletion>(documentsDataUrl, { method: "DELETE" })).done;
    } catch {
      documentsLeft = true;
    }
  }
  let chatsLeft = false;
  try {
    await requestJson<unknown>(chatsDataUrl, { method: "DELETE" });
  } catch {
    chatsLeft = true;
  }
  return { everythingDeleted: !documentsLeft && !chatsLeft };
}
