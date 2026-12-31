export interface SentResponse {
  status: number;
  body: string;
  contentType: string;
}

export interface SendOptions {
  method: string;
  body: XMLHttpRequestBodyInit;
  headers?: Record<string, string>;
  /** Called with the share of the body sent so far, from 0 to 1. */
  onProgress?: (share: number) => void;
}

/**
 * Sends a request with XMLHttpRequest, because fetch cannot report how much of an upload has been
 * sent. Resolves with any HTTP status; rejects only when the request could not be made.
 */
export function sendWithProgress(url: string, options: SendOptions): Promise<SentResponse> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open(options.method, url);
    for (const [name, value] of Object.entries(options.headers ?? {})) {
      request.setRequestHeader(name, value);
    }
    request.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        options.onProgress?.(event.loaded / event.total);
      }
    };
    request.onload = () =>
      resolve({
        status: request.status,
        body: request.responseText,
        contentType: request.getResponseHeader("Content-Type") ?? ""
      });
    request.onerror = () => reject(new Error("The upload could not reach the server."));
    request.onabort = () => reject(new Error("The upload was stopped."));
    request.send(options.body);
  });
}

/** A Response built from what sendWithProgress got back, so the usual error reading works. */
export function toResponse(sent: SentResponse) {
  return new Response(sent.body || null, {
    status: sent.status,
    headers: sent.contentType ? { "Content-Type": sent.contentType } : undefined
  });
}
