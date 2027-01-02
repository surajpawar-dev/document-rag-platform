import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from "lucide-react";
import { GlobalWorkerOptions, getDocument, TextLayer, type PDFDocumentProxy, type RenderTask } from "pdfjs-dist/legacy/build/pdf.mjs";
// The legacy build carries its own fill-ins for browser features that only the newest browsers have.
import PdfWorker from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker";
import { useCallback, useEffect, useRef, useState } from "react";
import { bringIntoView, markPassages } from "../../lib/passageMarks";
import { IconButton } from "../ui/IconButton";

// One background worker reads every PDF opened in this visit, so opening the next one starts faster.
GlobalWorkerOptions.workerPort = new PdfWorker();

/** Pages are drawn sharper than the screen needs up to this factor, so text stays crisp on phones. */
const MAX_PIXEL_RATIO = 2;
/** Width changes smaller than this don't redraw the page. */
const REDRAW_WIDTH_STEP = 48;

interface PdfOriginalProps {
  blob: Blob;
  fileName: string;
  /** The cited page, counted from 1. */
  page?: number;
  passages: string[];
  /** Called when the PDF can't be drawn here, so the browser's own viewer can show it instead. */
  onUnavailable: () => void;
}

/**
 * The original PDF, drawn page by page, opened at the cited page with the cited passage marked on
 * the page itself. The text layer sits over the drawing, so the words can also be selected and copied.
 */
export default function PdfOriginal({ blob, fileName, page, passages, onUnavailable }: PdfOriginalProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const found = useRef<HTMLElement[][]>([]);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [pageNumber, setPageNumber] = useState(page ?? 1);
  const [width, setWidth] = useState(0);
  const [drawing, setDrawing] = useState(true);
  const [hasDrawing, setHasDrawing] = useState(false);
  const [passageCount, setPassageCount] = useState(0);
  const [current, setCurrent] = useState(0);

  // Destroying the loading task also closes the document and its worker.
  useEffect(() => {
    let live = true;
    const loading = blob.arrayBuffer().then((data) => getDocument({ data: new Uint8Array(data) }));
    loading
      .then((loadingTask) => loadingTask.promise)
      .then((document) => {
        if (!live) return;
        setPdf(document);
        setPageNumber((wanted) => Math.min(Math.max(1, wanted), document.numPages));
      })
      .catch(() => {
        if (live) onUnavailable();
      });
    return () => {
      live = false;
      void loading.then((loadingTask) => loadingTask.destroy()).catch(() => undefined);
    };
  }, [blob, onUnavailable]);

  // The page is drawn to fit the width of the viewer, and again when that width changes a lot.
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const measure = () => {
      // The page fits inside the padding, so the padding is taken off the width.
      const style = getComputedStyle(box);
      const next = box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      setWidth((previous) => (Math.abs(previous - next) >= REDRAW_WIDTH_STEP ? next : previous));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  const show = useCallback((index: number) => {
    const passage = found.current[index];
    const box = boxRef.current;
    if (!passage || !box) return;
    found.current.forEach((marks) => marks.forEach((mark) => mark.classList.toggle("is-current", marks === passage)));
    bringIntoView(passage[0], box);
    setCurrent(index);
  }, []);

  // Each page is drawn out of sight and swapped in when it's ready, already scrolled to the passage,
  // so the page never shows half drawn, blank or in the wrong place.
  useEffect(() => {
    const sheet = sheetRef.current;
    if (!pdf || !sheet || width === 0) return;
    let live = true;
    let render: RenderTask | null = null;
    let textLayer: TextLayer | null = null;
    let swapped = false;
    const canvas = document.createElement("canvas");
    canvas.className = "pdf-canvas is-pending";
    const layer = document.createElement("div");
    layer.className = "textLayer is-pending";
    setDrawing(true);
    const draw = async () => {
      const pdfPage = await pdf.getPage(pageNumber);
      if (!live) return;
      const natural = pdfPage.getViewport({ scale: 1 });
      const scale = width / natural.width;
      const viewport = pdfPage.getViewport({ scale });
      const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
      canvas.width = Math.floor(viewport.width * ratio);
      canvas.height = Math.floor(viewport.height * ratio);
      sheet.style.width = `${Math.floor(viewport.width)}px`;
      sheet.style.height = `${Math.floor(viewport.height)}px`;
      sheet.style.setProperty("--total-scale-factor", String(scale));
      sheet.append(canvas, layer);
      render = pdfPage.render({
        canvas,
        viewport,
        transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0]
      });
      textLayer = new TextLayer({ textContentSource: pdfPage.streamTextContent(), container: layer, viewport });
      await Promise.all([render.promise, textLayer.render()]);
      if (!live) return;
      sheet.querySelectorAll(".pdf-canvas:not(.is-pending), .textLayer:not(.is-pending)").forEach((old) => old.remove());
      swapped = true;
      layer.classList.remove("is-pending");
      found.current = markPassages(layer, passages);
      setPassageCount(found.current.length);
      if (found.current.length > 0) show(0);
      else boxRef.current?.scrollTo({ top: 0 });
      setHasDrawing(true);
      setDrawing(false);
      // The new drawing fades in over the blank page, or over the page it replaces.
      requestAnimationFrame(() => canvas.classList.remove("is-pending"));
    };
    draw().catch((error: unknown) => {
      if (live && !(error instanceof Error && error.name === "RenderingCancelledException")) onUnavailable();
    });
    return () => {
      live = false;
      render?.cancel();
      textLayer?.cancel();
      if (!swapped) {
        canvas.remove();
        layer.remove();
      }
    };
  }, [pdf, pageNumber, width, passages, show, onUnavailable]);

  const pages = pdf?.numPages ?? 0;
  const onCitedPage = page === undefined || pageNumber === page;
  const label = drawing
    ? "Finding the passage..."
    : !onCitedPage
      ? `The cited passage is on page ${page}.`
      : passageCount === 0
        ? "The exact words weren't found on this page, so it opens at the top."
        : passageCount === 1
          ? "Cited passage marked"
          : `Passage ${current + 1} of ${passageCount}`;

  return (
    <div className="original-file is-pdf">
      <div className="original-bar" role="status" aria-live="polite">
        <span>{label}</span>
        <span className="original-steps">
          {passageCount > 1 && onCitedPage ? (
            <>
              <IconButton label="Previous passage" disabled={current === 0} onClick={() => show(current - 1)}>
                <ChevronUp size={16} />
              </IconButton>
              <IconButton label="Next passage" disabled={current === passageCount - 1} onClick={() => show(current + 1)}>
                <ChevronDown size={16} />
              </IconButton>
            </>
          ) : null}
          {pages > 1 ? (
            <span className="pdf-pages">
              <IconButton label="Previous page" disabled={pageNumber <= 1} onClick={() => setPageNumber((number) => number - 1)}>
                <ChevronLeft size={16} />
              </IconButton>
              <span className="pdf-page-count">
                {pageNumber} / {pages}
              </span>
              <IconButton label="Next page" disabled={pageNumber >= pages} onClick={() => setPageNumber((number) => number + 1)}>
                <ChevronRight size={16} />
              </IconButton>
            </span>
          ) : null}
        </span>
      </div>
      <div ref={boxRef} className="original-page is-pdf" aria-busy={drawing}>
        <div
          ref={sheetRef}
          className={`pdf-sheet${hasDrawing ? "" : " is-empty"}${drawing ? " is-drawing" : ""}`}
          aria-label={`${fileName}, page ${pageNumber}`}
        />
      </div>
    </div>
  );
}
