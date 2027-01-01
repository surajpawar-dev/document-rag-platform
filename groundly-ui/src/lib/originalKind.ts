/** The kinds of original file the source viewer can open at a cited passage. */
export type OriginalKind = "pdf" | "word" | "html" | "text";

const KIND_BY_TYPE: Record<string, OriginalKind> = {
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "word",
  "text/html": "html",
  "text/plain": "text",
  "text/markdown": "text"
};

const KIND_BY_EXTENSION: Record<string, OriginalKind> = {
  pdf: "pdf",
  docx: "word",
  html: "html",
  htm: "html",
  txt: "text",
  md: "text",
  markdown: "text"
};

/** What kind of file this is, from its content type or, when the type is missing, its name. */
export function originalKindOf(type: string, fileName: string): OriginalKind | null {
  const byType = KIND_BY_TYPE[type.split(";")[0].trim().toLowerCase()];
  if (byType) return byType;
  const extension = fileName.slice(fileName.lastIndexOf(".") + 1).toLowerCase();
  return KIND_BY_EXTENSION[extension] ?? null;
}
