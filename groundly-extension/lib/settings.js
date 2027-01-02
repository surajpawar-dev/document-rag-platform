// Where the extension keeps its settings. The server address and API key stay on this computer in
// the extension's own storage; the short-lived token is kept only in memory for the browser session.

import { GroundlyError, exchangeApiKey, tokenIsFresh } from "./groundly.js";

const SETTINGS = "settings";
const SESSION = "session";
const PENDING = "pendingSelection";

/** A selection sent from the right-click menu is used only if the popup opens soon after. */
const PENDING_LIFETIME_MS = 2 * 60_000;

export async function loadSettings() {
  const stored = await chrome.storage.local.get(SETTINGS);
  return stored[SETTINGS] ?? null;
}

export async function saveSettings(settings) {
  await chrome.storage.local.set({ [SETTINGS]: settings });
  await chrome.storage.session.remove(SESSION);
}

export async function forgetSettings() {
  await chrome.storage.local.remove(SETTINGS);
  await chrome.storage.session.remove(SESSION);
}

export async function saveSession(session) {
  await chrome.storage.session.set({ [SESSION]: session });
}

/** A token for the saved key, renewed when the saved one is about to run out. */
export async function accessToken(settings, { renew = false } = {}) {
  if (!settings?.server || !settings?.apiKey) throw new GroundlyError("Set up the extension first.", { signInAgain: true });
  if (!renew) {
    const stored = await chrome.storage.session.get(SESSION);
    const session = stored[SESSION];
    if (session?.server === settings.server && tokenIsFresh(session)) return session.accessToken;
  }
  const session = await exchangeApiKey(settings.server, settings.apiKey);
  await saveSession({ ...session, server: settings.server });
  return session.accessToken;
}

export async function savePendingSelection(selection) {
  await chrome.storage.session.set({ [PENDING]: { ...selection, savedAt: Date.now() } });
}

/** The selection sent from the right-click menu, taken once. */
export async function takePendingSelection() {
  const stored = await chrome.storage.session.get(PENDING);
  await chrome.storage.session.remove(PENDING);
  const pending = stored[PENDING];
  if (!pending || Date.now() - pending.savedAt > PENDING_LIFETIME_MS) return null;
  return pending;
}
