import { Database, Eye, FileText, GitCompareArrows, LogOut, MessagesSquare, Moon, PanelLeftClose, Settings, ShieldCheck, SquarePen, Sun } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { CiteMark } from "../brand/CiteMark";
import { markSizeFor } from "../brand/brandSize";
import { Wordmark } from "../brand/Wordmark";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import { useTheme } from "../../hooks/useTheme";
import { useServerList } from "../../lib/changes";
import { groupChatsByDay } from "../../lib/chatGroups";
import { listConversations } from "../../lib/conversationsApi";
import { listWatches } from "../../lib/watchesApi";
import { IconButton } from "../ui/IconButton";
import { ChatSearchBox, ChatSearchResults } from "./ChatSearch";

/** Height of the name's capitals in the menu; the mark is sized to match. */
const BRAND_CAPS = 14;

/** How many recent chats the list shows. */
const RECENT_CHATS = 40;

const pages = [
  { to: "/check", label: "Check claims", icon: ShieldCheck },
  { to: "/conflicts", label: "Conflicts", icon: GitCompareArrows },
  { to: "/watched", label: "Watched", icon: Eye },
  { to: "/documents", label: "Documents", icon: FileText },
  { to: "/collections", label: "Collections", icon: Database },
  { to: "/settings", label: "Settings", icon: Settings }
];

function initialsOf(name: string) {
  const parts = name.replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean);
  return (parts.length > 1 ? parts[0][0] + parts[1][0] : (parts[0] ?? "?").slice(0, 2)).toUpperCase();
}

interface SidebarProps {
  /** Closes the menu on a phone, or folds it away on a wide screen. */
  onClose: () => void;
}

export function Sidebar({ onClose }: SidebarProps) {
  const navigate = useNavigate();
  const { search, pathname } = useLocation();
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const chats = useServerList("conversations", listConversations).items;
  const changedAnswers = useServerList("watches", listWatches).items.filter((watch) => watch.changed).length;
  const groups = useMemo(() => groupChatsByDay(chats.slice(0, RECENT_CHATS)), [chats]);
  const openChat = pathname === "/chat" ? new URLSearchParams(search).get("session") : null;
  const [words, setWords] = useState("");
  const searchBox = useRef<HTMLInputElement>(null);

  // Ctrl+K or Cmd+K jumps to the chat search from anywhere.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchBox.current?.focus();
        searchBox.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <aside className="sidebar" id="app-sidebar" aria-label="Main menu">
      <div className="sidebar-top">
        <Link to="/chat" className="brand" aria-label="Groundly, new chat">
          <span className="brand-mark" aria-hidden="true">
            <CiteMark size={markSizeFor(BRAND_CAPS)} />
          </span>
          <span className="brand-name">
            <Wordmark capHeight={BRAND_CAPS} />
          </span>
        </Link>
        <IconButton label="Close menu" className="sidebar-close" onClick={onClose}>
          <PanelLeftClose size={18} />
        </IconButton>
      </div>

      <nav className="nav-list" aria-label="Pages">
        <button type="button" className="nav-item new-chat" onClick={() => navigate("/chat")}>
          <SquarePen size={17} aria-hidden="true" />
          <span className="nav-label">New chat</span>
        </button>
        <NavLink to="/chat" end className={({ isActive }) => `nav-item${isActive && !openChat ? " active" : ""}`}>
          <MessagesSquare size={17} aria-hidden="true" />
          <span className="nav-label">Chat</span>
        </NavLink>
        {pages.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} className={({ isActive }) => `nav-item${isActive ? " active" : ""}`}>
            <Icon size={17} aria-hidden="true" />
            <span className="nav-label">{label}</span>
            {to === "/watched" && changedAnswers ? (
              <span className="nav-count" aria-label={`${changedAnswers} changed`}>
                {changedAnswers}
              </span>
            ) : null}
          </NavLink>
        ))}
      </nav>

      <ChatSearchBox ref={searchBox} words={words} onWordsChange={setWords} />

      <div className="sidebar-history" aria-label={words ? "Chat search results" : "Recent chats"}>
        {words ? (
          <ChatSearchResults words={words} openChat={openChat} />
        ) : groups.length ? (
          groups.map((group) => (
            <section className="history-group" key={group.label}>
              <h2 className="section-label">{group.label}</h2>
              {group.chats.map((chat) => (
                <Link
                  key={chat.id}
                  to={`/chat?session=${chat.id}`}
                  className={`history-row${openChat === chat.id ? " active" : ""}`}
                  aria-current={openChat === chat.id ? "page" : undefined}
                  title={chat.title}
                >
                  {chat.title || "Untitled chat"}
                </Link>
              ))}
            </section>
          ))
        ) : (
          <p className="history-empty">Your chats will show here.</p>
        )}
      </div>

      <div className="sidebar-footer">
        {user ? (
          <div className="sidebar-user">
            <span className="avatar" aria-hidden="true">
              {initialsOf(user.displayName || user.email)}
            </span>
            <span className="sidebar-user-text">
              <strong>{user.displayName || user.email}</strong>
              {user.displayName ? <span>{user.email}</span> : null}
            </span>
          </div>
        ) : (
          <span className="sidebar-user-text muted">Signed in on this device</span>
        )}
        <IconButton label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"} onClick={toggleTheme}>
          {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
        </IconButton>
        {user ? (
          <IconButton
            label="Sign out"
            onClick={async () => {
              await logout();
              navigate("/login", { replace: true });
            }}
          >
            <LogOut size={16} />
          </IconButton>
        ) : null}
      </div>
    </aside>
  );
}
