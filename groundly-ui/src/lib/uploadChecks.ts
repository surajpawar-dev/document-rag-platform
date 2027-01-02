import { formatBytes } from "./format";
import type { UploadUsage } from "./usageApi";

/**
 * Checks a file in the browser before any of it is sent, so a file the upload service would refuse
 * never leaves the person's computer. The upload service checks everything again; this only saves
 * a wasted upload.
 */

/** What the upload service allows, as far as the browser knows. */
export interface UploadLimits {
  /** The largest single file; 0 when unknown. */
  maxFileSizeBytes: number;
  /** Storage the person has left; undefined when they have no storage limit. */
  storageLeftBytes?: number;
}

export type FileProblem = "empty" | "too-large" | "no-room" | "wrong-content";

/** How many leading bytes are read, the same as the upload service reads. */
const HEAD_BYTES = 512;

/** How binary types start. Text types must have no zero bytes in their first bytes. */
const SIGNATURES: Record<string, number[]> = {
  ".pdf": [0x25, 0x50, 0x44, 0x46, 0x2d], // %PDF-
  ".docx": [0x50, 0x4b, 0x03, 0x04] // PK.. (a zip)
};

export function limitsFrom(usage: UploadUsage): UploadLimits {
  return {
    maxFileSizeBytes: usage.maxFileSizeBytes ?? 0,
    storageLeftBytes: usage.storageLimitBytes > 0 ? Math.max(0, usage.storageLimitBytes - usage.storageBytes) : undefined
  };
}

function extensionOf(fileName: string) {
  const dot = fileName.lastIndexOf(".");
  return dot < 0 ? "" : fileName.slice(dot).toLowerCase();
}

async function readHead(file: File) {
  const head = file.slice(0, HEAD_BYTES);
  if (typeof head.arrayBuffer === "function") {
    return new Uint8Array(await head.arrayBuffer());
  }
  // Older browsers: read it the long way.
  return new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(head);
  });
}

/** Whether the first bytes fit the file's kind, the way the upload service decides it. */
export function contentFits(fileName: string, head: Uint8Array) {
  const signature = SIGNATURES[extensionOf(fileName)];
  if (signature) {
    return head.length >= signature.length && signature.every((byte, index) => head[index] === byte);
  }
  return !head.includes(0);
}

/** The first reason the upload service would refuse this file, or null when it looks fine. */
export async function findProblem(file: File, limits?: UploadLimits): Promise<FileProblem | null> {
  if (file.size === 0) return "empty";
  if (limits && limits.maxFileSizeBytes > 0 && file.size > limits.maxFileSizeBytes) return "too-large";
  if (limits?.storageLeftBytes !== undefined && file.size > limits.storageLeftBytes) return "no-room";
  try {
    return contentFits(file.name, await readHead(file)) ? null : "wrong-content";
  } catch {
    // A file the browser cannot read is left to the upload service to judge.
    return null;
  }
}

function list(names: string[]) {
  const shown = names.slice(0, 3).join(", ");
  return names.length > 3 ? `${shown} and ${names.length - 3} more` : shown;
}

function files(count: number) {
  return count === 1 ? "1 file" : `${count} files`;
}

/** One sentence for each kind of problem, naming the files. */
export function describeProblems(problems: Map<FileProblem, string[]>, limits?: UploadLimits) {
  const sentences: string[] = [];
  const empty = problems.get("empty") ?? [];
  const large = problems.get("too-large") ?? [];
  const room = problems.get("no-room") ?? [];
  const wrong = problems.get("wrong-content") ?? [];
  if (empty.length) sentences.push(`Skipped ${files(empty.length)} with nothing in ${empty.length === 1 ? "it" : "them"}: ${list(empty)}.`);
  if (large.length && limits) {
    sentences.push(`Skipped ${files(large.length)} over the ${formatBytes(limits.maxFileSizeBytes)} limit: ${list(large)}.`);
  }
  if (room.length && limits?.storageLeftBytes !== undefined) {
    sentences.push(
      `Skipped ${files(room.length)} larger than the ${formatBytes(limits.storageLeftBytes)} of storage you have left: ${list(room)}.`
    );
  }
  if (wrong.length) {
    sentences.push(`Skipped ${files(wrong.length)} whose contents don't match ${wrong.length === 1 ? "its" : "their"} file type: ${list(wrong)}.`);
  }
  return sentences.join(" ");
}
