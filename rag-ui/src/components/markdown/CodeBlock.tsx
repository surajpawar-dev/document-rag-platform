import { useEffect, useState } from "react";
import type { Highlighted } from "../../lib/highlight";
import { CopyButton } from "../ui/CopyButton";

/** Names people write after the fences, mapped to the names the highlighter knows. */
const aliases: Record<string, string> = {
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  ts: "typescript",
  tsx: "typescript",
  py: "python",
  sh: "bash",
  zsh: "bash",
  console: "shell",
  yml: "yaml",
  html: "xml",
  xhtml: "xml",
  svg: "xml",
  "c++": "cpp",
  cs: "csharp",
  kt: "kotlin",
  rb: "ruby",
  rs: "rust",
  md: "markdown",
  docker: "dockerfile",
  properties: "ini",
  toml: "ini",
  text: "plaintext",
  txt: "plaintext"
};

/** The labels shown above a block, where the plain name reads badly. */
const labels: Record<string, string> = {
  javascript: "JavaScript",
  typescript: "TypeScript",
  csharp: "C#",
  cpp: "C++",
  xml: "HTML",
  plaintext: "Text",
  bash: "Bash",
  shell: "Shell",
  sql: "SQL",
  json: "JSON",
  yaml: "YAML",
  css: "CSS",
  php: "PHP"
};

function labelOf(language?: string) {
  if (!language) return "Code";
  return labels[language] ?? language.charAt(0).toUpperCase() + language.slice(1);
}

interface CodeBlockProps {
  code: string;
  language?: string;
}

/** A fenced code block with its language, syntax colours and a copy button. */
export function CodeBlock({ code, language }: CodeBlockProps) {
  const wanted = language ? aliases[language.toLowerCase()] ?? language.toLowerCase() : undefined;
  const [highlighted, setHighlighted] = useState<Highlighted | null>(null);

  useEffect(() => {
    let current = true;
    // The highlighter is its own file, fetched the first time an answer has code in it.
    import("../../lib/highlight")
      .then(({ highlight }) => {
        if (current) setHighlighted(highlight(code, wanted));
      })
      .catch(() => {
        if (current) setHighlighted(null);
      });
    return () => {
      current = false;
    };
  }, [code, wanted]);

  const shown = highlighted?.language ?? wanted;
  return (
    <div className="code-block">
      <div className="code-header">
        <span className="code-language">{labelOf(shown)}</span>
        <CopyButton text={code} label="Copy code" showText className="code-copy" />
      </div>
      <pre>
        {highlighted ? (
          // The highlighter escapes the code before adding its marks, so this holds no raw HTML.
          <code className="hljs" dangerouslySetInnerHTML={{ __html: highlighted.html }} />
        ) : (
          <code className="hljs">{code}</code>
        )}
      </pre>
    </div>
  );
}
