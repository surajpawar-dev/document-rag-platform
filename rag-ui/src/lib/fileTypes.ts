/** File types the upload service accepts, keyed by extension. */
const CONTENT_TYPES: Record<string, string> = {
  ".pdf": "application/pdf",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".markdown": "text/markdown",
  ".html": "text/html",
  ".htm": "text/html"
};

/** Value for a file input's accept attribute. */
export const ACCEPTED_FILE_TYPES = [...Object.keys(CONTENT_TYPES), ...new Set(Object.values(CONTENT_TYPES))].join(",");

function extensionOf(fileName: string) {
  const dot = fileName.lastIndexOf(".");
  return dot < 0 ? "" : fileName.slice(dot).toLowerCase();
}

/** Whether the upload service takes a file of this kind. */
export function isAcceptedFile(file: File) {
  return extensionOf(file.name) in CONTENT_TYPES;
}

/**
 * The content type the upload service expects for a file. Browsers often give no type for
 * Markdown and some text files, so the type comes from the extension.
 */
export function contentTypeOf(file: File) {
  return CONTENT_TYPES[extensionOf(file.name)] ?? (file.type || "application/octet-stream");
}

/** The same file, labelled with the content type the upload service expects. */
export function withContentType(file: File) {
  const type = contentTypeOf(file);
  return file.type === type ? file : new File([file], file.name, { type, lastModified: file.lastModified });
}
