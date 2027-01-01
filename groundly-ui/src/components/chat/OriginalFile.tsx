import { ChevronDown, ChevronUp } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { OriginalKind } from "../../lib/originalKind";
import { markPassages, PASSAGE_MARK_CLASS } from "../../lib/passageMarks";
import { safeHtmlDocument } from "../../lib/safeHtml";
import { renderWordDocument } from "../../lib/wordDocument";
import { IconButton } from "../ui/IconButton";

/** How the marks look inside a web page's own frame, where the app's styles don't reach. */
const FRAME_MARK_STYLE = `
  .${PASSAGE_MARK_CLASS} { background: #fef3c7; color: inherit; border-radius: 2px; transition: background-color 200ms; }
  .${PASSAGE_MARK_CLASS}.is-current { background: #fde047; }
`;

interface OriginalFileProps {
  kind: Exclude<OriginalKind, "pdf">;
  blob: Blob;
  fileName: string;
  passages: string[];
}

/** Brings a mark to about a third of the way down its scrolling box, without moving the page around it. */
function bringIntoView(mark: HTMLElement, box: HTMLElement) {
  const boxTop = box === box.ownerDocument.scrollingElement ? 0 : box.getBoundingClientRect().top;
  const top = mark.getBoundingClientRect().top - boxTop + box.scrollTop;
  box.scrollTo({ top: Math.max(0, top - box.clientHeight / 3), behavior: "auto" });
}

/**
 * The original Word file, web page or text file, opened at the cited passage with it marked on
 * the page itself. When the passage can't be found, the file opens at the top and says so.
 */
export function OriginalFile({ kind, blob, fileName, passages }: OriginalFileProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const passagesFound = useRef<HTMLElement[][]>([]);
  const [frameSource, setFrameSource] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [error, setError] = useState("");
  const [found, setFound] = useState(0);
  const [current, setCurrent] = useState(0);

  const scrollBox = useCallback(() => {
    if (kind === "html") return frameRef.current?.contentDocument?.scrollingElement as HTMLElement | null | undefined;
    return boxRef.current;
  }, [kind]);

  const show = useCallback(
    (index: number) => {
      const passage = passagesFound.current[index];
      const box = scrollBox();
      if (!passage || !box) return;
      passagesFound.current.forEach((marks) => marks.forEach((mark) => mark.classList.toggle("is-current", marks === passage)));
      bringIntoView(passage[0], box);
      setCurrent(index);
    },
    [scrollBox]
  );

  const markAndShow = useCallback(
    (root: Node) => {
      passagesFound.current = markPassages(root, passages);
      setFound(passagesFound.current.length);
      setState("ready");
      if (passagesFound.current.length > 0) requestAnimationFrame(() => show(0));
    },
    [passages, show]
  );

  useEffect(() => {
    let live = true;
    const box = boxRef.current;
    const load = async () => {
      try {
        if (kind === "html") {
          setFrameSource(safeHtmlDocument(await blob.text(), FRAME_MARK_STYLE));
          return;
        }
        if (!box) return;
        const content =
          kind === "word"
            ? await renderWordDocument(blob)
            : Object.assign(document.createElement("pre"), { className: "original-plain", textContent: await blob.text() });
        if (!live) return;
        box.replaceChildren(content);
        markAndShow(box);
      } catch (caught) {
        if (!live) return;
        setError(caught instanceof Error ? caught.message : "This file couldn't be shown.");
        setState("failed");
      }
    };
    void load();
    return () => {
      live = false;
      box?.replaceChildren();
    };
  }, [blob, kind, markAndShow]);

  const onFrameLoad = () => {
    const body = frameRef.current?.contentDocument?.body;
    if (body) markAndShow(body);
  };

  const label =
    state === "loading"
      ? "Finding the passage..."
      : state === "failed"
        ? error
        : found === 0
          ? "The exact words weren't found in this file, so it opens at the top."
          : found === 1
            ? "Cited passage marked"
            : `Passage ${current + 1} of ${found}`;

  return (
    <div className={`original-file is-${kind}`}>
      <div className="original-bar" role="status" aria-live="polite">
        <span className={state === "failed" ? "error-text" : undefined}>{label}</span>
        {found > 1 ? (
          <span className="original-steps">
            <IconButton label="Previous passage" disabled={current === 0} onClick={() => show(current - 1)}>
              <ChevronUp size={16} />
            </IconButton>
            <IconButton label="Next passage" disabled={current === found - 1} onClick={() => show(current + 1)}>
              <ChevronDown size={16} />
            </IconButton>
          </span>
        ) : null}
      </div>
      {kind === "html" ? (
        frameSource === null ? null : (
          <iframe
            ref={frameRef}
            className="original-frame"
            title={fileName}
            sandbox="allow-same-origin"
            referrerPolicy="no-referrer"
            srcDoc={frameSource}
            onLoad={onFrameLoad}
          />
        )
      ) : (
        <div ref={boxRef} className={`original-page${kind === "word" ? " is-word" : ""}`} aria-busy={state === "loading"} />
      )}
    </div>
  );
}
