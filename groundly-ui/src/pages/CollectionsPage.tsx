import { FolderPlus, Layers, LogOut, Trash2, Users } from "lucide-react";
import { FormEvent, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { CollectionSharing } from "../components/collections/CollectionSharing";
import { IconButton } from "../components/ui/IconButton";
import { PageHeader } from "../components/ui/PageHeader";
import { notifyChanged, useServerList } from "../lib/changes";
import { createCollection, deleteCollection, listCollections, unshareCollection } from "../lib/collectionsApi";
import { listDocuments } from "../lib/documentsApi";
import { EmptyState } from "../components/ui/EmptyState";

export function CollectionsPage() {
  const { items: allCollections, error: loadError } = useServerList("collections", listCollections);
  const { settings, user } = useAuth();
  const collections = allCollections.filter((collection) => !collection.readOnly);
  const sharedWithMe = allCollections.filter((collection) => collection.readOnly);
  const canShare = settings.loginRequired && Boolean(user?.email);
  const documents = useServerList("documents", listDocuments).items;
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [selectedDocs, setSelectedDocs] = useState<string[]>([]);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    setError("");
    try {
      await createCollection({ name: name.trim(), description: description.trim(), documentIds: selectedDocs });
      setName("");
      setDescription("");
      setSelectedDocs([]);
      notifyChanged("collections");
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : "Could not create the collection.");
    }
  };

  const remove = async (id: string) => {
    setError("");
    try {
      await deleteCollection(id);
      notifyChanged("collections");
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Could not delete the collection.");
    }
  };

  const leave = async (id: string) => {
    if (!user?.email) return;
    setError("");
    try {
      await unshareCollection(id, user.email);
      notifyChanged("collections");
    } catch (leaveError) {
      setError(leaveError instanceof Error ? leaveError.message : "Could not leave the collection.");
    }
  };

  const toggleDocument = (id: string) => {
    setSelectedDocs((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  };

  return (
    <div className="page-stack">
      <PageHeader title="Collections" description="Create focused search groups for collection-scoped chat, and share them with teammates to read." />
      {error || loadError ? <div className="error-box">{error || loadError}</div> : null}

      <form className="collection-builder glass-panel" onSubmit={(event) => void submit(event)}>
        <div className="form-grid">
          <input value={name} placeholder="Collection name" maxLength={120} onChange={(event) => setName(event.target.value)} />
          <input value={description} placeholder="Description" maxLength={1000} onChange={(event) => setDescription(event.target.value)} />
          <button type="submit">
            <FolderPlus size={17} />
            Create
          </button>
        </div>
        <div className="picker-row">
          {documents.length ? (
            documents.map((document) => (
              <label className="check-pill" key={document.id}>
                <input type="checkbox" checked={selectedDocs.includes(document.id)} onChange={() => toggleDocument(document.id)} />
                {document.title || document.fileName}
              </label>
            ))
          ) : (
            <p className="muted">Upload documents before creating a collection.</p>
          )}
        </div>
      </form>

      <section className="collection-grid">
        {collections.length ? (
          collections.map((collection) => (
            <article className="collection-card glass-panel" key={collection.id}>
              <div>
                <h2>{collection.name}</h2>
                <p>{collection.description || "No description"}</p>
              </div>
              <span>{collection.documentIds.length} documents</span>
              <IconButton label={`Delete ${collection.name}`} onClick={() => void remove(collection.id)}>
                <Trash2 size={16} />
              </IconButton>
              <CollectionSharing collection={collection} canShare={canShare} />
            </article>
          ))
        ) : (
          <EmptyState
            className="glass-panel"
            icon={<Layers size={18} />}
            title="No collections yet"
            hint={
              documents.length
                ? "Name a collection above and pick its documents, then ask across them together in chat."
                : "Upload a few documents first, then group them here to ask across them together."
            }
            action={documents.length ? undefined : { label: "Go to Documents", to: "/documents" }}
          />
        )}
      </section>

      {sharedWithMe.length ? (
        <section className="shared-collections" aria-labelledby="shared-with-you">
          <h2 id="shared-with-you" className="section-heading">
            <Users size={17} />
            Shared with you
          </h2>
          <p className="muted">You can search these in chat. Only their owner can change them.</p>
          <div className="collection-grid">
            {sharedWithMe.map((collection) => (
              <article className="collection-card shared glass-panel" key={collection.id}>
                <div>
                  <h2>{collection.name}</h2>
                  <p>{collection.description || "No description"}</p>
                  <p className="shared-by">Shared by {collection.ownerEmail ?? "a teammate"} · read only</p>
                </div>
                <span>{collection.documentIds.length} documents</span>
                <IconButton label={`Leave ${collection.name}`} onClick={() => void leave(collection.id)}>
                  <LogOut size={16} />
                </IconButton>
              </article>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
