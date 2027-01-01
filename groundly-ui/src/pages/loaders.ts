// How each signed-in page's code is fetched. The app opens a page with these the first time it is
// visited, and once the app is idle after sign-in it fetches the rest, so moving between pages does
// not wait on the network.
export const pageLoaders = {
  chat: () => import("./ChatPage"),
  documents: () => import("./DocumentsPage"),
  collections: () => import("./CollectionsPage"),
  watches: () => import("./WatchesPage"),
  conflicts: () => import("./ConflictsPage"),
  check: () => import("./CheckPage"),
  changes: () => import("./ChangesPage"),
  settings: () => import("./SettingsPage")
};

type IdleWindow = Window & { requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number };

/** Fetches every signed-in page's code one at a time while the browser has nothing else to do. */
export function preloadPages() {
  const idle = (window as IdleWindow).requestIdleCallback ?? ((callback: () => void) => window.setTimeout(callback, 300));
  const queue = Object.values(pageLoaders);
  const next = () => {
    const load = queue.shift();
    if (!load) return;
    void load()
      .catch(() => undefined)
      .finally(() => idle(next, { timeout: 3000 }));
  };
  idle(next, { timeout: 3000 });
}
