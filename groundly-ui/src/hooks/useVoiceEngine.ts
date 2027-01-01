import { useSyncExternalStore } from "react";

/** Where spoken questions are turned into text. Automatic uses the browser when it can. */
export type VoiceEngine = "auto" | "browser" | "server";

const STORAGE_KEY = "groundly.voiceEngine";
const listeners = new Set<() => void>();

function initialEngine(): VoiceEngine {
  const saved = localStorage.getItem(STORAGE_KEY);
  return saved === "browser" || saved === "server" ? saved : "auto";
}

let engine: VoiceEngine = initialEngine();

function setVoiceEngine(next: VoiceEngine) {
  engine = next;
  localStorage.setItem(STORAGE_KEY, next);
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The chosen speech engine, shared by the question box and the settings page. */
export function useVoiceEngine() {
  const current = useSyncExternalStore(subscribe, () => engine);
  return { engine: current, setVoiceEngine };
}
