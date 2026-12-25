export interface ParsedDiaryText {
  fileName: string;
  entryDate: string;
  writtenAt: string | null;
  suggestedTitle: string;
  bodyMd: string;
  warnings: string[];
}

const headerPattern = /^(\d{4}-\d{2}-\d{2})(?:\s+.*)?$/;
const timePattern = /^\[([01]\d|2[0-3]):([0-5]\d):([0-5]\d)\]$/;

export function isValidCalendarDateKey(value: string): boolean {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const candidate = new Date(Date.UTC(year, month - 1, day));
  return (
    candidate.getUTCFullYear() === year &&
    candidate.getUTCMonth() === month - 1 &&
    candidate.getUTCDate() === day
  );
}

export function formatLocalTimezoneOffset(date = new Date()): string {
  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const absolute = Math.abs(offsetMinutes);
  const hours = String(Math.floor(absolute / 60)).padStart(2, "0");
  const minutes = String(absolute % 60).padStart(2, "0");
  return `${sign}${hours}:${minutes}`;
}

export function formatCurrentTimestampTag(date = new Date()): string {
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  const seconds = String(date.getSeconds()).padStart(2, "0");
  return `[${hours}:${minutes}:${seconds}]`;
}

export function appendOrReplaceTrailingTimestamp(
  bodyMd: string,
  date = new Date(),
): string {
  const stamp = formatCurrentTimestampTag(date);
  const normalized = bodyMd.replace(/\r\n/g, "\n");
  const trimmedEnd = normalized.trimEnd();
  if (!trimmedEnd) {
    return stamp;
  }
  const lines = trimmedEnd.split("\n");
  const lastLine = lines.at(-1)?.trim() ?? "";
  if (timePattern.test(lastLine)) {
    lines[lines.length - 1] = stamp;
    return lines.join("\n");
  }
  return `${trimmedEnd}\n${stamp}`;
}

export function writtenAtFromTrailingTimestamp(
  entryDate: string,
  bodyMd: string,
): string | null {
  if (!isValidCalendarDateKey(entryDate)) {
    return null;
  }
  const trailingLine = bodyMd.trimEnd().split(/\r?\n/).at(-1)?.trim();
  const timeMatch = trailingLine?.match(timePattern);
  if (!timeMatch) {
    return null;
  }
  const [, hours, minutes, seconds] = timeMatch;
  return `${entryDate}T${hours}:${minutes}:${seconds}${formatLocalTimezoneOffset()}`;
}

export function stripTrailingTimestampLine(bodyMd: string): {
  bodyWithoutTimestamp: string;
  timestampLine: string | null;
} {
  const normalized = bodyMd.replace(/\r\n/g, "\n").trimEnd();
  if (!normalized) {
    return { bodyWithoutTimestamp: "", timestampLine: null };
  }
  const lines = normalized.split("\n");
  const lastLine = lines.at(-1)?.trim() ?? "";
  if (timePattern.test(lastLine)) {
    return {
      bodyWithoutTimestamp: lines.slice(0, -1).join("\n").trimEnd(),
      timestampLine: lastLine,
    };
  }
  return { bodyWithoutTimestamp: normalized, timestampLine: null };
}

export function buildEntryExcerpt(bodyMd: string, maxLength = 120): string {
  const { bodyWithoutTimestamp } = stripTrailingTimestampLine(bodyMd);
  const cleaned = bodyWithoutTimestamp
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`~-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) {
    return "";
  }
  return cleaned.length > maxLength ? `${cleaned.slice(0, maxLength)}…` : cleaned;
}

export function parseDiaryText(
  fileName: string,
  rawText: string,
  fallbackDate = localDateKey(new Date()),
): ParsedDiaryText {
  const warnings: string[] = [];
  const normalized = rawText.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  const fileDate = dateFromFileName(fileName);
  const headerMatch = lines[0]?.trim().match(headerPattern);
  const headerDateCandidate = headerMatch?.[1] ?? null;
  const headerDate =
    headerDateCandidate && isValidCalendarDateKey(headerDateCandidate)
      ? headerDateCandidate
      : null;

  if (headerDateCandidate && !headerDate) {
    warnings.push(`首行日期 ${headerDateCandidate} 不是有效日历日期，已忽略。`);
  }

  const entryDate = fileDate ?? headerDate ?? fallbackDate;

  if (!fileDate && !headerDate) {
    warnings.push("未识别到日期，已使用今天。");
  }
  if (fileDate && headerDate && fileDate !== headerDate) {
    warnings.push(`文件名日期 ${fileDate} 与首行日期 ${headerDate} 不一致。`);
  }

  if (headerDate && headerDate === entryDate) {
    lines.shift();
    if (lines[0]?.trim() === "") {
      lines.shift();
    }
  }

  while (lines.length > 0 && lines.at(-1)?.trim() === "") {
    lines.pop();
  }

  const bodyMd = lines.join("\n").trim();
  const writtenAt = writtenAtFromTrailingTimestamp(entryDate, bodyMd);
  const timeMatch = Boolean(writtenAt);
  const titleBodyMd = timeMatch
    ? lines.slice(0, -1).join("\n").trim()
    : bodyMd;
  const firstParagraph =
    titleBodyMd
      .split(/\n\s*\n/)
      .map((part) => part.replace(/\s+/g, " ").trim())
      .find(Boolean) ?? "";
  const suggestedTitle =
    firstParagraph.length > 40
      ? `${firstParagraph.slice(0, 40)}…`
      : firstParagraph;

  if (!bodyMd) {
    warnings.push("文件没有可导入的正文。");
  }

  return {
    fileName,
    entryDate,
    writtenAt,
    suggestedTitle,
    bodyMd,
    warnings,
  };
}

export function dateFromFileName(fileName: string): string | null {
  const match = fileName.match(/(\d{4})[-_](\d{1,2})[-_](\d{1,2})/);
  if (!match) {
    return null;
  }
  const [, year, month, day] = match;
  const formatted = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  return isValidCalendarDateKey(formatted) ? formatted : null;
}

function localDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
