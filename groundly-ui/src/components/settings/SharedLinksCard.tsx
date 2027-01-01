import { ExternalLink, Globe, Lock, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ApiError } from "../../lib/http";
import { listShares, removeShare, shareLinkUrl, type ShareLink } from "../../lib/sharesApi";
import { CopyButton } from "../ui/CopyButton";
import { EmptyState } from "../ui/EmptyState";

function when(value: string) {
  return new Date(value).toLocaleDateString([], { dateStyle: "medium" });
}

/** Every chat the person has shared, with a way to copy or remove each link. */
export function SharedLinksCard() {
  const [links, setLinks] = useState<ShareLink[] | null>(null);
  const [error, setError] = useState("");
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let active = true;
    listShares()
      .then((list) => active && setLinks(list))
      .catch((failure: unknown) => {
        if (!active) return;
        if (failure instanceof ApiError && failure.status === 404) setUnavailable(true);
        else setError("Your shared links could not be loaded right now.");
        setLinks([]);
      });
    return () => {
      active = false;
    };
  }, []);

  async function remove(link: ShareLink) {
    if (!window.confirm(`Stop sharing ${link.title}? Anyone who opens the link will see that it was removed.`)) return;
    setError("");
    try {
      await removeShare(link.token);
      setLinks((current) => (current ?? []).filter((item) => item.token !== link.token));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The link could not be removed.");
    }
  }

  if (unavailable) return <p className="muted">Sharing chats is turned off on this server.</p>;

  return (
    <div className="shared-links">
      <p className="settings-hint">Links you've made with Share in a chat. Each shows the chat as it was when you shared or last updated it.</p>
      {error ? <p className="share-error">{error}</p> : null}
      {links === null ? (
        <div className="skeleton-stack" aria-label="Loading shared links">
          <span className="skeleton" />
          <span className="skeleton" />
        </div>
      ) : links.length === 0 ? (
        <EmptyState
          className="is-compact"
          icon={<Globe size={16} />}
          title="No shared chats yet"
          hint="Open a chat and choose Share at the top to make a read-only link."
        />
      ) : (
        <ul className="api-key-list">
          {links.map((link) => {
            const AudienceIcon = link.audience === "ANYONE" ? Globe : Lock;
            const behind = link.chatMessages - link.sharedMessages;
            return (
              <li key={link.token}>
                <div className="api-key-text">
                  <Link className="shared-link-title" to={`/chat?session=${link.conversationId}`}>
                    {link.title}
                  </Link>
                  <span>
                    <AudienceIcon size={12} aria-hidden="true" className="inline-icon" /> {link.audience === "ANYONE" ? "Anyone with the link" : "Signed-in people only"} · Updated{" "}
                    {when(link.updatedAt)} · {link.sharedMessages} messages{behind > 0 ? ` · ${behind} newer not shared` : ""}
                  </span>
                </div>
                <div className="shared-link-actions">
                  <CopyButton text={shareLinkUrl(link.token)} label={`Copy the link to ${link.title}`} />
                  <a className="icon-button" href={`/share/${link.token}`} target="_blank" rel="noreferrer" title="Open the link" aria-label={`Open the link to ${link.title}`}>
                    <ExternalLink size={15} />
                  </a>
                  <button type="button" className="icon-button danger" title={`Stop sharing ${link.title}`} aria-label={`Stop sharing ${link.title}`} onClick={() => void remove(link)}>
                    <Trash2 size={15} />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
