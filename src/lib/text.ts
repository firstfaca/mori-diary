import { countDiaryBodyCharacters } from "../domain/diary";
import { buildEntryExcerpt } from "../domain/diaryText";

export function normalizeTags(input: string | string[]): string[] {
  const values = Array.isArray(input) ? input : input.split(/[,，#]/);
  return [...new Set(values.map((tag) => tag.trim()).filter(Boolean))].slice(
    0,
    12,
  );
}

export function entryDisplayTitle(title: string, body: string): string {
  const cleanTitle = title.trim();
  if (cleanTitle) {
    return cleanTitle;
  }

  return (
    body
      .split(/\r?\n/)
      .map((line) => line.replace(/^#+\s*/, "").trim())
      .find(Boolean)
      ?.slice(0, 42) ?? "无标题日记"
  );
}

export function entryExcerpt(body: string, maxLength = 120): string {
  return buildEntryExcerpt(body, maxLength) || "还没有写下内容";
}

export function countCharacters(value: string): number {
  return countDiaryBodyCharacters(value);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function splitSearchKeywords(query: string): string[] {
  return query
    .trim()
    .split(/\s+/)
    .map((term) => term.trim())
    .filter(Boolean)
    .slice(0, 8);
}
