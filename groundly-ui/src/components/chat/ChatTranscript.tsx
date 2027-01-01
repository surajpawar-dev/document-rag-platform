import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { citationPlace, citationsOf, excerpt, exportableMessages, formatWhen, type ExportedChat } from "../../lib/chatExport";
import { groundingLine } from "../../lib/grounding";

// Print styles for the PDF. Kept here rather than in the app's stylesheet, since the print frame
// does not load it.
const PRINT_STYLES = `
  @page { margin: 18mm 16mm; }
  body { font: 11pt/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #111; margin: 0; }
  h1 { font-size: 18pt; margin: 0 0 4pt; }
  .exported { color: #555; font-size: 9pt; margin: 0 0 14pt; }
  .message { border-top: 1px solid #ddd; padding: 10pt 0; break-inside: avoid-page; }
  .who { font-weight: 600; font-size: 10pt; margin-bottom: 4pt; }
  .who span { font-weight: 400; color: #666; }
  .user .body { background: #f4f4f5; border-radius: 6pt; padding: 6pt 9pt; }
  .body p { margin: 0 0 6pt; }
  .body pre { white-space: pre-wrap; background: #f4f4f5; padding: 6pt; border-radius: 4pt; font-size: 9pt; }
  .body table { border-collapse: collapse; }
  .body th, .body td { border: 1px solid #ccc; padding: 3pt 6pt; }
  .error { color: #b42318; font-style: italic; }
  .grounding { color: #555; font-size: 12px; font-style: italic; }
  .sources { margin-top: 6pt; font-size: 9pt; }
  .sources h2 { font-size: 9pt; text-transform: uppercase; letter-spacing: 0.04em; color: #555; margin: 0 0 3pt; }
  .sources ol { margin: 0; padding-left: 16pt; }
  .sources li { margin-bottom: 4pt; }
  .sources blockquote { margin: 2pt 0 0; padding-left: 8pt; border-left: 2px solid #ccc; color: #444; }
`;

/** The whole chat as a page for printing, with its own styles. */
export function ChatTranscript({ title, messages, exportedAt }: ExportedChat) {
  const kept = exportableMessages(messages);
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <title>{title}</title>
        <style>{PRINT_STYLES}</style>
      </head>
      <body>
        <h1>{title}</h1>
        <p className="exported">
          Exported {formatWhen(exportedAt)} · {kept.length} messages
        </p>
        {kept.map((message) => {
          const citations = citationsOf(message);
          return (
            <section className={`message ${message.role}`} key={message.id}>
              <div className="who">
                {message.role === "user" ? "You" : "Assistant"} <span>{formatWhen(message.createdAt)}</span>
              </div>
              {message.error && !message.content.trim() ? (
                <p className="error">{message.error}</p>
              ) : (
                <div className="body">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.content}</ReactMarkdown>
                </div>
              )}
              {message.role === "assistant" && groundingLine(message.grounding) ? <p className="grounding">{groundingLine(message.grounding)}</p> : null}
              {citations.length ? (
                <div className="sources">
                  <h2>Sources</h2>
                  <ol>
                    {citations.map((citation) => (
                      <li key={citation.number} value={citation.number}>
                        {citationPlace(citation)} ({Math.round(citation.bestScore * 100)}% match
                        {citation.passages.length > 1 ? `, ${citation.passages.length} passages` : ""})
                        <blockquote>{excerpt(citation.passages[0].content)}</blockquote>
                      </li>
                    ))}
                  </ol>
                </div>
              ) : null}
            </section>
          );
        })}
      </body>
    </html>
  );
}
