import { useEffect, useState } from "react";

/** What changed on the server, so every screen showing it can load it again. */
export type ChangeKind = "documents" | "collections" | "conversations" | "watches";

export const changeEvent = "groundly:changed";

export function notifyChanged(kind: ChangeKind) {
  window.dispatchEvent(new CustomEvent<ChangeKind>(changeEvent, { detail: kind }));
}

/** Loads a list from the server, and again whenever that kind of thing changes. */
export function useServerList<T>(kind: ChangeKind, load: () => Promise<T[]>) {
  const [items, setItems] = useState<T[]>([]);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const onChange = (event: Event) => {
      if ((event as CustomEvent<ChangeKind>).detail === kind) setVersion((value) => value + 1);
    };
    window.addEventListener(changeEvent, onChange);
    return () => window.removeEventListener(changeEvent, onChange);
  }, [kind]);

  useEffect(() => {
    let active = true;
    load()
      .then((next) => {
        if (!active) return;
        setItems(next);
        setError("");
        setLoaded(true);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setError(loadError instanceof Error ? loadError.message : "Could not load this list.");
        setLoaded(true);
      });
    return () => {
      active = false;
    };
    // load is a module function; a new version is what asks for a fresh copy.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, version]);

  return { items, setItems, error, loaded };
}
