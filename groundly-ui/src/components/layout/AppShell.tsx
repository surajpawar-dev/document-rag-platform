import { Menu, SquarePen } from "lucide-react";
import { Suspense, useCallback, useEffect, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { useWatchChecks } from "../../hooks/useWatchChecks";
import { preloadPages } from "../../pages/loaders";
import { ErrorBoundary } from "../ui/ErrorBoundary";
import { IconButton } from "../ui/IconButton";
import { PageLoading } from "../ui/PageLoading";
import { Sidebar } from "./Sidebar";
import { CiteMark } from "../brand/CiteMark";
import { markSizeFor } from "../brand/brandSize";
import { SignInSplash } from "../brand/SignInSplash";
import { Wordmark } from "../brand/Wordmark";
import { clearSplashDue, isSplashDue } from "../../lib/splash";

/** Height of the name's capitals in the phone top bar; the mark is sized to match. */
const BRAND_CAPS = 14;

const FOLDED_KEY = "groundly.sidebar-folded";
/** Below this width the menu slides over the page instead of sitting beside it. */
const DRAWER_QUERY = "(max-width: 900px)";

export function AppShell() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [folded, setFolded] = useState(() => localStorage.getItem(FOLDED_KEY) === "true");
  const [splashShown, setSplashShown] = useState(isSplashDue);
  useWatchChecks();

  // The splash plays once per sign-in, so a reload after it does not play it again.
  useEffect(() => {
    if (splashShown) clearSplashDue();
  }, [splashShown]);

  const hideSplash = useCallback(() => setSplashShown(false), []);

  useEffect(preloadPages, []);

  useEffect(() => {
    localStorage.setItem(FOLDED_KEY, String(folded));
  }, [folded]);

  // Moving to another page or chat closes the menu on a phone.
  useEffect(() => setDrawerOpen(false), [pathname, search]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  const openMenu = useCallback(() => {
    if (window.matchMedia(DRAWER_QUERY).matches) setDrawerOpen(true);
    else setFolded(false);
  }, []);

  const closeMenu = useCallback(() => {
    if (window.matchMedia(DRAWER_QUERY).matches) setDrawerOpen(false);
    else setFolded(true);
  }, []);

  return (
    <div className={`app-shell${drawerOpen ? " drawer-open" : ""}${folded ? " sidebar-folded" : ""}`}>
      <Sidebar onClose={closeMenu} />
      <div className="drawer-backdrop" aria-hidden="true" onClick={() => setDrawerOpen(false)} />
      <main className="main-surface">
        <div className="top-bar">
          <IconButton label="Open menu" aria-controls="app-sidebar" aria-expanded={drawerOpen} onClick={openMenu}>
            <Menu size={19} />
          </IconButton>
          <span className="top-bar-title">
            <CiteMark size={markSizeFor(BRAND_CAPS)} />
            <Wordmark capHeight={BRAND_CAPS} />
          </span>
          <IconButton label="New chat" onClick={() => navigate("/chat")}>
            <SquarePen size={18} />
          </IconButton>
        </div>
        {/* Keyed by page, so a failed page is shown again once the person moves to another. */}
        <ErrorBoundary key={pathname}>
          <Suspense fallback={<PageLoading />}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </main>
      {splashShown && <SignInSplash onDone={hideSplash} />}
    </div>
  );
}
