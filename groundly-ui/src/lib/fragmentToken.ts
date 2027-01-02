/**
 * Reads the one-time token from a link's fragment (#token=...), then drops it from the address
 * bar and history, so it isn't kept or shared by accident. The fragment never reaches a server log.
 */
export function takeFragmentToken(): string | null {
  const token = new URLSearchParams(window.location.hash.slice(1)).get("token");
  if (window.location.hash) {
    window.history.replaceState(window.history.state, "", window.location.pathname);
  }
  return token && token.trim() ? token.trim() : null;
}
