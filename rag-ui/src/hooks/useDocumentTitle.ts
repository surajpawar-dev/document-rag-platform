import { useEffect } from "react";

export const APP_NAME = "RAG Assistant";

/** Sets the browser tab's title to the page's name followed by the app's. */
export function useDocumentTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} · ${APP_NAME}` : APP_NAME;
  }, [title]);
}
