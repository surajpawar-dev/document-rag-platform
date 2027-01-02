import { GroundlyError, ask, buildQuestion, citationsOf, groundingLine } from "./lib/groundly.js";
import { renderAnswer } from "./lib/render.js";
import { accessToken, loadSettings, takePendingSelection } from "./lib/settings.js";

const $ = (id) => document.getElementById(id);

/** The longest part of a selection shown in the popup; the whole of it is still asked about. */
const PREVIEW_LENGTH = 280;

let settings = null;
let selection = null;
let running = null;
let answerText = "";

init();

async function init() {
  if (new URLSearchParams(location.search).has("window")) document.body.classList.add("in-window");
  $("open-settings").addEventListener("click", () => chrome.runtime.openOptionsPage());
  $("start-setup").addEventListener("click", () => chrome.runtime.openOptionsPage());
  $("clear-selection").addEventListener("click", () => showSelection(null));
  $("ask").addEventListener("submit", (event) => {
    event.preventDefault();
    void askNow();
  });
  $("question").addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      void askNow();
    }
  });
  $("copy-answer").addEventListener("click", copyAnswer);

  settings = await loadSettings();
  if (!settings) {
    $("setup").hidden = false;
    return;
  }
  $("open-groundly").href = settings.server;
  $("ask").hidden = false;
  showSelection((await takePendingSelection()) ?? (await selectionOnPage()));
  $("question").focus();
}

/** The text selected on the current tab, read when the popup opens. */
async function selectionOnPage() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return null;
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => String(getSelection() ?? "")
    });
    const text = String(result?.result ?? "").trim();
    return text ? { text, title: tab.title ?? "", url: tab.url ?? "" } : null;
  } catch {
    // Browser pages and the web store can't be read; the person can still type a question.
    return null;
  }
}

function showSelection(value) {
  selection = value?.text ? value : null;
  $("selection").hidden = !selection;
  $("question").placeholder = selection ? "Ask about this text (or just press Ask)" : "Ask anything in your documents";
  if (!selection) return;
  const text = selection.text.replace(/\s+/g, " ").trim();
  $("selection-text").textContent = text.length > PREVIEW_LENGTH ? `${text.slice(0, PREVIEW_LENGTH - 1).trimEnd()}…` : text;
  $("selection-label").textContent = selection.title ? `Selected on ${selection.title}` : "Selected text";
}

async function askNow() {
  if (running) return;
  let question;
  try {
    question = buildQuestion({
      question: $("question").value,
      selection: selection?.text,
      pageTitle: selection?.title,
      pageUrl: selection?.url
    });
  } catch (error) {
    showError(error.message);
    return;
  }

  running = new AbortController();
  resetAnswer();
  setBusy(true);
  try {
    await askWithToken(question, false);
  } catch (error) {
    if (error?.name !== "AbortError") showError(messageOf(error));
  } finally {
    running = null;
    setBusy(false);
  }
}

async function askWithToken(question, renewed) {
  const token = await accessToken(settings, { renew: renewed });
  let sources = [];
  try {
    const { grounding } = await ask(settings.server, token, question, {
      signal: running.signal,
      onToken: (piece) => {
        answerText += piece;
        $("thinking").hidden = true;
        drawAnswer(sources);
      },
      onSources: (list) => {
        sources = citationsOf(list);
        drawSources(sources);
      }
    });
    drawAnswer(sources);
    showGrounding(grounding);
    $("answer-actions").hidden = false;
  } catch (error) {
    // A token can end while the popup is open; one fresh token is tried before giving up.
    if (error instanceof GroundlyError && error.signInAgain && !renewed && !answerText) {
      await askWithToken(question, true);
      return;
    }
    throw error;
  }
}

function resetAnswer() {
  answerText = "";
  $("answer").hidden = false;
  $("answer-text").replaceChildren();
  $("sources").replaceChildren();
  $("sources").hidden = true;
  $("grounding").hidden = true;
  $("error").hidden = true;
  $("answer-actions").hidden = true;
  $("thinking").hidden = false;
}

function setBusy(busy) {
  $("ask-button").disabled = busy;
  $("ask-button").textContent = busy ? "Asking…" : "Ask";
  $("thinking").hidden = !busy || answerText.length > 0;
}

function drawAnswer(sources) {
  const known = new Set(sources.map((source) => source.number));
  renderAnswer($("answer-text"), answerText, (number, mark) => {
    if (!known.has(number)) return;
    mark.tabIndex = 0;
    mark.title = `Source ${number}`;
    const reveal = () => document.getElementById(`source-${number}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    mark.addEventListener("click", reveal);
    mark.addEventListener("keydown", (event) => event.key === "Enter" && reveal());
  });
}

function drawSources(sources) {
  const list = $("sources");
  list.replaceChildren(
    ...sources.map((source) => {
      const item = document.createElement("li");
      item.id = `source-${source.number}`;
      const head = document.createElement("div");
      head.className = "source-head";
      const number = document.createElement("span");
      number.className = "source-number";
      number.textContent = String(source.number);
      const name = document.createElement("span");
      name.className = "source-name";
      name.textContent = source.fileName;
      head.append(number, name);
      if (source.page !== undefined) {
        const page = document.createElement("span");
        page.className = "source-page";
        page.textContent = `Page ${source.page}`;
        head.append(page);
      }
      const passage = document.createElement("p");
      passage.className = "source-passage";
      passage.textContent = source.passage;
      item.append(head, passage);
      return item;
    })
  );
  list.hidden = sources.length === 0;
}

function showGrounding(grounding) {
  const line = groundingLine(grounding);
  if (!line) return;
  $("grounding").hidden = false;
  $("grounding").dataset.level = line.level;
  $("grounding-label").textContent = line.label;
  $("grounding-score").textContent = typeof line.score === "number" ? `${line.score}/100` : "";
  $("grounding-detail").textContent = line.detail;
}

function showError(message) {
  $("answer").hidden = false;
  $("thinking").hidden = true;
  $("error").hidden = false;
  $("error").textContent = message;
}

function messageOf(error) {
  if (error instanceof GroundlyError) {
    return error.signInAgain ? `${error.message} Open Settings to check your API key.` : error.message;
  }
  return "Something went wrong while asking Groundly.";
}

async function copyAnswer() {
  await navigator.clipboard.writeText(answerText);
  $("copy-answer").textContent = "Copied";
  setTimeout(() => ($("copy-answer").textContent = "Copy answer"), 1500);
}
