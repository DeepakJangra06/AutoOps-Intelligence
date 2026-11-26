import { Fragment, useState } from "react";
import { Check, Copy } from "lucide-react";

interface CodeBlockProps {
  language: string;
  code: string;
}

function CodeBlock({ language, code }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable in non-HTTPS contexts
    }
  }

  return (
    <div className="my-3 overflow-hidden rounded-lg border border-line bg-slate-950 text-slate-100">
      <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/90 px-3 py-1.5 text-xs">
        <span className="font-mono text-slate-300">{language || "code"}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-slate-300 transition hover:bg-slate-800 hover:text-white"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-3 text-xs leading-relaxed">
        <code className="font-mono">{code}</code>
      </pre>
    </div>
  );
}

function renderInline(text: string): React.ReactNode[] {
  // Split on inline code (`...`) and bold (**...**) safely without dangerouslySetInnerHTML
  const tokens = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith("`") && token.endsWith("`") && token.length >= 2) {
      return (
        <code
          key={idx}
          className="rounded bg-surface-overlay px-1.5 py-0.5 font-mono text-[0.85em] text-brand"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    if (token.startsWith("**") && token.endsWith("**") && token.length >= 4) {
      return (
        <strong key={idx} className="font-semibold text-ink">
          {token.slice(2, -2)}
        </strong>
      );
    }
    return <Fragment key={idx}>{token}</Fragment>;
  });
}

function renderTextSegment(segment: string, baseKey: string) {
  const lines = segment.split("\n");
  const blocks: React.ReactNode[] = [];
  let listItems: { ordered: boolean; text: string }[] = [];

  const flushList = (keySuffix: string) => {
    if (listItems.length === 0) return;
    const isOrdered = listItems[0].ordered;
    const Tag = isOrdered ? "ol" : "ul";
    blocks.push(
      <Tag
        key={`${baseKey}-list-${keySuffix}`}
        className={`my-2 space-y-1 pl-5 text-sm leading-relaxed ${
          isOrdered ? "list-decimal" : "list-disc"
        }`}
      >
        {listItems.map((item, i) => (
          <li key={i}>{renderInline(item.text)}</li>
        ))}
      </Tag>,
    );
    listItems = [];
  };

  lines.forEach((rawLine, index) => {
    const line = rawLine.trimEnd();
    const trimmed = line.trim();

    if (!trimmed) {
      flushList(String(index));
      return;
    }

    const ulMatch = trimmed.match(/^[-*]\s+(.+)$/);
    if (ulMatch) {
      if (listItems.length > 0 && listItems[0].ordered) flushList(`pre-${index}`);
      listItems.push({ ordered: false, text: ulMatch[1] });
      return;
    }

    const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      if (listItems.length > 0 && !listItems[0].ordered) flushList(`pre-${index}`);
      listItems.push({ ordered: true, text: olMatch[1] });
      return;
    }

    flushList(String(index));

    if (trimmed.startsWith("### ")) {
      blocks.push(
        <h4 key={`${baseKey}-h3-${index}`} className="mt-3 mb-1 font-display text-sm font-semibold text-ink">
          {renderInline(trimmed.slice(4))}
        </h4>,
      );
      return;
    }

    if (trimmed.startsWith("## ")) {
      blocks.push(
        <h3 key={`${baseKey}-h2-${index}`} className="mt-3 mb-1 font-display text-base font-semibold text-ink">
          {renderInline(trimmed.slice(3))}
        </h3>,
      );
      return;
    }

    if (trimmed.startsWith("# ")) {
      blocks.push(
        <h2 key={`${baseKey}-h1-${index}`} className="mt-3 mb-1 font-display text-lg font-semibold text-ink">
          {renderInline(trimmed.slice(2))}
        </h2>,
      );
      return;
    }

    if (trimmed.startsWith("> ")) {
      blocks.push(
        <blockquote
          key={`${baseKey}-q-${index}`}
          className="my-2 border-l-2 border-brand/60 pl-3 text-sm italic text-ink-muted"
        >
          {renderInline(trimmed.slice(2))}
        </blockquote>,
      );
      return;
    }

    blocks.push(
      <p key={`${baseKey}-p-${index}`} className="my-1.5 text-sm leading-relaxed">
        {renderInline(trimmed)}
      </p>,
    );
  });

  flushList("end");
  return blocks;
}

export function MarkdownRenderer({ content }: { content: string }) {
  const parts: Array<{ type: "text" | "code"; value: string; lang?: string }> = [];
  const fenceRegex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = fenceRegex.exec(content)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ type: "text", value: content.slice(lastIndex, match.index) });
    }
    parts.push({
      type: "code",
      lang: match[1] || "text",
      value: match[2].replace(/\n$/, ""),
    });
    lastIndex = fenceRegex.lastIndex;
  }

  if (lastIndex < content.length) {
    parts.push({ type: "text", value: content.slice(lastIndex) });
  }

  return (
    <div className="space-y-1 text-ink">
      {parts.map((part, idx) =>
        part.type === "code" ? (
          <CodeBlock key={idx} language={part.lang ?? "code"} code={part.value} />
        ) : (
          <Fragment key={idx}>{renderTextSegment(part.value, String(idx))}</Fragment>
        ),
      )}
    </div>
  );
}
