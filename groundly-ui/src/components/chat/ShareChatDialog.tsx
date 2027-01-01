import { Globe, Link2, Lock, RefreshCw, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { changeShareAudience, getChatShare, removeShare, shareChat, shareLinkUrl, type ShareAudience, type ShareLink } from "../../lib/sharesApi";
import { CopyButton } from "../ui/CopyButton";
import { IconButton } from "../ui/IconButton";

interface ShareChatDialogProps {
  conversationId: string;
  title: string;
  onClose: () => void;
}

const audiences: { value: ShareAudience; label: string; hint: string; icon: typeof Globe }[] = [
  { value: "ANYONE", label: "Anyone with the link", hint: "No sign-in needed to read it", icon: Globe },
  { value: "SIGNED_IN", label: "Signed-in people only", hint: "They sign in before they can read it", icon: Lock }
];

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/**
 * Makes a read-only link to the chat. The link shows the chat as it is now; later messages stay
 * private until the owner updates it.
 */
export function ShareChatDialog({ conversationId, title, onClose }: ShareChatDialogProps) {
  const [link, setLink] = useState<ShareLink | null | undefined>(undefined);
  const [audience, setAudience] = useState<ShareAudience>("ANYONE");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dialogRef = useRef<HTMLElement>(null);

  useEffect(() => {
    let active = true;
    getChatShare(conversationId)
      .then((found) => {
        if (!active) return;
        setLink(found);
        if (found) setAudience(found.audience);
      })
      .catch(() => {
        if (!active) return;
        setLink(null);
        setError("Sharing is not available right now.");
      });
    return () => {
      active = false;
    };
  }, [conversationId]);

  useEffect(() => {
    dialogRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const run = async (work: () => Promise<void>, failure: string) => {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : failure);
    } finally {
      setBusy(false);
    }
  };

  const createOrUpdate = () => run(async () => setLink(await shareChat(conversationId, audience)), "The link could not be made.");

  const pickAudience = (value: ShareAudience) => {
    setAudience(value);
    if (link && link.audience !== value) {
      void run(async () => setLink(await changeShareAudience(link.token, value)), "Who can open it could not be changed.");
    }
  };

  const stopSharing = () => {
    if (!link || !window.confirm("Remove this link? Anyone who opens it will see that it was removed.")) return;
    void run(async () => {
      await removeShare(link.token);
      setLink(null);
    }, "The link could not be removed.");
  };

  const url = link ? shareLinkUrl(link.token) : "";
  const behind = link ? link.chatMessages - link.sharedMessages : 0;

  return (
    <div className="viewer-backdrop" role="presentation" onClick={onClose}>
      <section
        ref={dialogRef}
        tabIndex={-1}
        className="share-dialog glass-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-dialog-title"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="share-dialog-head">
          <div>
            <h2 id="share-dialog-title">{link ? "Your chat is shared" : "Share this chat"}</h2>
            <p className="share-dialog-sub">{title}</p>
          </div>
          <IconButton label="Close" onClick={onClose}>
            <X size={18} />
          </IconButton>
        </header>

        <p className="share-dialog-note">
          People with the link see the questions, the answers and the quoted passages with their file names. Your files, your name and your email stay private.
        </p>

        <fieldset className="share-audience" disabled={busy || link === undefined}>
          <legend>Who can open it</legend>
          {audiences.map((option) => {
            const Icon = option.icon;
            return (
              <label key={option.value} className={`share-audience-option${audience === option.value ? " is-picked" : ""}`}>
                <input type="radio" name="share-audience" value={option.value} checked={audience === option.value} onChange={() => pickAudience(option.value)} />
                <Icon size={17} aria-hidden="true" />
                <span>
                  <strong>{option.label}</strong>
                  <small>{option.hint}</small>
                </span>
              </label>
            );
          })}
        </fieldset>

        {link === undefined ? (
          <div className="skeleton-stack" aria-label="Loading the link">
            <span className="skeleton" />
          </div>
        ) : link ? (
          <>
            <div className="share-link-row">
              <Link2 size={16} aria-hidden="true" />
              <input value={url} readOnly aria-label="Share link" onFocus={(event) => event.target.select()} />
              <CopyButton text={url} label="Copy link" showText className="primary-action compact" />
            </div>
            <p className="share-dialog-meta">
              Shows {plural(link.sharedMessages, "message")}, as of {new Date(link.updatedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}.
            </p>
            {behind > 0 ? (
              <div className="share-behind" role="status">
                <span>{plural(behind, "newer message")} {behind === 1 ? "isn't" : "aren't"} in the link yet.</span>
                <button type="button" className="secondary-button compact" disabled={busy} onClick={() => void createOrUpdate()}>
                  <RefreshCw size={14} aria-hidden="true" />
                  Update link
                </button>
              </div>
            ) : null}
            <footer className="share-dialog-foot">
              <button type="button" className="link-button danger-text" disabled={busy} onClick={stopSharing}>
                <Trash2 size={14} aria-hidden="true" />
                Stop sharing
              </button>
            </footer>
          </>
        ) : (
          <footer className="share-dialog-foot">
            <button type="button" className="primary-action" disabled={busy} onClick={() => void createOrUpdate()}>
              <Link2 size={15} aria-hidden="true" />
              {busy ? "Making the link…" : "Create link"}
            </button>
          </footer>
        )}
        {error ? <p className="share-error">{error}</p> : null}
      </section>
    </div>
  );
}
