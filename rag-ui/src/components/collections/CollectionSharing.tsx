import { UserPlus, X } from "lucide-react";
import { FormEvent, useState } from "react";
import { notifyChanged } from "../../lib/changes";
import { shareCollection, unshareCollection } from "../../lib/collectionsApi";
import type { CollectionRecord } from "../../lib/types";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface CollectionSharingProps {
  collection: CollectionRecord;
  /** Sharing needs sign-in, since a teammate is found by the email they sign in with. */
  canShare: boolean;
}

/** Who a collection is shared with, and a field to add a teammate by their sign-in email. */
export function CollectionSharing({ collection, canShare }: CollectionSharingProps) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const members = collection.sharedWith ?? [];

  const add = async (event: FormEvent) => {
    event.preventDefault();
    const teammate = email.trim().toLowerCase();
    if (!emailPattern.test(teammate)) {
      setError("Enter your teammate's sign-in email.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await shareCollection(collection.id, teammate);
      setEmail("");
      notifyChanged("collections");
    } catch (shareError) {
      setError(shareError instanceof Error ? shareError.message : "Could not share the collection.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (member: string) => {
    setError("");
    try {
      await unshareCollection(collection.id, member);
      notifyChanged("collections");
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : "Could not stop sharing.");
    }
  };

  if (!canShare) {
    return <p className="share-hint muted">Turn on sign-in to share collections with teammates.</p>;
  }

  return (
    <div className="collection-sharing">
      {members.length ? (
        <ul className="share-members" aria-label={`Shared with for ${collection.name}`}>
          {members.map((member) => (
            <li key={member}>
              <span>{member}</span>
              <button type="button" className="chip-remove" title={`Stop sharing with ${member}`} onClick={() => void remove(member)}>
                <X size={13} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="share-hint muted">Only you can see this collection.</p>
      )}
      <form className="share-form" onSubmit={(event) => void add(event)}>
        <input
          type="email"
          value={email}
          placeholder="Teammate's email"
          maxLength={320}
          aria-label={`Share ${collection.name} with`}
          onChange={(event) => setEmail(event.target.value)}
        />
        <button type="submit" disabled={busy} title="Share to read only">
          <UserPlus size={15} />
          Share
        </button>
      </form>
      {error ? <p className="share-error">{error}</p> : null}
    </div>
  );
}
