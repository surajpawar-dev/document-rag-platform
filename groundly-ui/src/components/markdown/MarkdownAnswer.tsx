import type { Element, ElementContent } from "hast";
import { memo, useMemo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { splitBlocks } from "../../lib/markdownBlocks";
import { CodeBlock } from "./CodeBlock";

const PLUGINS = [remarkGfm];

/** The plain text inside a piece of the parsed answer. */
function textOf(nodes: ElementContent[]): string {
  return nodes.map((node) => (node.type === "text" ? node.value : node.type === "element" ? textOf(node.children) : "")).join("");
}

function languageOf(code: Element) {
  const classes: unknown = code.properties?.className;
  const names: string[] = Array.isArray(classes) ? classes.map(String) : typeof classes === "string" ? classes.split(" ") : [];
  return names.find((name) => name.startsWith("language-"))?.slice("language-".length);
}

interface MarkdownAnswerProps {
  content: string;
  /** Extra renderers, such as the one that turns citation links into buttons. */
  components?: Components;
  /** Shows a caret after the last word while the answer is still arriving. */
  streaming?: boolean;
}

/** An answer drawn by what it holds: headings, lists, tables, quotes, links and code. */
export function MarkdownAnswer({ content, components, streaming }: MarkdownAnswerProps) {
  const renderers = useMemo<Components>(
    () => ({
      // A fenced block arrives as pre > code; the whole block is drawn here and the inner code skipped.
      pre: ({ node }) => {
        const code = node?.children.find((child): child is Element => child.type === "element" && child.tagName === "code");
        if (!code) return null;
        return <CodeBlock code={textOf(code.children).replace(/\n$/, "")} language={languageOf(code)} />;
      },
      code: ({ children }) => <code className="inline-code">{children}</code>,
      table: ({ children }) => (
        <div className="table-scroll">
          <table>{children}</table>
        </div>
      ),
      a: ({ href, children }) => (
        <a href={href} target="_blank" rel="noreferrer noopener">
          {children}
        </a>
      ),
      ...components
    }),
    [components]
  );

  const blocks = useMemo(() => splitBlocks(content), [content]);

  return (
    <div className={`prose${streaming ? " is-streaming" : ""}`} dir="auto">
      {blocks.map((block, index) => (
        <MarkdownBlock key={index} source={block} renderers={renderers} />
      ))}
    </div>
  );
}

/** One finished block of the answer. It is parsed again only when its own text changes. */
const MarkdownBlock = memo(function MarkdownBlock({ source, renderers }: { source: string; renderers: Components }) {
  return (
    <ReactMarkdown remarkPlugins={PLUGINS} components={renderers}>
      {source}
    </ReactMarkdown>
  );
});
