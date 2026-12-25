import { Fragment, type ReactNode } from "react";
import { stripTrailingTimestampLine } from "../domain/diaryText";
import { splitSearchKeywords } from "./text";

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function highlightText(text: string, query: string): ReactNode {
  const keywords = splitSearchKeywords(query);
  if (keywords.length === 0 || !text) {
    return text;
  }
  const regex = new RegExp(`(${keywords.map(escapeRegExp).join("|")})`, "gi");
  const parts = text.split(regex);
  if (parts.length === 1) {
    return text;
  }
  return parts.map((part, index) => {
    const matched = keywords.some(
      (kw) => kw.toLocaleLowerCase() === part.toLocaleLowerCase(),
    );
    return matched ? (
      <mark key={index} className="search-highlight">
        {part}
      </mark>
    ) : (
      <Fragment key={index}>{part}</Fragment>
    );
  });
}

function renderInline(text: string, query: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const tokenPattern =
    /(`[^`]+`|\*\*[^*]+\*\*|~~[^~]+~~|\*[^*\n]+\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyCounter = 0;

  while ((match = tokenPattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(
        <Fragment key={keyCounter++}>
          {highlightText(text.slice(lastIndex, match.index), query)}
        </Fragment>,
      );
    }

    const token = match[0];
    if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code key={keyCounter++}>
          {highlightText(token.slice(1, -1), query)}
        </code>,
      );
    } else if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong key={keyCounter++}>
          {highlightText(token.slice(2, -2), query)}
        </strong>,
      );
    } else if (token.startsWith("~~") && token.endsWith("~~")) {
      nodes.push(
        <del key={keyCounter++}>
          {highlightText(token.slice(2, -2), query)}
        </del>,
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      nodes.push(
        <em key={keyCounter++}>
          {highlightText(token.slice(1, -1), query)}
        </em>,
      );
    } else if (match[2] && match[3]) {
      nodes.push(
        <a
          key={keyCounter++}
          href={match[3]}
          target="_blank"
          rel="noopener noreferrer"
        >
          {highlightText(match[2], query)}
        </a>,
      );
    } else {
      nodes.push(
        <Fragment key={keyCounter++}>{highlightText(token, query)}</Fragment>,
      );
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(
      <Fragment key={keyCounter++}>
        {highlightText(text.slice(lastIndex), query)}
      </Fragment>,
    );
  }

  return nodes;
}

interface MarkdownViewProps {
  content: string;
  highlightQuery?: string;
}

export function MarkdownView({
  content,
  highlightQuery = "",
}: MarkdownViewProps) {
  const { bodyWithoutTimestamp, timestampLine } =
    stripTrailingTimestampLine(content);

  if (!bodyWithoutTimestamp && !timestampLine) {
    return <p className="md-empty">这篇日记还没有正文内容。双击此处即可开始书写。</p>;
  }

  const lines = bodyWithoutTimestamp.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let index = 0;
  let blockKey = 0;

  while (index < lines.length) {
    const line = lines[index];
    const trimmed = line.trim();

    if (!trimmed) {
      index += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith("```")) {
      const codeLines: string[] = [];
      index += 1;
      while (index < lines.length && !lines[index].trim().startsWith("```")) {
        codeLines.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) {
        index += 1;
      }
      blocks.push(
        <pre key={blockKey++} className="md-code-block">
          <code>{highlightText(codeLines.join("\n"), highlightQuery)}</code>
        </pre>,
      );
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(<hr key={blockKey++} className="md-hr" />);
      index += 1;
      continue;
    }

    // Headings
    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      const children = renderInline(text, highlightQuery);
      if (level === 1) {
        blocks.push(<h1 key={blockKey++}>{children}</h1>);
      } else if (level === 2) {
        blocks.push(<h2 key={blockKey++}>{children}</h2>);
      } else if (level === 3) {
        blocks.push(<h3 key={blockKey++}>{children}</h3>);
      } else {
        blocks.push(<h4 key={blockKey++}>{children}</h4>);
      }
      index += 1;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (index < lines.length && lines[index].trim().startsWith(">")) {
        quoteLines.push(lines[index].trim().replace(/^>\s?/, ""));
        index += 1;
      }
      blocks.push(
        <blockquote key={blockKey++} className="md-blockquote">
          {quoteLines.map((qLine, qIdx) => (
            <p key={qIdx}>{renderInline(qLine, highlightQuery)}</p>
          ))}
        </blockquote>,
      );
      continue;
    }

    // Unordered list / task list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: Array<{ checked: boolean | null; text: string }> = [];
      while (index < lines.length && /^[-*+]\s+/.test(lines[index].trim())) {
        const raw = lines[index].trim().replace(/^[-*+]\s+/, "");
        const taskMatch = raw.match(/^\[([ xX])\]\s+(.*)$/);
        if (taskMatch) {
          items.push({
            checked: taskMatch[1].toLowerCase() === "x",
            text: taskMatch[2],
          });
        } else {
          items.push({ checked: null, text: raw });
        }
        index += 1;
      }
      blocks.push(
        <ul key={blockKey++} className="md-list">
          {items.map((item, itemIdx) => (
            <li
              key={itemIdx}
              className={item.checked !== null ? "md-task-item" : undefined}
            >
              {item.checked !== null && (
                <input
                  type="checkbox"
                  checked={item.checked}
                  readOnly
                  tabIndex={-1}
                  aria-label={item.checked ? "已完成" : "未完成"}
                />
              )}
              <span>{renderInline(item.text, highlightQuery)}</span>
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (index < lines.length && /^\d+\.\s+/.test(lines[index].trim())) {
        items.push(lines[index].trim().replace(/^\d+\.\s+/, ""));
        index += 1;
      }
      blocks.push(
        <ol key={blockKey++} className="md-list md-list--ordered">
          {items.map((item, itemIdx) => (
            <li key={itemIdx}>{renderInline(item, highlightQuery)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    // Paragraph (preserve soft single line breaks naturally for diary prose)
    const paraLines: string[] = [];
    while (
      index < lines.length &&
      lines[index].trim() !== "" &&
      !lines[index].trim().startsWith("```") &&
      !lines[index].trim().startsWith(">") &&
      !/^(#{1,4})\s+/.test(lines[index]) &&
      !/^[-*+]\s+/.test(lines[index].trim()) &&
      !/^\d+\.\s+/.test(lines[index].trim()) &&
      !/^(-{3,}|\*{3,}|_{3,})$/.test(lines[index].trim())
    ) {
      paraLines.push(lines[index]);
      index += 1;
    }
    blocks.push(
      <p key={blockKey++} className="md-paragraph">
        {paraLines.map((pLine, pIdx) => (
          <Fragment key={pIdx}>
            {pIdx > 0 && <br />}
            {renderInline(pLine, highlightQuery)}
          </Fragment>
        ))}
      </p>,
    );
  }

  return (
    <div className="md-body">
      {blocks}
      {timestampLine && (
        <div className="md-timestamp-footer">
          <span>{highlightText(timestampLine, highlightQuery)}</span>
        </div>
      )}
    </div>
  );
}
