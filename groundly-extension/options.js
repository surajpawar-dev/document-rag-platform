import { GroundlyError, exchangeApiKey, normaliseApiKey, normaliseServer } from "./lib/groundly.js";
import { forgetSettings, loadSettings, saveSession, saveSettings } from "./lib/settings.js";

const $ = (id) => document.getElementById(id);

/** The settings as saved, read when the page opens. */
let saved = null;

init();

async function init() {
  $("origin").textContent = `chrome-extension://${chrome.runtime.id}`;
  $("copy-origin").addEventListener("click", async () => {
    await navigator.clipboard.writeText($("origin").textContent);
    flash($("copy-origin"), "Copied", "Copy");
  });
  $("settings").addEventListener("submit", (event) => {
    event.preventDefault();
    void connect();
  });
  $("forget").addEventListener("click", disconnect);

  const settings = await loadSettings();
  saved = settings;
  if (settings) {
    $("server").value = settings.server;
    $("api-key").placeholder = "Saved. Paste a new key to replace it.";
    $("forget").hidden = false;
    showStatus(settings.email ? `Connected as ${settings.email}.` : "Connected.", "ok");
  }
}

async function connect() {
  let server;
  let apiKey;
  try {
    server = normaliseServer($("server").value);
    apiKey = $("api-key").value.trim() ? normaliseApiKey($("api-key").value) : saved?.apiKey;
    if (!apiKey) throw new GroundlyError("Paste your API key.");
  } catch (error) {
    showStatus(error.message, "error");
    return;
  }

  setBusy(true);
  showStatus("Connecting…", "");
  try {
    const session = await exchangeApiKey(server, apiKey);
    saved = { server, apiKey, email: session.email };
    await saveSettings(saved);
    await saveSession({ ...session, server });
    $("api-key").value = "";
    $("api-key").placeholder = "Saved. Paste a new key to replace it.";
    $("server").value = server;
    $("forget").hidden = false;
    showStatus(session.email ? `Connected as ${session.email}. You can close this page.` : "Connected. You can close this page.", "ok");
  } catch (error) {
    showStatus(error instanceof GroundlyError ? error.message : "Couldn't connect to Groundly.", "error");
  } finally {
    setBusy(false);
  }
}

async function disconnect() {
  saved = null;
  await forgetSettings();
  $("server").value = "";
  $("api-key").value = "";
  $("api-key").placeholder = "gly_…";
  $("forget").hidden = true;
  showStatus("Disconnected. The key was removed from this browser.", "");
}

function setBusy(busy) {
  $("save").disabled = busy;
  $("save").textContent = busy ? "Connecting…" : "Save and connect";
}

function showStatus(message, tone) {
  $("status").textContent = message;
  $("status").dataset.tone = tone;
}

function flash(button, busyLabel, label) {
  button.textContent = busyLabel;
  setTimeout(() => (button.textContent = label), 1500);
}
