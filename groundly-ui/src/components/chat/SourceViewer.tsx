import { FileText, X } from "lucide-react";
import { type AnimationEvent, lazy, type PointerEvent, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Citation } from "../../lib/citations";
import { openDocumentFile } from "../../lib/documentsApi";
import { originalKindOf } from "../../lib/originalKind";
import { loadPage } from "../../lib/pageCache";
import type { ChunkRecord } from "../../lib/types";
import { IconButton } from "../ui/IconButton";
import { FileSkeleton } from "./FileSkeleton";
import { OriginalFile } from "./OriginalFile";

/** The PDF reader is large, so it loads on its own: while a PDF's source is open, ahead of the tap. */
const loadPdfReader = () => import("./PdfOriginal");
const PdfOriginal = lazy(loadPdfReader);

type OpenedFile = Awaited<ReturnType<typeof openDocumentFile>>;

interface SourceViewerProps {
  citation: Citation;
  onClose: () => void;
}

interface PageText {
  id: string;
  content: string;
  cited: boolean;
}

/** How far a sheet is pulled down, in pixels, before letting go closes it. */
const PULL_TO_CLOSE = 96;
/** The longest the closing slide may take before the viewer is removed anyway. */
const CLOSE_FALLBACK_MS = 360;
/** How long the panel takes to grow or shrink to new contents. */
const RESIZE_MS = 280;
/** The PDF reader starts loading once the opening slide is over, so it doesn't cost the slide frames. */
const PRELOAD_AFTER_MS = 400;

const isPdfName = (fileName: string) => /\.pdf$/i.test(fileName);
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Shows a cited page with the passages the answer used marked, and the original file on request.
 * On a phone it is a sheet that slides up from the bottom and can be pulled down to close.
 */
export function SourceViewer({ citation, onClose }: SourceViewerProps) {
  const [pageChunks, setPageChunks] = useState<ChunkRecord[] | null>(null);
  const [file, setFile] = useState<OpenedFile | null>(null);
  const [showingFile, setShowingFile] = useState(false);
  const [fileError, setFileError] = useState("");
  const [closing, setClosing] = useState(false);
  const [pdfFallback, setPdfFallback] = useState(false);
  const usePdfFallback = useCallback(() => setPdfFallback(true), []);
  const panelRef = useRef<HTMLElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const pull = useRef<{ startY: number; startTime: number; offset: number } | null>(null);
  const fileRequest = useRef<Promise<OpenedFile> | null>(null);
  const lastHeight = useRef(0);
  const resize = useRef<{ animation: Animation; from: number; to: number } | null>(null);

  const requestClose = useCallback(() => setClosing(true), []);

  // The slide out plays before the viewer goes. If the animation never reports its end, it goes anyway.
  useEffect(() => {
    if (!closing) return;
    const timer = window.setTimeout(onClose, CLOSE_FALLBACK_MS);
    return () => window.clearTimeout(timer);
  }, [closing, onClose]);

  const onAnimationEnd = (event: AnimationEvent<HTMLElement>) => {
    if (closing && event.target === event.currentTarget) onClose();
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") requestClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [requestClose]);

  // Keyboard focus moves into the viewer, and back to the source that opened it when it closes.
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panelRef.current?.focus({ preventScroll: true });
    return () => opener?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (citation.page === undefined || citation.shared) return;
    let current = true;
    loadPage(citation.documentId, citation.page)
      .then((chunks) => {
        if (current) setPageChunks(chunks);
      })
      .catch(() => {
        if (current) setPageChunks([]);
      });
    return () => {
      current = false;
    };
  }, [citation.documentId, citation.page, citation.shared]);

  // The file is asked for once, as soon as a finger is on the button, and kept while the viewer is open,
  // so going back to the cited text and to the file again is instant.
  const fetchFile = useCallback(() => {
    if (!fileRequest.current) {
      const started = openDocumentFile(citation.documentId);
      fileRequest.current = started;
      started.catch(() => {
        if (fileRequest.current === started) fileRequest.current = null;
      });
    }
    return fileRequest.current;
  }, [citation.documentId]);

  useEffect(
    () => () => {
      void fileRequest.current?.then((opened) => URL.revokeObjectURL(opened.url)).catch(() => undefined);
    },
    []
  );

  useEffect(() => {
    if (citation.shared || !isPdfName(citation.fileName)) return;
    const timer = window.setTimeout(() => void loadPdfReader().catch(() => undefined), PRELOAD_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [citation.fileName, citation.shared]);

  // When the contents change height, the panel grows or shrinks to them instead of jumping.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    let from = lastHeight.current;
    const running = resize.current?.animation.playState === "running" ? resize.current : null;
    const runningTime = running?.animation.currentTime ?? null;
    if (running) {
      from = panel.offsetHeight;
      running.animation.cancel();
    }
    const to = panel.offsetHeight;
    lastHeight.current = to;
    const grow = (start: number, end: number) =>
      panel.animate([{ height: `${start}px` }, { height: `${end}px` }], { duration: RESIZE_MS, easing: "cubic-bezier(0.2, 0, 0, 1)" });
    if (running && Math.abs(running.to - to) < 2) {
      // The contents changed but not their height: the grow carries on from where it was.
      const animation = grow(running.from, running.to);
      animation.currentTime = runningTime;
      resize.current = { ...running, animation };
      return;
    }
    if (from === 0 || Math.abs(from - to) < 2 || closing || pull.current || reducedMotion()) return;
    resize.current = { animation: grow(from, to), from, to };
  });

  // The cited passages show straight away; the rest of the page fills in around them when it arrives.
  const text = useMemo<PageText[]>(() => {
    const citedIds = new Set(citation.passages.map((passage) => passage.chunkId));
    if (pageChunks && pageChunks.length > 0) {
      return [...pageChunks]
        .sort((left, right) => left.chunkOrder - right.chunkOrder)
        .map((chunk) => ({ id: chunk.id, content: chunk.content, cited: citedIds.has(chunk.id) }));
    }
    return citation.passages.map((passage) => ({ id: passage.chunkId, content: passage.content, cited: true }));
  }, [citation.passages, pageChunks]);

  // Once the whole page is in, the first marked passage is brought into view without a visible jump.
  useLayoutEffect(() => {
    const box = textRef.current;
    const mark = box?.querySelector("mark");
    if (!box || !mark || !pageChunks?.length) return;
    const top = mark.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    box.scrollTop = Math.max(0, top - box.clientHeight / 4);
  }, [pageChunks, showingFile]);

  // The viewer changes to the file's shape at once, and the file fills it in when it arrives.
  const showFile = async () => {
    setFileError("");
    setShowingFile(true);
    try {
      const opened = await fetchFile();
      setFile(opened);
    } catch (error) {
      setShowingFile(false);
      setFileError(error instanceof Error ? error.message : "The file could not be opened.");
    }
  };
  const prefetchFile = () => {
    if (!citation.shared) void fetchFile().catch(() => undefined);
  };

  // Pulling the sheet's top edge down follows the finger; far or fast enough closes it.
  const onPullStart = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType === "mouse" || (event.target as HTMLElement).closest("button, a")) return;
    pull.current = { startY: event.clientY, startTime: event.timeStamp, offset: 0 };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPullMove = (event: PointerEvent<HTMLElement>) => {
    const panel = panelRef.current;
    if (!pull.current || !panel) return;
    pull.current.offset = Math.max(0, event.clientY - pull.current.startY);
    panel.style.setProperty("--pull", `${pull.current.offset}px`);
    panel.classList.add("is-pulled");
  };
  const onPullEnd = (event: PointerEvent<HTMLElement>) => {
    const panel = panelRef.current;
    const state = pull.current;
    pull.current = null;
    if (!state || !panel) return;
    const speed = state.offset / Math.max(1, event.timeStamp - state.startTime);
    panel.classList.remove("is-pulled");
    if (state.offset > PULL_TO_CLOSE || (state.offset > 24 && speed > 0.6)) {
      requestClose();
    } else {
      panel.style.setProperty("--pull", "0px");
    }
  };

  const kind = file ? originalKindOf(file.type, citation.fileName) : null;
  const passageTexts = useMemo(() => citation.passages.map((passage) => passage.content), [citation.passages]);
  const where = citation.page === undefined ? "Cited passage" : `Page ${citation.page}`;
  const waitingForPage = citation.page !== undefined && pageChunks === null && !citation.shared;

  return (
    <div className={`viewer-backdrop${closing ? " is-closing" : ""}`} role="presentation" onClick={requestClose}>
      <section
        ref={panelRef}
        className={`source-viewer${closing ? " is-closing" : ""}`}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-label={citation.number ? `Source ${citation.number}: ${citation.fileName}` : `Source: ${citation.fileName}`}
        onClick={(event) => event.stopPropagation()}
        onAnimationEnd={onAnimationEnd}
      >
        <header className="viewer-header" onPointerDown={onPullStart} onPointerMove={onPullMove} onPointerUp={onPullEnd} onPointerCancel={onPullEnd}>
          <span className="sheet-handle" aria-hidden="true" />
          <div>
            {citation.number ? <span className="cite-number">{citation.number}</span> : null}
            <strong>{citation.fileName}</strong>
            <span className="viewer-where">{where}</span>
          </div>
          <IconButton label="Close" onClick={requestClose}>
            <X size={18} />
          </IconButton>
        </header>

        {showingFile && !file ? (
          <FileSkeleton pdf={isPdfName(citation.fileName)} />
        ) : showingFile && file ? (
          kind === "pdf" && !pdfFallback ? (
            <Suspense fallback={<FileSkeleton pdf />}>
              <PdfOriginal
                blob={file.blob}
                fileName={citation.fileName}
                page={citation.page}
                passages={passageTexts}
                onUnavailable={usePdfFallback}
              />
            </Suspense>
          ) : kind === "pdf" ? (
            <iframe
              className="viewer-file"
              title={citation.fileName}
              src={citation.page === undefined ? file.url : `${file.url}#page=${citation.page}`}
            />
          ) : kind ? (
            <OriginalFile kind={kind} blob={file.blob} fileName={citation.fileName} passages={passageTexts} />
          ) : (
            <p className="viewer-note">
              This file type opens outside the page.{" "}
              <a href={file.url} download={citation.fileName}>
                Download {citation.fileName}
              </a>
            </p>
          )
        ) : (
          <div className={`viewer-text${pageChunks?.length ? " has-page" : ""}`} ref={textRef} aria-busy={waitingForPage}>
            {text.map((part) =>
              part.cited ? (
                <p key={part.id}>
                  <mark>{part.content}</mark>
                </p>
              ) : (
                <p key={part.id} className="page-context">
                  {part.content}
                </p>
              )
            )}
            {waitingForPage ? <span className="viewer-loading" aria-hidden="true" /> : null}
          </div>
        )}

        <footer className="viewer-footer">
          {fileError ? <span className="error-text">{fileError}</span> : null}
          {citation.shared ? (
            <span className="viewer-note">Only the quoted passage is shared. The file stays with its owner.</span>
          ) : showingFile ? (
            <>
              {file && kind ? (
                <a className="viewer-download" href={file.url} download={citation.fileName}>
                  Download
                </a>
              ) : null}
              <button type="button" className="secondary-button" onClick={() => setShowingFile(false)}>
                Show the cited text
              </button>
            </>
          ) : (
            <button
              type="button"
              className="secondary-button"
              onPointerDown={prefetchFile}
              onClick={() => void showFile()}
            >
              <FileText size={16} />
              {citation.page === undefined ? "Open the file" : `Open the file at page ${citation.page}`}
            </button>
          )}
        </footer>
      </section>
    </div>
  );
}
