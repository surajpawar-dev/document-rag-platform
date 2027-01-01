import { ArrowRight, Eye, Link2Off, Lock } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { CiteMark } from "../components/brand/CiteMark";
import { markSizeFor } from "../components/brand/brandSize";
import { Wordmark } from "../components/brand/Wordmark";
import { ChatMessage } from "../components/chat/ChatMessage";
import { PageLoading } from "../components/ui/PageLoading";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import { notifyChanged } from "../lib/changes";
import { ApiError } from "../lib/http";
import { continueSharedChat, openSharedChat, type SharedChat } from "../lib/sharesApi";
import type { ChatMessage as ChatMessageType } from "../lib/types";

/** Height of the name's capitals on a shared chat; the mark is sized to match. */
const BRAND_CAPS = 13;

type Problem = "missing" | "sign-in" | "other";

const CONTINUE_PARAM = "continue";

/** A chat someone shared by link: read-only, with a way to carry it on in your own chats. */
export function SharedChatPage() {
  const { token = "" } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { ready, settings, user } = useAuth();
  const [chat, setChat] = useState<SharedChat | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [continuing, setContinuing] = useState(false);
  const [continueError, setContinueError] = useState("");
  const autoContinued = useRef(false);
  const needsSignIn = settings.loginRequired && !user;
  const here = `/share/${token}`;

  useDocumentTitle(chat?.title ?? "Shared chat");

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    openSharedChat(token, controller.signal)
      .then((found) => {
        setChat(found);
        setProblem(null);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 404) setProblem("missing");
        else if (error instanceof ApiError && error.status === 401) setProblem("sign-in");
        else setProblem("other");
      });
    return () => controller.abort();
  }, [ready, token, user]);

  const messages = useMemo<ChatMessageType[]>(
    () =>
      (chat?.messages ?? []).map((message, index) => ({
        id: `shared-${index}`,
        role: message.role,
        content: message.content,
        createdAt: message.createdAt,
        sources: message.sources ?? [],
        grounding: message.grounding
      })),
    [chat]
  );

  const signIn = (andContinue: boolean) => navigate("/login", { state: { from: andContinue ? `${here}?${CONTINUE_PARAM}=1` : here } });

  const carryOn = async () => {
    if (needsSignIn) {
      signIn(true);
      return;
    }
    setContinuing(true);
    setContinueError("");
    try {
      const copy = await continueSharedChat(token);
      notifyChanged("conversations");
      navigate(`/chat?session=${copy.id}`, { replace: true });
    } catch (error) {
      setContinueError(error instanceof Error ? error.message : "The chat could not be copied.");
      setContinuing(false);
    }
  };

  // Back from signing in to continue: carry on straight away.
  useEffect(() => {
    if (!chat || needsSignIn || autoContinued.current || params.get(CONTINUE_PARAM) !== "1") return;
    autoContinued.current = true;
    void carryOn();
    // carryOn only changes with what this effect already watches.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chat, needsSignIn, params]);

  if (!ready) return <PageLoading />;

  const header = (
    <header className="shared-top">
      <Link to="/" className="shared-brand" aria-label="Groundly home">
        <CiteMark size={markSizeFor(BRAND_CAPS)} />
        <Wordmark capHeight={BRAND_CAPS} />
      </Link>
      {user ? (
        <Link to="/chat" className="secondary-button compact">
          Your chats
        </Link>
      ) : settings.loginRequired ? (
        <button type="button" className="secondary-button compact" onClick={() => signIn(false)}>
          Sign in
        </button>
      ) : null}
    </header>
  );

  if (problem) {
    const copy = {
      missing: { icon: Link2Off, title: "This link doesn't work anymore", text: "The chat was unshared or the link is wrong. Ask the person who sent it for a new one." },
      "sign-in": { icon: Lock, title: "Sign in to see this chat", text: "The person who shared it made it visible to signed-in people only." },
      other: { icon: Link2Off, title: "This chat could not be opened", text: "Something went wrong on our side. Try again in a moment." }
    }[problem];
    const Icon = copy.icon;
    return (
      <div className="shared-page">
        {header}
        <main className="shared-state">
          <span className="shared-state-icon">
            <Icon size={22} aria-hidden="true" />
          </span>
          <h1>{copy.title}</h1>
          <p>{copy.text}</p>
          {problem === "sign-in" ? (
            <button type="button" className="primary-action" onClick={() => signIn(false)}>
              Sign in
            </button>
          ) : null}
        </main>
      </div>
    );
  }

  if (!chat) return <PageLoading />;

  const sharedOn = new Date(chat.sharedAt).toLocaleDateString([], { dateStyle: "long" });
  return (
    <div className="shared-page">
      {header}
      <main className="shared-main">
        <div className="chat-column">
          <div className="shared-intro">
            <span className="shared-pill">
              <Eye size={13} aria-hidden="true" />
              Shared chat · read only
            </span>
            <h1 className="shared-title">{chat.title}</h1>
            <p className="shared-meta">
              Shared on {sharedOn} · {chat.messages.length} messages. Sources show only the quoted passages.
            </p>
          </div>
          {messages.map((message) => (
            <ChatMessage key={message.id} message={message} />
          ))}
        </div>
      </main>
      <div className="shared-bottom">
        <div className="chat-column shared-continue">
          <p>
            {needsSignIn ? "Sign in to ask your own follow-up questions." : "Copy this chat into your own chats to ask follow-up questions."}
          </p>
          <button type="button" className="primary-action" disabled={continuing} onClick={() => void carryOn()}>
            {continuing ? "Copying…" : "Continue this chat"}
            <ArrowRight size={15} aria-hidden="true" />
          </button>
          {continueError ? <p className="share-error">{continueError}</p> : null}
        </div>
      </div>
    </div>
  );
}
