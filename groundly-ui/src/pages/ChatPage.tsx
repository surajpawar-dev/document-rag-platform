import { ArrowDown, FileDown, Printer, Share2, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { ChatComposer, type ChatComposerHandle } from "../components/chat/ChatComposer";
import { ChatMessage } from "../components/chat/ChatMessage";
import { FollowUpSuggestions } from "../components/chat/FollowUpSuggestions";
import { ScopeSelector } from "../components/chat/ScopeSelector";
import { ShareChatDialog } from "../components/chat/ShareChatDialog";
import { PromptSuggestions, WelcomeHeading } from "../components/chat/WelcomeScreen";
import { IconButton } from "../components/ui/IconButton";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import { notifyChanged, useServerList } from "../lib/changes";
import { chatToMarkdown, downloadText, exportableMessages, exportFileName, printHtml } from "../lib/chatExport";
import { listCollections } from "../lib/collectionsApi";
import { clearRating, createConversation, deleteConversation, getConversation, rateAnswer } from "../lib/conversationsApi";
import { listDocuments } from "../lib/documentsApi";
import { createId } from "../lib/http";
import { streamQuery } from "../lib/queryApi";
import type { ChatMessage as ChatMessageType, FeedbackRating, SearchScope } from "../lib/types";
import { watchQuestion } from "../lib/watchesApi";
import { GENERAL_SCOPE, restoreScope } from "../lib/scope";

export function ChatPage() {
  const [params, setParams] = useSearchParams();
  const sessionId = params.get("session");
  const [messages, setMessages] = useState<ChatMessageType[]>([]);
  const [title, setTitle] = useState("");
  const [loadError, setLoadError] = useState("");
  const [scope, setScope] = useState<SearchScope>(GENERAL_SCOPE);
  const [savedScope, setSavedScope] = useState<SearchScope | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const startedHere = useRef<string | null>(null);
  const threadRef = useRef<HTMLElement | null>(null);
  const composerRef = useRef<ChatComposerHandle>(null);
  const followLatest = useRef(true);
  const [awayFromLatest, setAwayFromLatest] = useState(false);
  const [sharing, setSharing] = useState(false);
  const { user } = useAuth();
  const { items: documents, loaded: documentsLoaded } = useServerList("documents", listDocuments);
  const { items: collections, loaded: collectionsLoaded } = useServerList("collections", listCollections);

  useEffect(() => {
    if (!sessionId) {
      setMessages([]);
      setTitle("");
      setLoadError("");
      return;
    }
    if (startedHere.current === sessionId) return;
    let active = true;
    getConversation(sessionId)
      .then((session) => {
        if (!active) return;
        setMessages(session.messages);
        setTitle(session.title);
        setLoadError("");
        setSavedScope(session.scope ?? null);
      })
      .catch((error: unknown) => {
        if (active) setLoadError(error instanceof Error ? error.message : "Could not open this chat.");
      });
    return () => {
      active = false;
    };
  }, [sessionId]);

  // A reopened chat asks the same place it last asked, once the documents and collections are
  // known, so a collection or document deleted since is not picked.
  useEffect(() => {
    if (!savedScope || !documentsLoaded || !collectionsLoaded) return;
    setScope(restoreScope(savedScope, documents, collections));
    setSavedScope(null);
  }, [savedScope, documentsLoaded, collectionsLoaded, documents, collections]);

  const hasMessages = messages.length > 0;
  useDocumentTitle(title.trim() || (hasMessages ? "Chat" : "New chat"));

  // Keeps the newest message in view while an answer streams in, unless the reader has scrolled
  // up to read something earlier; then a button offers the way back down.
  useEffect(() => {
    const thread = threadRef.current;
    if (!thread) return;
    const onScroll = () => {
      const near = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 80;
      followLatest.current = near;
      setAwayFromLatest(!near);
    };
    thread.addEventListener("scroll", onScroll, { passive: true });
    return () => thread.removeEventListener("scroll", onScroll);
  }, [hasMessages]);

  useEffect(() => {
    const thread = threadRef.current;
    if (thread && followLatest.current) thread.scrollTop = thread.scrollHeight;
  }, [messages]);

  // Code colouring, sources and suggestions can change the height after the text arrives,
  // so the thread also stays pinned to the bottom when its size changes.
  useEffect(() => {
    const thread = threadRef.current;
    if (!thread || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (followLatest.current) thread.scrollTop = thread.scrollHeight;
    });
    observer.observe(thread);
    if (thread.firstElementChild) observer.observe(thread.firstElementChild);
    return () => observer.disconnect();
  }, [hasMessages]);

  // A new chat starts with the cursor in the question box.
  useEffect(() => {
    if (!sessionId) composerRef.current?.focus();
  }, [sessionId]);

  const scrollToLatest = useCallback(() => {
    const thread = threadRef.current;
    if (!thread) return;
    followLatest.current = true;
    thread.scrollTo({ top: thread.scrollHeight, behavior: "smooth" });
  }, []);

  const validateScope = () => {
    if (scope.mode === "SPECIFIC" && !scope.documentIds.length) return "Select at least one document before asking.";
    if (scope.mode === "COLLECTION" && !scope.collectionId) return "Select a collection before asking.";
    return "";
  };

  const updateAnswer = (answerId: string, change: (message: ChatMessageType) => ChatMessageType) => {
    setMessages((current) => current.map((message) => (message.id === answerId ? change(message) : message)));
  };

  const rate = useCallback(
    async (messageId: string, rating: FeedbackRating | null, comment?: string) => {
      if (!sessionId) return;
      if (rating) await rateAnswer(sessionId, messageId, rating, comment);
      else await clearRating(sessionId, messageId);
      setMessages((current) => current.map((message) => (message.id === messageId ? { ...message, feedback: rating ?? undefined } : message)));
    },
    [sessionId]
  );

  const ensureConversation = async () => {
    if (sessionId) return sessionId;
    const created = await createConversation();
    startedHere.current = created.id;
    setParams({ session: created.id }, { replace: true });
    return created.id;
  };

  const sendQuestion = async (question: string, fresh = false) => {
    const now = new Date().toISOString();
    const validation = validateScope();
    if (validation) {
      setMessages((current) => [...current, { id: createId("msg"), role: "assistant", content: "", createdAt: now, error: validation }]);
      return;
    }

    const answerId = createId("msg");
    followLatest.current = true;
    setMessages((current) => [
      ...current,
      { id: createId("msg"), role: "user", content: question, createdAt: now },
      { id: answerId, role: "assistant", content: "", createdAt: now, isStreaming: true, sources: [] }
    ]);
    setIsStreaming(true);
    const abortController = new AbortController();
    abortRef.current = abortController;

    // Words can arrive faster than the screen redraws, so they are gathered and drawn once per frame.
    let pending = "";
    let frame = 0;
    const flushWords = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      if (!pending) return;
      const words = pending;
      pending = "";
      updateAnswer(answerId, (message) => ({ ...message, content: message.content + words }));
    };

    try {
      const conversationId = await ensureConversation();
      await streamQuery(
        {
          question,
          conversationId,
          mode: scope.mode,
          documentIds: scope.mode === "COLLECTION" ? collections.find((item) => item.id === scope.collectionId)?.documentIds ?? [] : scope.documentIds,
          collectionId: scope.collectionId,
          fresh
        },
        (event) => {
          if (event.type === "token") {
            pending += event.content ?? "";
            if (!frame) frame = requestAnimationFrame(flushWords);
            return;
          }
          flushWords();
          if (event.type === "sources") updateAnswer(answerId, (message) => ({ ...message, sources: event.sources ?? [] }));
          if (event.type === "done") updateAnswer(answerId, (message) => ({ ...message, id: event.messageId ?? message.id, saved: Boolean(event.messageId), savedAt: event.savedAt, grounding: event.grounding, isStreaming: false }));
        },
        abortController.signal
      );
      flushWords();
    } catch (error) {
      flushWords();
      const message = error instanceof Error ? error.message : "The answer could not be loaded.";
      updateAnswer(answerId, (item) => ({ ...item, isStreaming: false, error: message }));
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
      notifyChanged("conversations");
    }
  };

  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const sendRef = useRef(sendQuestion);
  sendRef.current = sendQuestion;
  const askAgain = useCallback((answerId: string) => {
    const current = messagesRef.current;
    const index = current.findIndex((message) => message.id === answerId);
    const question = current.slice(0, index).reverse().find((message) => message.role === "user");
    if (question) void sendRef.current(question.content, true);
  }, []);

  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const collectionsRef = useRef(collections);
  collectionsRef.current = collections;
  const watch = useCallback(async (answerId: string) => {
    const current = messagesRef.current;
    const index = current.findIndex((message) => message.id === answerId);
    const question = current.slice(0, index).reverse().find((message) => message.role === "user");
    if (!question) throw new Error("Could not find the question for this answer.");
    const { mode, documentIds, collectionId } = scopeRef.current;
    if (mode === "COLLECTION") {
      const ids = collectionsRef.current.find((item) => item.id === collectionId)?.documentIds ?? [];
      await watchQuestion(question.content, "SPECIFIC", ids);
    } else {
      await watchQuestion(question.content, mode, mode === "SPECIFIC" ? documentIds : []);
    }
  }, []);

  const stopStreaming = () => {
    abortRef.current?.abort();
    setIsStreaming(false);
  };

  const exportChat = () => {
    const firstQuestion = messages.find((message) => message.role === "user")?.content ?? "";
    return { title: title.trim() || firstQuestion.slice(0, 80) || "Chat", messages, exportedAt: new Date() };
  };

  const downloadMarkdown = () => {
    const chat = exportChat();
    downloadText(exportFileName(chat.title, chat.exportedAt, "md"), chatToMarkdown(chat), "text/markdown;charset=utf-8");
  };

  const saveAsPdf = async () => {
    try {
      // Loaded on first use, so the chat page does not carry the page renderer.
      const { chatToHtml } = await import("../lib/chatPrint");
      printHtml(chatToHtml(exportChat()));
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not prepare the PDF.");
    }
  };

  const canExport = !isStreaming && exportableMessages(messages).length > 0;

  const removeChat = async () => {
    if (!sessionId || !window.confirm("Delete this chat? Its messages cannot be brought back.")) return;
    try {
      await deleteConversation(sessionId);
      startedHere.current = null;
      setParams({}, { replace: true });
      notifyChanged("conversations");
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not delete this chat.");
    }
  };

  const firstName = user?.displayName?.trim().split(/\s+/)[0];
  const lastAnswer = [...messages].reverse().find((message) => message.role === "assistant");
  const showFollowUps = Boolean(lastAnswer?.content) && !lastAnswer?.isStreaming && !isStreaming;
  const composer = (
    <ChatComposer
      ref={composerRef}
      isStreaming={isStreaming}
      onSubmit={sendQuestion}
      onStop={stopStreaming}
      placeholder={scope.mode === "GENERAL" ? "Ask anything" : "Ask about your documents"}
      tools={<ScopeSelector scope={scope} documents={documents} collections={collections} onChange={setScope} />}
    />
  );

  return (
    <div className={`chat-page${hasMessages ? "" : " is-empty"}`}>
      <header className="chat-header">
        <h1 className="chat-title">{title.trim() || (hasMessages ? "Chat" : "New chat")}</h1>
        {sessionId ? (
          <div className="icon-actions">
            <button type="button" className="share-button" disabled={!canExport} onClick={() => setSharing(true)}>
              <Share2 size={15} aria-hidden="true" />
              <span>Share</span>
            </button>
            <IconButton label="Download as Markdown" disabled={!canExport} onClick={downloadMarkdown}>
              <FileDown size={17} />
            </IconButton>
            <IconButton label="Save as PDF" disabled={!canExport} onClick={() => void saveAsPdf()}>
              <Printer size={17} />
            </IconButton>
            <IconButton label="Delete chat" className="danger" onClick={() => void removeChat()}>
              <Trash2 size={17} />
            </IconButton>
          </div>
        ) : null}
      </header>
      {sharing && sessionId ? (
        <ShareChatDialog conversationId={sessionId} title={title.trim() || exportChat().title} onClose={() => setSharing(false)} />
      ) : null}

      {hasMessages ? (
        <>
          <section className="chat-thread" ref={threadRef} aria-live="polite" aria-busy={isStreaming}>
            <div className="chat-column">
              {loadError ? <div className="error-box">{loadError}</div> : null}
              {messages.map((message) => (
                <ChatMessage
                  key={message.id}
                  message={message}
                  onRate={sessionId && message.saved ? rate : undefined}
                  onAskAgain={message.savedAt && !isStreaming ? askAgain : undefined}
                  onWatch={message.role === "assistant" && !message.error && !message.isStreaming && (message.grounding || message.sources?.length) ? watch : undefined}
                />
              ))}
            </div>
          </section>
          <div className="chat-bottom">
            <div className="chat-column">
              {awayFromLatest ? (
                <button type="button" className="scroll-latest" aria-label="Go to the latest message" title="Go to the latest message" onClick={scrollToLatest}>
                  <ArrowDown size={16} aria-hidden="true" />
                </button>
              ) : null}
              {showFollowUps ? <FollowUpSuggestions onSelect={sendQuestion} /> : null}
              {composer}
              <p className="composer-hint">Answers can be wrong. Check the sources for anything important.</p>
            </div>
          </div>
        </>
      ) : (
        <div className="chat-empty">
          <div className="chat-column">
            {loadError ? <div className="error-box">{loadError}</div> : null}
            <WelcomeHeading name={firstName} />
            {composer}
            <PromptSuggestions onPrompt={sendQuestion} />
          </div>
        </div>
      )}
    </div>
  );
}
