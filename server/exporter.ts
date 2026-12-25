import fs from "node:fs";
import path from "node:path";
import {
  countDiaryBodyCharacters,
  type AppSettings,
  type DiaryEntry,
} from "../src/domain/diary.js";
import { stripTrailingTimestampLine } from "../src/domain/diaryText.js";

const WEEKDAYS_ZH = [
  "星期日",
  "星期一",
  "星期二",
  "星期三",
  "星期四",
  "星期五",
  "星期六",
];

const WEEKDAYS_EN = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

const MONTHS_EN = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function weekdayZh(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const date = new Date(y, (m || 1) - 1, d || 1);
  return WEEKDAYS_ZH[date.getDay()] ?? "";
}

function formatPdfDateHeading(
  dateKey: string,
  locale: AppSettings["locale"],
): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  if (locale === "en") {
    const date = new Date(y, (m || 1) - 1, d || 1);
    const weekday = WEEKDAYS_EN[date.getDay()] ?? "";
    const monthName = MONTHS_EN[(m || 1) - 1] ?? String(m);
    return `${weekday}, ${monthName} ${d}, ${y}`;
  }
  return `${y}年${m}月${d}日 ${weekdayZh(dateKey)}`;
}

function escapeYaml(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll('"', '\\"');
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatWrittenTime(writtenAt: string | null): string | null {
  return writtenAt?.match(/T(\d{2}:\d{2}:\d{2})/)?.[1] ?? null;
}

export type ExportFileFormat = "md" | "txt";

export function formatEntryForExport(
  entry: DiaryEntry,
  format: ExportFileFormat,
): { fileName: string; content: string; mimeType: string } {
  if (format === "txt") {
    const header = `${entry.entryDate} ${weekdayZh(entry.entryDate)}`.trim();
    const titlePart = entry.title.trim() ? `${entry.title.trim()}\n\n` : "";
    const content = `${header}\n\n${titlePart}${entry.bodyMd.trimEnd()}\n`;
    return {
      fileName: `${entry.entryDate}.txt`,
      content,
      mimeType: "text/plain; charset=utf-8",
    };
  }

  const frontmatter: string[] = ["---", `date: ${entry.entryDate}`];
  if (entry.writtenAt) {
    frontmatter.push(`written_at: "${escapeYaml(entry.writtenAt)}"`);
  }
  if (entry.title.trim()) {
    frontmatter.push(`title: "${escapeYaml(entry.title.trim())}"`);
  }
  if (entry.isFavorite) {
    frontmatter.push("favorite: true");
  }
  if (entry.tags.length > 0) {
    frontmatter.push(
      `tags: [${entry.tags.map((t) => `"${escapeYaml(t)}"`).join(", ")}]`,
    );
  }
  frontmatter.push("---");

  const heading = entry.title.trim()
    ? `# ${entry.title.trim()}\n\n`
    : `# ${entry.entryDate} ${weekdayZh(entry.entryDate)}\n\n`;

  return {
    fileName: `${entry.entryDate}.md`,
    content: `${frontmatter.join("\n")}\n\n${heading}${entry.bodyMd.trimEnd()}\n`,
    mimeType: "text/markdown; charset=utf-8",
  };
}

export function exportEntriesToDirectory(
  entries: DiaryEntry[],
  targetRoot: string,
  format: ExportFileFormat,
): { exportedCount: number; outputDirectory: string } {
  const active = entries
    .filter((entry) => !entry.deletedAt)
    .sort((a, b) => a.entryDate.localeCompare(b.entryDate));
  const resolvedRoot = path.resolve(targetRoot);
  fs.mkdirSync(resolvedRoot, { recursive: true });

  const usedPaths = new Set<string>();
  let exportedCount = 0;

  for (const entry of active) {
    const [year, monthRaw] = entry.entryDate.split("-");
    const monthNumber = String(Number(monthRaw));
    const subDirectory =
      format === "txt"
        ? path.join(resolvedRoot, `${year}-${monthNumber}`)
        : path.join(resolvedRoot, year);
    fs.mkdirSync(subDirectory, { recursive: true });

    const formatted = formatEntryForExport(entry, format);
    let candidate = path.join(subDirectory, formatted.fileName);
    let counter = 2;
    while (usedPaths.has(candidate.toLocaleLowerCase())) {
      const ext = path.extname(formatted.fileName);
      const base = path.basename(formatted.fileName, ext);
      candidate = path.join(subDirectory, `${base}-${counter}${ext}`);
      counter += 1;
    }
    usedPaths.add(candidate.toLocaleLowerCase());

    const tmpPath = `${candidate}.tmp`;
    fs.writeFileSync(tmpPath, formatted.content, "utf8");
    fs.renameSync(tmpPath, candidate);
    exportedCount += 1;
  }

  return { exportedCount, outputDirectory: resolvedRoot };
}

export interface PdfHtmlOptions {
  bookTitle: string;
  subtitle?: string;
  fontFamily?: AppSettings["fontFamily"];
  locale?: AppSettings["locale"];
  isSingleEntry?: boolean;
}

export function renderEntriesToPrintHtml(
  entries: DiaryEntry[],
  options: PdfHtmlOptions,
): string {
  const locale: AppSettings["locale"] = options.locale === "en" ? "en" : "zh-CN";
  const numberLocale = locale === "en" ? "en-US" : "zh-CN";
  const fontStack =
    options.fontFamily === "sans"
      ? '"Segoe UI Variable Text", "Segoe UI", "Microsoft YaHei UI", "PingFang SC", sans-serif'
      : options.fontFamily === "kai"
        ? '"LXGW WenKai", "KaiTi", "STKaiti", "BiauKai", Georgia, serif'
        : '"Source Han Serif SC", "Noto Serif SC", "Songti SC", "STZhongsong", "FangSong", Georgia, serif';

  const totalChars = entries.reduce(
    (sum, entry) => sum + countDiaryBodyCharacters(entry.bodyMd),
    0,
  );
  const years = new Set(entries.map((entry) => entry.entryDate.slice(0, 4)));
  const showYearDividers = !options.isSingleEntry && years.size > 1;
  const exportedDate = new Date().toISOString().slice(0, 10);

  const coverStatsHtml =
    locale === "en"
      ? `<span>${entries.length.toLocaleString(numberLocale)} ${entries.length === 1 ? "entry" : "entries"}</span>
          <span>·</span>
          <span>${totalChars.toLocaleString(numberLocale)} chars</span>
          <span>·</span>
          <span>Exported ${exportedDate}</span>`
      : `<span>共 ${entries.length.toLocaleString(numberLocale)} 篇</span>
          <span>·</span>
          <span>${totalChars.toLocaleString(numberLocale)} 字</span>
          <span>·</span>
          <span>导出于 ${exportedDate}</span>`;

  const coverHtml = options.isSingleEntry
    ? ""
    : `<section class="book-cover">
        <div class="book-cover__mark">M</div>
        <h1>${escapeHtml(options.bookTitle)}</h1>
        ${options.subtitle ? `<p class="book-cover__subtitle">${escapeHtml(options.subtitle)}</p>` : ""}
        <div class="book-cover__stats">
          ${coverStatsHtml}
        </div>
      </section>`;

  let lastYear = "";
  const sectionsHtml = entries
    .map((entry) => {
      const year = entry.entryDate.slice(0, 4);
      let divider = "";
      if (showYearDividers && year !== lastYear) {
        lastYear = year;
        const yearLabel = locale === "en" ? year : `${year} 年`;
        divider = `<div class="year-divider"><span>${escapeHtml(yearLabel)}</span></div>`;
      }

      const dateHeading = formatPdfDateHeading(entry.entryDate, locale);
      const writtenTime = formatWrittenTime(entry.writtenAt);
      const charCount = countDiaryBodyCharacters(entry.bodyMd);
      const metaParts =
        locale === "en"
          ? [
              writtenTime ? `Written ${writtenTime}` : null,
              `${charCount.toLocaleString(numberLocale)} chars`,
            ].filter(Boolean)
          : [
              writtenTime ? `落笔 ${writtenTime}` : null,
              `${charCount.toLocaleString(numberLocale)} 字`,
            ].filter(Boolean);

      const tagsHtml =
        entry.tags.length > 0
          ? `<div class="entry-tags">${entry.tags.map((tag) => `<span>#${escapeHtml(tag)}</span>`).join("")}</div>`
          : "";

      const titleHtml = entry.title.trim()
        ? `<h2 class="entry-title">${escapeHtml(entry.title.trim())}</h2>`
        : "";

      return `${divider}
      <article class="diary-entry">
        <header class="entry-header">
          <div class="entry-date">${escapeHtml(dateHeading)}</div>
          <div class="entry-meta">${escapeHtml(metaParts.join(" · "))}</div>
        </header>
        ${titleHtml}
        ${tagsHtml}
        <div class="entry-body">${renderMarkdownToHtml(entry.bodyMd)}</div>
      </article>`;
    })
    .join("\n");

  return `<!doctype html>
<html lang="${locale}">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(options.bookTitle)}</title>
  <style>
    @page {
      size: A4;
      margin: 18mm 17mm 19mm;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      color: #20231e;
      background: #ffffff;
      font-family: ${fontStack};
      font-size: 11.2pt;
      line-height: 1.88;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .book-cover {
      padding: 44pt 0 28pt;
      margin-bottom: 24pt;
      border-bottom: 1.2pt solid #d8d3c8;
      text-align: center;
      page-break-after: always;
    }
    .book-cover__mark {
      display: inline-grid;
      place-items: center;
      width: 44pt;
      height: 44pt;
      margin-bottom: 16pt;
      border-radius: 14pt 14pt 4pt 14pt;
      background: #3d6859;
      color: #ffffff;
      font-size: 22pt;
      font-weight: 700;
    }
    .book-cover h1 {
      margin: 0;
      font-size: 24pt;
      font-weight: 600;
      letter-spacing: 0.04em;
    }
    .book-cover__subtitle {
      margin: 10pt 0 0;
      color: #62665d;
      font-size: 11pt;
    }
    .book-cover__stats {
      display: inline-flex;
      gap: 8pt;
      margin-top: 22pt;
      padding: 6pt 14pt;
      border-radius: 99pt;
      background: #f3f0e8;
      color: #4f544b;
      font-size: 9.5pt;
      font-family: "Segoe UI", "Microsoft YaHei UI", sans-serif;
    }
    .year-divider {
      margin: 22pt 0 14pt;
      padding-bottom: 6pt;
      border-bottom: 1.2pt solid #3d6859;
      color: #3d6859;
      font-size: 15pt;
      font-weight: 700;
      break-after: avoid;
      page-break-after: avoid;
    }
    .diary-entry {
      padding-bottom: 16pt;
      margin-bottom: 18pt;
      border-bottom: 0.6pt solid #e5e0d5;
    }
    .diary-entry:last-child {
      border-bottom: 0;
    }
    .entry-header {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 12pt;
      margin-bottom: 6pt;
      break-after: avoid;
      page-break-after: avoid;
    }
    .entry-date {
      font-size: 12.5pt;
      font-weight: 600;
      color: #1f231e;
    }
    .entry-meta {
      color: #7c8077;
      font-size: 9pt;
      font-family: "Segoe UI", "Microsoft YaHei UI", sans-serif;
      white-space: nowrap;
    }
    .entry-title {
      margin: 4pt 0 6pt;
      font-size: 14pt;
      font-weight: 600;
      color: #1c201b;
      break-after: avoid;
      page-break-after: avoid;
    }
    .entry-tags {
      display: flex;
      flex-wrap: wrap;
      gap: 5pt;
      margin-bottom: 8pt;
      break-after: avoid;
      page-break-after: avoid;
    }
    .entry-tags span {
      padding: 1.5pt 7pt;
      border-radius: 99pt;
      background: #eef4f1;
      color: #315649;
      font-size: 8.5pt;
      font-family: "Segoe UI", "Microsoft YaHei UI", sans-serif;
    }
    .entry-body p {
      margin: 0 0 8pt;
      text-align: justify;
      word-break: break-word;
    }
    .entry-body h1, .entry-body h2, .entry-body h3, .entry-body h4 {
      margin: 12pt 0 5pt;
      line-height: 1.4;
      break-after: avoid;
      page-break-after: avoid;
    }
    .entry-body h1 { font-size: 14pt; }
    .entry-body h2 { font-size: 12.5pt; }
    .entry-body h3 { font-size: 11.5pt; }
    .entry-body blockquote {
      margin: 8pt 0;
      padding: 4pt 11pt;
      border-left: 2.5pt solid #3d6859;
      background: #f7f5f0;
      color: #4f544b;
      break-inside: avoid;
    }
    .entry-body pre {
      margin: 8pt 0;
      padding: 8pt 10pt;
      border-radius: 5pt;
      background: #f5f3ee;
      border: 0.5pt solid #e3ded3;
      font-family: Consolas, monospace;
      font-size: 9pt;
      line-height: 1.5;
      white-space: pre-wrap;
      word-break: break-word;
      break-inside: avoid;
    }
    .entry-body code {
      padding: 1pt 4pt;
      border-radius: 3pt;
      background: #f3f0e8;
      font-family: Consolas, monospace;
      font-size: 9.5pt;
    }
    .entry-body pre code {
      padding: 0;
      background: transparent;
    }
    .entry-body ul, .entry-body ol {
      margin: 6pt 0 8pt;
      padding-left: 18pt;
    }
    .entry-body li {
      margin: 2pt 0;
    }
    .entry-body hr {
      border: 0;
      border-top: 0.7pt solid #dcd6ca;
      margin: 12pt 0;
    }
    .entry-body a {
      color: #3d6859;
      text-decoration: underline;
    }
    .entry-timestamp {
      margin-top: 6pt;
      color: #8b8f86;
      font-family: Consolas, monospace;
      font-size: 8.8pt;
      text-align: right;
    }
  </style>
</head>
<body>
  ${coverHtml}
  ${sectionsHtml}
</body>
</html>`;
}

function renderInlineHtml(rawText: string): string {
  const escaped = escapeHtml(rawText);
  return escaped.replace(
    /(`[^`]+`|\*\*[^*]+\*\*|~~[^~]+~~|\*[^*\n]+\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))/g,
    (token, _full, linkLabel, linkHref) => {
      if (token.startsWith("`") && token.endsWith("`")) {
        return `<code>${token.slice(1, -1)}</code>`;
      }
      if (token.startsWith("**") && token.endsWith("**")) {
        return `<strong>${token.slice(2, -2)}</strong>`;
      }
      if (token.startsWith("~~") && token.endsWith("~~")) {
        return `<del>${token.slice(2, -2)}</del>`;
      }
      if (token.startsWith("*") && token.endsWith("*")) {
        return `<em>${token.slice(1, -1)}</em>`;
      }
      if (linkLabel && linkHref) {
        return `<a href="${linkHref}">${linkLabel}</a>`;
      }
      return token;
    },
  );
}

function renderMarkdownToHtml(content: string): string {
  const { bodyWithoutTimestamp, timestampLine } =
    stripTrailingTimestampLine(content);
  if (!bodyWithoutTimestamp && !timestampLine) {
    return "<p>（空正文）</p>";
  }

  const lines = bodyWithoutTimestamp.replace(/\r\n/g, "\n").split("\n");
  const blocks: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) {
      i += 1;
      continue;
    }

    if (trimmed.startsWith("```")) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) {
        i += 1;
      }
      blocks.push(`<pre><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push("<hr />");
      i += 1;
      continue;
    }

    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      blocks.push(`<h${level}>${renderInlineHtml(headingMatch[2])}</h${level}>`);
      i += 1;
      continue;
    }

    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push(
        `<blockquote>${quoteLines.map((q) => `<p>${renderInlineHtml(q)}</p>`).join("")}</blockquote>`,
      );
      continue;
    }

    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        const raw = lines[i].trim().replace(/^[-*+]\s+/, "");
        const task = raw.match(/^\[([ xX])\]\s+(.*)$/);
        if (task) {
          const box = task[1].toLowerCase() === "x" ? "☑" : "☐";
          items.push(`<li>${box} ${renderInlineHtml(task[2])}</li>`);
        } else {
          items.push(`<li>${renderInlineHtml(raw)}</li>`);
        }
        i += 1;
      }
      blocks.push(`<ul>${items.join("")}</ul>`);
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(
          `<li>${renderInlineHtml(lines[i].trim().replace(/^\d+\.\s+/, ""))}</li>`,
        );
        i += 1;
      }
      blocks.push(`<ol>${items.join("")}</ol>`);
      continue;
    }

    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !lines[i].trim().startsWith("```") &&
      !lines[i].trim().startsWith(">") &&
      !/^(#{1,4})\s+/.test(lines[i]) &&
      !/^[-*+]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      !/^(-{3,}|\*{3,}|_{3,})$/.test(lines[i].trim())
    ) {
      paraLines.push(renderInlineHtml(lines[i]));
      i += 1;
    }
    blocks.push(`<p>${paraLines.join("<br />")}</p>`);
  }

  if (timestampLine) {
    blocks.push(`<div class="entry-timestamp">${escapeHtml(timestampLine)}</div>`);
  }

  return blocks.join("\n");
}
