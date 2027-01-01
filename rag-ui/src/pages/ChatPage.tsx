import { FileDown, Printer, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ChatComposer } from "../components/chat/ChatComposer";
import { ChatMessage } from "../components/chat/ChatMessage";
import { FollowUpSuggestions } from "../components/chat/FollowUpSuggestions";
import { ScopeSelector } from "../components/chat/ScopeSelector";
import { WelcomeScreen } from "../components/chat/WelcomeScreen";
import { IconButton } from "../components/ui/IconButton";
import { PageHeader } from "../components/ui/PageHeader";
import { notifyChanged, useServerList } from "../lib/changes";
import { chatToMarkdown, downloadText, exportableMessages, exportFileName, printHtml } from "../lib/chatExport";
import { listCollections } from "../lib/collectionsApi";
import { clearRating, createConversation, deleteConversation, getConversation, rateAnswer } from "../lib/conversationsApi";
import { listDocuments } from "../lib/documentsApi";
import { createId } from "../lib/http";
import { streamQuery } from "../lib/queryApi";
import type { ChatMessage as ChatMessageType, FeedbackRating, SearchScope } from "../lib/types";

export function ChatPage() {
  const [params, setParams] = useSearchParams();
  const sessionId = params.get("session");
  const [messages, setMessages] = useState<ChatMessageType[]>([]);
  const [title, setTitle] = useState("");
  const [loadError, setLoadError] = useState("");
  const [scope, setScope] = useState<SearchScope>({ mode: "GENERAL", documentIds: [], collectionId: "" });
  const [isStreaming, setIsStreaming] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const startedHere = useRef<string | null>(null);
  const threadRef = useRef<HTMLElement | null>(null);
  const followLatest = useRef(true);
  const documents = useServerList("documents", listDocuments).items;
  const collections = useServerList("collections", listCollections).items;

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
      })
      .catch((error: unknown) => {
        if (active) setLoadError(error instanceof Error ? error.message : "Could not open this chat.");
      });
    return () => {
      active = false;
    };
  }, [sessionId]);

  // Keeps the newest message in view while an answer streams in, unless the reader has scrolled
  // up to read something earlier.
  useEffect(() => {
    const thread = threadRef.current;
    if (!thread) return;
    const onScroll = () => {
      followLatest.current = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 80;
    };
    thread.addEventListener("scroll", onScroll, { passive: true });
    return () => thread.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const thread = threadRef.current;
    if (thread && followLatest.current) thread.scrollTop = thread.scrollHeight;
  }, [messages]);

  const validateScope = () => {
    if (scope.mode === "SPECIFIC" && !scope.documentIds.length) return "Select at least one document before asking.";
    if (scope.mode === "COLLECTION" && !scope.collectionId) return "Select a collection before asking.";
    return "";
  };

  const updateAnswer = (answerId: string, change: (message: ChatMessageType) => ChatMessageType) => {
    setMessages((current) => current.map((message) => (message.id === answerId ? change(message) : message)));
  };

  const rate = (messageId: string) => async (rating: FeedbackRating | null, comment?: string) => {
    if (!sessionId) return;
    if (rating) await rateAnswer(sessionId, messageId, rating, comment);
    else await clearRating(sessionId, messageId);
    updateAnswer(messageId, (message) => ({ ...message, feedback: rating ?? undefined }));
  };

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
          if (event.type === "token") updateAnswer(answerId, (message) => ({ ...message, content: message.content + (event.content ?? "") }));
          if (event.type === "sources") updateAnswer(answerId, (message) => ({ ...message, sources: event.sources ?? [] }));
          if (event.type === "done") updateAnswer(answerId, (message) => ({ ...message, id: event.messageId ?? message.id, saved: Boolean(event.messageId), savedAt: event.savedAt, isStreaming: false }));
        },
        abortController.signal
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "The answer could not be loaded.";
      updateAnswer(answerId, (item) => ({ ...item, isStreaming: false, error: message }));
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
      notifyChanged("conversations");
    }
  };

  const askAgain = (answerId: string) => {
    const index = messages.findIndex((message) => message.id === answerId);
    const question = messages.slice(0, index).reverse().find((message) => message.role === "user");
    if (question) void sendQuestion(question.content, true);
  };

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

  return (
    <div className="chat-page">
      <PageHeader
        title="Chat"
        description="Grounded answers with streaming responses and source citations."
        actions={
          sessionId ? (
            <div className="icon-actions">
              <IconButton label="Download as Markdown" disabled={!canExport} onClick={downloadMarkdown}>
                <FileDown size={16} />
              </IconButton>
              <IconButton label="Save as PDF" disabled={!canExport} onClick={() => void saveAsPdf()}>
                <Printer size={16} />
              </IconButton>
              <IconButton label="Delete chat" onClick={() => void removeChat()}>
                <Trash2 size={16} />
              </IconButton>
            </div>
          ) : null
        }
      />
      {loadError ? <div className="error-box">{loadError}</div> : null}
      <ScopeSelector scope={scope} documents={documents} collections={collections} onChange={setScope} />

      <section className="chat-thread" ref={threadRef} aria-live="polite" aria-busy={isStreaming}>
        {messages.length ? messages.map((message) => (
            <ChatMessage key={message.id} message={message} onRate={sessionId && message.saved ? rate(message.id) : undefined}
              onAskAgain={message.savedAt && !isStreaming ? () => askAgain(message.id) : undefined}
            />
          )) : <WelcomeScreen onPrompt={sendQuestion} />}
      </section>

      {messages.some((message) => message.role === "assistant" && message.content && !message.isStreaming) ? <FollowUpSuggestions onSelect={sendQuestion} /> : null}
      <ChatComposer isStreaming={isStreaming} onSubmit={sendQuestion} onStop={stopStreaming} />
    </div>
  );
}
