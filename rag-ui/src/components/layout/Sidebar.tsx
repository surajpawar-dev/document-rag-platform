import { Database, FileText, LogOut, MessageSquarePlus, MessagesSquare, Settings, Sparkles } from "lucide-react";
import { NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import { useServerList } from "../../lib/changes";
import { listCollections } from "../../lib/collectionsApi";
import { listConversations } from "../../lib/conversationsApi";
import { listDocuments } from "../../lib/documentsApi";

export function Sidebar() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const sessions = useServerList("conversations", listConversations).items.slice(0, 8);
  const documents = useServerList("documents", listDocuments).items.slice(0, 5);
  const collections = useServerList("collections", listCollections).items.slice(0, 5);

  return (
    <aside className="sidebar glass-panel">
      <div className="brand">
        <div className="brand-mark">
          <Sparkles size={20} />
        </div>
        <div>
          <strong>RAG Assistant</strong>
          <span>Enterprise Knowledge AI</span>
        </div>
      </div>

      <button type="button" className="primary-action" onClick={() => navigate("/chat")}>
        <MessageSquarePlus size={18} />
        New Chat
      </button>

      <nav className="nav-list">
        <NavLink to="/chat">
          <MessagesSquare size={18} aria-hidden="true" />
          <span className="nav-label">Chat</span>
        </NavLink>
        <NavLink to="/documents">
          <FileText size={18} aria-hidden="true" />
          <span className="nav-label">Documents</span>
        </NavLink>
        <NavLink to="/collections">
          <Database size={18} aria-hidden="true" />
          <span className="nav-label">Collections</span>
        </NavLink>
        <NavLink to="/settings">
          <Settings size={18} aria-hidden="true" />
          <span className="nav-label">Settings</span>
        </NavLink>
      </nav>

      <div className="sidebar-section">
        <span className="section-label">Chat history</span>
        {sessions.length ? (
          sessions.map((session) => (
            <NavLink className="sidebar-row" to={`/chat?session=${session.id}`} key={session.id}>
              {session.title}
            </NavLink>
          ))
        ) : (
          <p className="muted">No chats yet</p>
        )}
      </div>

      <div className="sidebar-section">
        <span className="section-label">Collections</span>
        {collections.length ? collections.map((collection) => <span className="sidebar-row" key={collection.id}>{collection.name}</span>) : <p className="muted">Create folders for focused search</p>}
      </div>

      <div className="sidebar-section sidebar-documents">
        <span className="section-label">Documents</span>
        {documents.length ? documents.map((document) => <span className="sidebar-row" key={document.id}>{document.title || document.fileName}</span>) : <p className="muted">Upload PDFs to start</p>}
      </div>

      {user && (
        <div className="sidebar-user">
          <div>
            <strong>{user.displayName || user.email}</strong>
            {user.displayName && <span>{user.email}</span>}
          </div>
          <button
            type="button"
            title="Sign out"
            aria-label="Sign out"
            onClick={async () => {
              await logout();
              navigate("/login", { replace: true });
            }}
          >
            <LogOut size={16} />
          </button>
        </div>
      )}
    </aside>
  );
}
