import { CheckCircle2, FolderUp, Link2, RotateCcw, UploadCloud, X, XCircle } from "lucide-react";
import { type DragEvent, type FormEvent, useEffect, useRef, useState } from "react";
import { ACCEPTED_FILE_TYPES, isAcceptedFile } from "../../lib/fileTypes";
import { droppedFiles, type PickedFile, pickedFiles } from "../../lib/folderFiles";
import { describeProblems, type FileProblem, findProblem, limitsFrom, type UploadLimits } from "../../lib/uploadChecks";
import { getUploadUsage } from "../../lib/usageApi";
import { LinkImport } from "./LinkImport";

type ItemStatus = "waiting" | "uploading" | "done" | "failed";

interface UploadItem {
  id: string;
  file: File;
  path: string;
  status: ItemStatus;
  progress: number;
  error?: string;
}

interface DocumentUploadProps {
  /** Uploads one file and reports the share sent so far; rejects when the upload fails. */
  onUpload: (file: File, title: string, onProgress: (share: number) => void) => Promise<void>;
  /** Imports a web page or a shared Google Drive file by its link. Left out, the link option is hidden. */
  onImportLink?: (url: string, title: string) => Promise<void>;
}

/** How many files upload at the same time. */
const PARALLEL_UPLOADS = 3;
/** The most files one batch takes, so a large folder cannot flood the upload service. */
const MAX_FILES = 100;

let nextId = 0;

function titleOf(file: File) {
  const dot = file.name.lastIndexOf(".");
  return dot > 0 ? file.name.slice(0, dot) : file.name;
}

export function DocumentUpload({ onUpload, onImportLink }: DocumentUploadProps) {
  const [items, setItems] = useState<UploadItem[]>([]);
  const [title, setTitle] = useState("");
  const [notice, setNotice] = useState("");
  const [dragging, setDragging] = useState(false);
  const [running, setRunning] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const folderInput = useRef<HTMLInputElement>(null);
  const itemsRef = useRef(items);
  const limitsRef = useRef<UploadLimits | undefined>(undefined);
  itemsRef.current = items;

  useEffect(() => {
    // The size limit lets a too-large file be refused here, before any of it is sent.
    let active = true;
    getUploadUsage()
      .then((usage) => {
        if (active) limitsRef.current = limitsFrom(usage);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    // React has no prop for folder picking, so the attribute is set by hand.
    folderInput.current?.setAttribute("webkitdirectory", "");
  }, []);

  const update = (id: string, change: Partial<UploadItem>) =>
    setItems((current) => current.map((item) => (item.id === id ? { ...item, ...change } : item)));

  const add = async (picked: PickedFile[]) => {
    const known = picked.filter(({ file }) => isAcceptedFile(file));
    const skipped = picked.length - known.length;
    const limits = limitsRef.current;
    const found = await Promise.all(known.map(async (entry) => ({ entry, problem: await findProblem(entry.file, limits) })));
    const problems = new Map<FileProblem, string[]>();
    for (const { entry, problem } of found) {
      if (problem) problems.set(problem, [...(problems.get(problem) ?? []), entry.file.name]);
    }
    const accepted = found.filter(({ problem }) => !problem).map(({ entry }) => entry);
    const room = Math.max(0, MAX_FILES - itemsRef.current.filter((item) => item.status !== "done").length);
    const taken = accepted.slice(0, room);
    const messages: string[] = [];
    if (skipped > 0) {
      messages.push(`Skipped ${skipped} ${skipped === 1 ? "file that is" : "files that are"} not PDF, Word, text, Markdown or HTML.`);
    }
    const problemText = describeProblems(problems, limits);
    if (problemText) messages.push(problemText);
    if (accepted.length > taken.length) {
      messages.push(`Only ${MAX_FILES} files can wait at once, so ${accepted.length - taken.length} were left out.`);
    }
    setNotice(messages.join(" "));
    setItems((current) => [
      ...current,
      ...taken.map(({ file, path }) => ({ id: `upload-${nextId++}`, file, path, status: "waiting" as const, progress: 0 }))
    ]);
  };

  const uploadOne = async (item: UploadItem, single: boolean) => {
    update(item.id, { status: "uploading", progress: 0, error: undefined });
    try {
      const name = single && title.trim() ? title.trim() : titleOf(item.file);
      await onUpload(item.file, name, (share) => update(item.id, { progress: share }));
      update(item.id, { status: "done", progress: 1 });
    } catch (error) {
      update(item.id, { status: "failed", error: error instanceof Error ? error.message : "Upload failed." });
    }
  };

  const start = async (event?: FormEvent) => {
    event?.preventDefault();
    const queue = itemsRef.current.filter((item) => item.status === "waiting" || item.status === "failed");
    if (queue.length === 0) return;
    const single = itemsRef.current.length === 1;
    setRunning(true);
    const workers = Array.from({ length: Math.min(PARALLEL_UPLOADS, queue.length) }, async () => {
      for (let item = queue.shift(); item; item = queue.shift()) {
        await uploadOne(item, single);
      }
    });
    await Promise.all(workers);
    setRunning(false);
    setTitle("");
  };

  const onDrop = async (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    await add(await droppedFiles(event.dataTransfer));
  };

  const waiting = items.filter((item) => item.status === "waiting" || item.status === "failed").length;
  const finished = items.filter((item) => item.status === "done").length;
  const failed = items.filter((item) => item.status === "failed").length;

  return (
    <form
      className={`upload-panel glass-panel${dragging ? " dragging" : ""}`}
      onSubmit={(event) => void start(event)}
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => void onDrop(event)}
    >
      <div className="upload-pickers">
        <label className="file-drop">
          <UploadCloud size={24} />
          <span>Drop files or folders here, or choose PDF, Word, text, Markdown or HTML files</span>
          <input
            type="file"
            multiple
            accept={ACCEPTED_FILE_TYPES}
            onChange={(event) => {
              void add(pickedFiles(event.target.files));
              event.target.value = "";
            }}
          />
        </label>
        <label className="folder-pick">
          <FolderUp size={18} />
          <span>Choose a folder</span>
          <input
            ref={folderInput}
            type="file"
            multiple
            onChange={(event) => {
              void add(pickedFiles(event.target.files));
              event.target.value = "";
            }}
          />
        </label>
        {onImportLink ? (
          <button
            type="button"
            className={`folder-pick${linkOpen ? " active" : ""}`}
            aria-expanded={linkOpen}
            onClick={() => setLinkOpen((open) => !open)}
          >
            <Link2 size={18} />
            <span>From a link</span>
          </button>
        ) : null}
      </div>

      {onImportLink && linkOpen ? <LinkImport onImport={onImportLink} onClose={() => setLinkOpen(false)} /> : null}

      {items.length === 1 ? (
        <input value={title} placeholder="Document title" onChange={(event) => setTitle(event.target.value)} />
      ) : null}

      {notice ? <p className="upload-notice">{notice}</p> : null}

      {items.length > 0 ? (
        <ul className="upload-queue">
          {items.map((item) => (
            <li key={item.id} className={`upload-item ${item.status}`}>
              <span className="upload-name" title={item.path}>
                {item.path}
              </span>
              <span className="upload-bar" aria-label={`${item.path} ${Math.round(item.progress * 100)}% sent`}>
                <span style={{ width: `${Math.round(item.progress * 100)}%` }} />
              </span>
              <span className="upload-state">
                {item.status === "done" ? <CheckCircle2 size={16} aria-label="Uploaded" /> : null}
                {item.status === "failed" ? <XCircle size={16} aria-label="Failed" /> : null}
                {item.status === "uploading" ? `${Math.round(item.progress * 100)}%` : null}
                {item.status === "waiting" ? "Waiting" : null}
              </span>
              {item.status === "waiting" || item.status === "failed" ? (
                <button
                  type="button"
                  className="upload-remove"
                  title="Remove"
                  aria-label={`Remove ${item.path}`}
                  disabled={running}
                  onClick={() => setItems((current) => current.filter((other) => other.id !== item.id))}
                >
                  <X size={14} />
                </button>
              ) : null}
              {item.error ? <span className="upload-error">{item.error}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="upload-actions">
        {finished > 0 && !running ? (
          <button type="button" className="secondary-button" onClick={() => setItems((current) => current.filter((item) => item.status !== "done"))}>
            Clear uploaded
          </button>
        ) : null}
        <button type="submit" disabled={waiting === 0 || running}>
          {running ? (
            "Uploading..."
          ) : failed > 0 && failed === waiting ? (
            <>
              <RotateCcw size={16} /> Retry {failed === 1 ? "1 file" : `${failed} files`}
            </>
          ) : waiting > 1 ? (
            `Upload ${waiting} files`
          ) : (
            "Upload"
          )}
        </button>
      </div>
    </form>
  );
}
