/** Marks that the next app screen follows a fresh sign-in, so it opens with the brand splash once. */
const SPLASH_KEY = "groundly.splash";

export function markSplashDue() {
  try {
    sessionStorage.setItem(SPLASH_KEY, "1");
  } catch {
    // Storage can be off in private windows; the app then opens without the splash.
  }
}

export function isSplashDue() {
  try {
    return sessionStorage.getItem(SPLASH_KEY) === "1";
  } catch {
    return false;
  }
}

export function clearSplashDue() {
  try {
    sessionStorage.removeItem(SPLASH_KEY);
  } catch {
    // Nothing to clear when storage is off.
  }
}
