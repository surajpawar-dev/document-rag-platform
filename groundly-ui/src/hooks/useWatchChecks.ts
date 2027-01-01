import { useEffect } from "react";
import { changeEvent } from "../lib/changes";
import { checkWatches } from "../lib/watchesApi";

/** How often watched questions are asked again while the app is open. The server skips ones asked recently. */
const CHECK_EVERY_MS = 2 * 60_000;
/** Waits after a document change, so a new upload has time to be read before the questions are asked. */
const AFTER_CHANGE_MS = 20_000;

/** Keeps watched questions up to date while the app is open, so a changed answer shows without a visit to Watched. */
export function useWatchChecks() {
  useEffect(() => {
    const controller = new AbortController();
    const check = () => {
      if (document.visibilityState === "hidden") return;
      checkWatches(false, controller.signal).catch(() => undefined);
    };
    let pending: number | undefined;
    const onChange = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== "documents") return;
      window.clearTimeout(pending);
      pending = window.setTimeout(check, AFTER_CHANGE_MS);
    };
    check();
    const timer = window.setInterval(check, CHECK_EVERY_MS);
    window.addEventListener(changeEvent, onChange);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.clearTimeout(pending);
      window.removeEventListener(changeEvent, onChange);
    };
  }, []);
}
