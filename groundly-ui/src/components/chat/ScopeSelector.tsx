import { Bot, Check, ChevronDown, Files, FolderSearch, Library, Search } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { CollectionRecord, DocumentRecord, SearchMode, SearchScope } from "../../lib/types";

const modes: Array<{ value: SearchMode; label: string; description: string; icon: typeof Bot }> = [
  { value: "GENERAL", label: "General AI", description: "Answer without searching your files", icon: Bot },
  { value: "ALL_DOCUMENTS", label: "All documents", description: "Search every indexed file", icon: Library },
  { value: "SPECIFIC", label: "Specific documents", description: "Search only the files you pick", icon: Files },
  { value: "COLLECTION", label: "Collection", description: "Search one collection", icon: FolderSearch }
];

/** The list of files turns into a filter box once it is long enough to need one. */
const FILTER_FROM = 6;

interface ScopeSelectorProps {
  scope: SearchScope;
  documents: DocumentRecord[];
  collections: CollectionRecord[];
  onChange: (scope: SearchScope) => void;
  /** Leaves out the answer-without-documents choice, for pages that always search. */
  documentsOnly?: boolean;
}

function summaryOf(scope: SearchScope, documents: DocumentRecord[], collections: CollectionRecord[]) {
  if (scope.mode === "SPECIFIC") {
    const count = scope.documentIds.length;
    if (count === 1) {
      const only = documents.find((document) => document.id === scope.documentIds[0]);
      return only ? only.title || only.fileName : "1 document";
    }
    return count ? `${count} documents` : "Pick documents";
  }
  if (scope.mode === "COLLECTION") {
    return collections.find((collection) => collection.id === scope.collectionId)?.name ?? "Pick a collection";
  }
  return modes.find((mode) => mode.value === scope.mode)?.label ?? "";
}

/** A small menu in the question box that chooses what the question searches. */
export function ScopeSelector({ scope, documents, collections, onChange, documentsOnly = false }: ScopeSelectorProps) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const toggleDocument = (documentId: string) => {
    const documentIds = scope.documentIds.includes(documentId)
      ? scope.documentIds.filter((id) => id !== documentId)
      : [...scope.documentIds, documentId];
    onChange({ ...scope, documentIds });
  };

  const chooseMode = (mode: SearchMode) => {
    onChange({ ...scope, mode });
    if (mode === "GENERAL" || mode === "ALL_DOCUMENTS") setOpen(false);
  };

  const shownModes = documentsOnly ? modes.filter((mode) => mode.value !== "GENERAL") : modes;
  const current = modes.find((mode) => mode.value === scope.mode) ?? modes[0];
  const CurrentIcon = current.icon;
  const needle = filter.trim().toLowerCase();
  const shownDocuments = needle ? documents.filter((document) => `${document.title} ${document.fileName}`.toLowerCase().includes(needle)) : documents;
  const incomplete = (scope.mode === "SPECIFIC" && !scope.documentIds.length) || (scope.mode === "COLLECTION" && !scope.collectionId);

  return (
    <div className="scope" ref={root}>
      <button
        type="button"
        className={`scope-trigger${incomplete ? " needs-choice" : ""}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={menuId}
        title="What to search"
        onClick={() => setOpen((value) => !value)}
      >
        <CurrentIcon size={15} aria-hidden="true" />
        <span className="scope-summary">{summaryOf(scope, documents, collections)}</span>
        <ChevronDown size={14} aria-hidden="true" className="scope-chevron" />
      </button>

      {open ? (
        <div className="scope-menu" id={menuId} role="dialog" aria-label="What to search">
          <div className="scope-modes" role="group" aria-label="Search in">
            {shownModes.map((mode) => {
              const Icon = mode.icon;
              const active = scope.mode === mode.value;
              return (
                <button type="button" className={`scope-option${active ? " active" : ""}`} key={mode.value} aria-pressed={active} onClick={() => chooseMode(mode.value)}>
                  <Icon size={16} aria-hidden="true" />
                  <span className="scope-option-text">
                    <span>{mode.label}</span>
                    <small>{mode.description}</small>
                  </span>
                  {active ? <Check size={15} aria-hidden="true" className="scope-check" /> : null}
                </button>
              );
            })}
          </div>

          {scope.mode === "SPECIFIC" ? (
            <div className="scope-picker">
              {documents.length >= FILTER_FROM ? (
                <label className="scope-filter">
                  <Search size={14} aria-hidden="true" />
                  <input value={filter} placeholder="Filter documents" aria-label="Filter documents" onChange={(event) => setFilter(event.target.value)} />
                </label>
              ) : null}
              {documents.length ? (
                <ul className="scope-list">
                  {shownDocuments.map((document) => (
                    <li key={document.id}>
                      <label className="scope-item">
                        <input type="checkbox" checked={scope.documentIds.includes(document.id)} onChange={() => toggleDocument(document.id)} />
                        <span>{document.title || document.fileName}</span>
                      </label>
                    </li>
                  ))}
                  {!shownDocuments.length ? <li className="scope-empty">No document matches.</li> : null}
                </ul>
              ) : (
                <p className="scope-empty">Upload documents first to search specific ones.</p>
              )}
            </div>
          ) : null}

          {scope.mode === "COLLECTION" ? (
            <div className="scope-picker">
              {collections.length ? (
                <ul className="scope-list">
                  {collections.map((collection) => (
                    <li key={collection.id}>
                      <label className="scope-item">
                        <input
                          type="radio"
                          name={`${menuId}-collection`}
                          checked={scope.collectionId === collection.id}
                          onChange={() => {
                            onChange({ ...scope, collectionId: collection.id });
                            setOpen(false);
                          }}
                        />
                        <span>{collection.name}</span>
                        <small>{collection.documentIds.length}</small>
                      </label>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="scope-empty">Create a collection first on the Collections page.</p>
              )}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
