import { FolderPlus, Trash2 } from "lucide-react";
import { FormEvent, useState } from "react";
import { PageHeader } from "../components/ui/PageHeader";
import { notifyChanged, useServerList } from "../lib/changes";
import { createCollection, deleteCollection, listCollections } from "../lib/collectionsApi";
import { listDocuments } from "../lib/documentsApi";

export function CollectionsPage() {
  const { items: collections, error: loadError } = useServerList("collections", listCollections);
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

  const toggleDocument = (id: string) => {
    setSelectedDocs((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  };

  return (
    <div className="page-stack">
      <PageHeader title="Collections" description="Create focused search groups for collection-scoped chat." />
      {error || loadError ? <div className="error-box">{error || loadError}</div> : null}

      <form className="collection-builder glass-panel" onSubmit={(event) => void submit(event)}>
        <div className="form-grid">
          <input value={name} placeholder="Collection name" maxLength={120} onChange={(event) => setName(event.target.value)} />
          <input value={description} placeholder="Description" maxLength={1000} onChange={(event) => setDescription(event.target.value)} />
          <button>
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
              <button title="Delete collection" onClick={() => void remove(collection.id)}>
                <Trash2 size={16} />
              </button>
            </article>
          ))
        ) : (
          <div className="empty-state glass-panel">No collections yet.</div>
        )}
      </section>
    </div>
  );
}
