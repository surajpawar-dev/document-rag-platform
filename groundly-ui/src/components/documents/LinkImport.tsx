import { Link2, Loader2 } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";

interface LinkImportProps {
  /** Imports the link; rejects with a message the person can act on. */
  onImport: (url: string, title: string) => Promise<void>;
  onClose: () => void;
}

function looksLikeLink(value: string) {
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

/**
 * A row in the upload panel for adding a web page or a Google Drive file by its link. It is not its own form,
 * because it sits inside the upload form, so Enter and the button start the import by hand.
 */
export function LinkImport({ onImport, onClose }: LinkImportProps) {
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => input.current?.focus(), []);

  const ready = looksLikeLink(url) && !busy;

  const run = async () => {
    if (!ready) return;
    setBusy(true);
    setError("");
    setDone("");
    try {
      await onImport(url.trim(), title.trim());
      setDone("Added. It shows in the list below while it is read and indexed.");
      setUrl("");
      setTitle("");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "That link could not be imported.");
    } finally {
      setBusy(false);
    }
  };

  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      void run();
    } else if (event.key === "Escape") {
      onClose();
    }
  };

  return (
    <div className="link-import" role="group" aria-label="Import from a link">
      <div className="link-import-row">
        <label className="link-import-url">
          <Link2 size={16} aria-hidden="true" />
          <input
            ref={input}
            type="url"
            inputMode="url"
            value={url}
            placeholder="Paste a web page or Google Drive link"
            aria-label="Link to import"
            onChange={(event) => setUrl(event.target.value)}
            onKeyDown={onKey}
          />
        </label>
        <input
          className="link-import-title"
          value={title}
          placeholder="Title (optional)"
          aria-label="Title for the imported document"
          onChange={(event) => setTitle(event.target.value)}
          onKeyDown={onKey}
        />
        <button type="button" disabled={!ready} onClick={() => void run()}>
          {busy ? <Loader2 size={16} className="spin" aria-hidden="true" /> : null}
          {busy ? "Importing" : "Import"}
        </button>
      </div>
      {error ? (
        <p className="link-import-error" role="alert">
          {error}
        </p>
      ) : done ? (
        <p className="link-import-done" role="status">
          {done}
        </p>
      ) : (
        <p className="link-import-hint">
          Google Drive files need sharing set to "Anyone with the link". Google Docs come in as Word files and Slides as PDF.
        </p>
      )}
    </div>
  );
}
