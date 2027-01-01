export type SearchMode = "GENERAL" | "ALL_DOCUMENTS" | "SPECIFIC" | "COLLECTION";

export type ProcessingStatus = "RECEIVED" | "READING" | "CLEANING" | "CHUNKING" | "STORING" | "READY" | "FAILED" | "PROCESSING" | "INDEXED";

export interface SearchScope {
  mode: SearchMode;
  documentIds: string[];
  collectionId: string;
}

export interface ChatRequestPayload extends SearchScope {
  question: string;
  conversationId?: string;
  /** Answer afresh even if the same question was answered a moment ago. */
  fresh?: boolean;
}

export interface BackendQueryRequest {
  question: string;
  mode?: SearchMode;
  topK?: number;
  documentIds?: string[];
  includeSources?: boolean;
  conversationId?: string;
  fresh?: boolean;
  /** The collection the documents came from, so a saved chat reopens on it. */
  collectionId?: string;
}

export interface SourceChunk {
  documentId: string;
  chunkId: string;
  chunkOrder: number;
  content: string;
  score: number;
  metadata?: Record<string, unknown>;
}

/** A chunk as the processing service lists it. */
export interface ChunkRecord {
  id: string;
  documentId: string;
  chunkOrder: number;
  content: string;
  pageNumber?: number | null;
}

export type GroundingLevel = "STRONG" | "PARTIAL" | "WEAK" | "NOT_FOUND" | "NOT_CHECKED";

/** How well the documents back an answer. */
export interface Grounding {
  /** 0 to 100; missing when the answer could not be checked. */
  score?: number;
  level: GroundingLevel;
  supportedSentences: number;
  checkedSentences: number;
  /** Up to three sentences the documents do not back. */
  unsupported?: string[];
}

export interface QueryStreamEvent {
  type: "token" | "sources" | "done" | string;
  content?: string | null;
  sources?: SourceChunk[] | null;
  conversationId?: string;
  messageId?: string;
  /** Set when the answer is a saved one given again for a repeat question: when it was first given. */
  savedAt?: string;
  /** On the done event of an answer from the documents, how well they back it. */
  grounding?: Grounding;
}

export type FeedbackRating = "UP" | "DOWN";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  isStreaming?: boolean;
  sources?: SourceChunk[];
  error?: string;
  /** True once the server has saved the message, so it can be rated. */
  saved?: boolean;
  feedback?: FeedbackRating;
  /** When the answer was first given, for an answer given again for a repeat question. */
  savedAt?: string;
  /** How well the documents back the answer. */
  grounding?: Grounding;
}

export interface ConversationSummary {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

/** A saved chat that matches a search, with the matching part of its newest matching message. */
export interface ConversationSearchHit {
  id: string;
  title: string;
  updatedAt: string;
  snippet: string | null;
  role: "user" | "assistant" | null;
}

export interface ChatSession extends ConversationSummary {
  messages: ChatMessage[];
  /** Where the chat last looked for its answers; missing for chats saved before this was kept. */
  scope?: SearchScope;
}

export interface Page<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  last: boolean;
}

export interface DocumentRecord {
  id: string;
  fileId?: string;
  fileName: string;
  title?: string;
  uploadDate: string;
  processingStatus: ProcessingStatus | string;
  size?: number;
  contentType?: string;
  checksum?: string;
  s3Bucket?: string;
  s3Key?: string;
  language?: string;
  chunkCount?: number;
  failureReason?: string;
  /** How far processing has got, from 0 to 100, while live progress is on. */
  progress?: number;
  versionNumber?: number;
}

export interface CollectionRecord {
  id: string;
  name: string;
  description?: string;
  documentIds: string[];
  createdAt: string;
  updatedAt?: string;
  /** True when a teammate shared this collection with you: you can search it but not change it. */
  readOnly?: boolean;
  ownerEmail?: string;
  /** Who you shared your collection with. Empty for a collection shared with you. */
  sharedWith?: string[];
}

export interface FileMetadataResponse {
  fileId: string;
  fileName: string;
  bookId: string;
  title: string;
  s3Key: string;
  checksum?: string;
  contentType: string;
  size: number;
  status: string;
  strategy: "BACKEND" | "DIRECT_S3" | "MULTIPART" | string;
  uploadedBy: string;
  idempotencyKey: string;
  createdAt: string;
  updatedAt: string;
}

export interface InitiateUploadResponse {
  fileId: string;
  bookId: string;
  title: string;
  s3Key: string;
  checksum?: string;
  status: string;
  strategy: "BACKEND" | "DIRECT_S3" | "MULTIPART" | string;
  uploadUrl?: string;
  uploadId?: string;
  partUploadUrls?: Array<{ partNumber: number; uploadUrl: string }>;
}

export interface DocumentResponse {
  id: string;
  fileName: string;
  contentType: string;
  source: string;
  sourceBucket?: string;
  sourceKey?: string;
  checksum: string;
  processingStatus: string;
  language?: string;
  pageCount?: number;
  chunkCount?: number;
  failureReason?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  version: number;
  ownerId?: string;
  /** 1 for a first upload, then 2, 3 and so on for each new version. */
  versionNumber?: number;
}

/** One version of a document, as the version history lists it. */
export interface DocumentVersion {
  id: string;
  versionNumber: number;
  fileName: string;
  processingStatus: string;
  /** Whether answers come from this version now. */
  current: boolean;
  pageCount?: number;
  sizeBytes?: number;
  createdAt: string;
  supersededAt?: string;
}

export interface DocumentStatusResponse {
  documentId: string;
  status: string;
  failureReason?: string;
  updatedAt: string;
}
