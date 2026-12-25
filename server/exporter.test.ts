// @vitest-environment node

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { DiaryEntry } from "../src/domain/diary.js";
import {
  exportEntriesToDirectory,
  formatEntryForExport,
  renderEntriesToPrintHtml,
} from "./exporter.js";

let temporaryRoot = "";

function sampleEntry(overrides: Partial<DiaryEntry> = {}): DiaryEntry {
  return {
    id: "e1",
    entryDate: "2026-06-01",
    writtenAt: "2026-06-01T02:15:30+08:00",
    title: "",
    bodyMd: "第一段 **加粗** 与 <script>alert(1)</script> 测试。\n[02:15:30]",
    isFavorite: false,
    tags: ["日常"],
    createdAt: "2026-06-01T02:15:30.000Z",
    updatedAt: "2026-06-01T02:15:30.000Z",
    deletedAt: null,
    importFingerprint: null,
    ...overrides,
  };
}

beforeEach(() => {
  temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "mori-exporter-test-"));
});

afterEach(() => {
  fs.rmSync(temporaryRoot, { recursive: true, force: true });
});

describe("exporter (Markdown, TXT, and PDF HTML)", () => {
  it("formats single entry as Markdown with YAML frontmatter and as plain TXT", () => {
    const entry = sampleEntry({ title: "夏夜散步", isFavorite: true });

    const md = formatEntryForExport(entry, "md");
    expect(md.fileName).toBe("2026-06-01.md");
    expect(md.content).toContain("date: 2026-06-01");
    expect(md.content).toContain("favorite: true");
    expect(md.content).toContain('tags: ["日常"]');
    expect(md.content).toContain("# 夏夜散步");

    const txt = formatEntryForExport(entry, "txt");
    expect(txt.fileName).toBe("2026-06-01.txt");
    expect(txt.content).toContain("2026-06-01 星期一");
    expect(txt.content).toContain("夏夜散步");
  });

  it("exports active entries to year-based Markdown folders and YYYY-M TXT folders", () => {
    const entries = [
      sampleEntry({ id: "a", entryDate: "2025-12-31" }),
      sampleEntry({ id: "b", entryDate: "2026-06-01" }),
      sampleEntry({
        id: "c",
        entryDate: "2026-06-02",
        deletedAt: "2026-06-03T00:00:00.000Z",
      }),
    ];

    const mdDir = path.join(temporaryRoot, "md-out");
    const mdRes = exportEntriesToDirectory(entries, mdDir, "md");
    expect(mdRes.exportedCount).toBe(2);
    expect(fs.existsSync(path.join(mdDir, "2025", "2025-12-31.md"))).toBe(true);
    expect(fs.existsSync(path.join(mdDir, "2026", "2026-06-01.md"))).toBe(true);

    const txtDir = path.join(temporaryRoot, "txt-out");
    const txtRes = exportEntriesToDirectory(entries, txtDir, "txt");
    expect(txtRes.exportedCount).toBe(2);
    expect(fs.existsSync(path.join(txtDir, "2026-6", "2026-06-01.txt"))).toBe(true);
  });

  it("renders XSS-safe book HTML with cover, year dividers, and formatted Markdown for PDF", () => {
    const entries = [
      sampleEntry({ id: "y2025", entryDate: "2025-05-01", bodyMd: "2025 正文" }),
      sampleEntry({ id: "y2026", entryDate: "2026-06-01" }),
    ];

    const html = renderEntriesToPrintHtml(entries, {
      bookTitle: "Mori 日记",
      subtitle: "2025-05-01 至 2026-06-01",
      fontFamily: "serif",
      isSingleEntry: false,
    });

    expect(html).toContain("book-cover");
    expect(html).toContain("2025 年");
    expect(html).toContain("2026 年");
    expect(html).toContain("<strong>加粗</strong>");
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).toContain('class="entry-timestamp">[02:15:30]</div>');
  });

  it("omits cover page for single-entry PDF rendering", () => {
    const html = renderEntriesToPrintHtml([sampleEntry()], {
      bookTitle: "Mori 日记 · 2026-06-01",
      isSingleEntry: true,
    });

    expect(html).not.toContain('<section class="book-cover">');
    expect(html).toContain("2026年6月1日 星期一");
  });

  it("renders English book HTML when locale is en", () => {
    const html = renderEntriesToPrintHtml([sampleEntry()], {
      bookTitle: "Mori Diary · 2026",
      subtitle: "2026-06-01 to 2026-06-01",
      locale: "en",
      isSingleEntry: false,
    });

    expect(html).toContain('<html lang="en">');
    expect(html).toContain("1 entry");
    expect(html).toContain("Exported ");
    expect(html).toContain("Monday, June 1, 2026");
    expect(html).toContain("Written 02:15:30");
  });
});
