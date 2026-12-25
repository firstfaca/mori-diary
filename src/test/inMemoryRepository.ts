import type {
  AppRepository,
  PdfExportResponse,
  RuntimeStorageInfo,
} from "../data/apiRepository";
import {
  appSettingsSchema,
  countDiaryBodyCharacters,
  defaultAppSettings,
  diaryEntrySchema,
  type AppSettings,
  type BackupInfo,
  type DiaryEntry,
  type DiaryEntrySummary,
  type DiaryImportItem,
  type DiaryStatistics,
  type DiaryStatisticsRange,
  type EntryDraft,
  type EntryRevision,
  type LibraryMeta,
  type OnThisDayItem,
  type PdfExportRequest,
  type SummaryQuery,
} from "../domain/diary";
import {
  buildEntryExcerpt,
  writtenAtFromTrailingTimestamp,
} from "../domain/diaryText";
import { todayKey } from "../lib/dates";

export class InMemoryTestRepository implements AppRepository {
  private entries: DiaryEntry[];
  private settings: AppSettings = { ...defaultAppSettings };
  private revisions = new Map<string, EntryRevision[]>();
  private nextRevId = 1;
  saveDelayMs = 0;
  pdfRequests: Array<Partial<PdfExportRequest>> = [];

  constructor(initialEntries: DiaryEntry[] = []) {
    this.entries = initialEntries.map((entry) => diaryEntrySchema.parse(entry));
  }

  async list(query = ""): Promise<DiaryEntry[]> {
    const normalized = query.trim().toLocaleLowerCase();
    if (!normalized) {
      return this.entries.map((entry) => ({ ...entry, tags: [...entry.tags] }));
    }
    return this.entries
      .filter((entry) =>
        [entry.title, entry.bodyMd, entry.tags.join(" ")]
          .join(" ")
          .toLocaleLowerCase()
          .includes(normalized),
      )
      .map((entry) => ({ ...entry, tags: [...entry.tags] }));
  }

  async create(entry: DiaryEntry): Promise<DiaryEntry> {
    const parsed = diaryEntrySchema.parse(entry);
    if (
      !parsed.deletedAt &&
      this.hasActiveDateConflict(parsed.entryDate, parsed.id)
    ) {
      throw new Error("ENTRY_DATE_EXISTS");
    }
    this.entries.push(parsed);
    return { ...parsed, tags: [...parsed.tags] };
  }

  async save(draft: EntryDraft): Promise<DiaryEntry> {
    const index = this.entries.findIndex((entry) => entry.id === draft.id);
    if (index < 0) {
      throw new Error("ENTRY_NOT_FOUND");
    }
    const existing = this.entries[index];
    if (this.saveDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, this.saveDelayMs));
    }
    if (
      !existing.deletedAt &&
      this.hasActiveDateConflict(draft.entryDate, draft.id)
    ) {
      throw new Error("ENTRY_DATE_EXISTS");
    }
    if (existing.title !== draft.title || existing.bodyMd !== draft.bodyMd) {
      const list = this.revisions.get(draft.id) ?? [];
      list.unshift({
        id: this.nextRevId++,
        entryId: draft.id,
        title: existing.title,
        bodyMd: existing.bodyMd,
        savedAt: new Date().toISOString(),
      });
      this.revisions.set(draft.id, list);
    }

    const saved: DiaryEntry = {
      ...existing,
      ...draft,
      writtenAt: writtenAtFromTrailingTimestamp(draft.entryDate, draft.bodyMd),
      tags: [...draft.tags],
      updatedAt: new Date().toISOString(),
    };
    this.entries[index] = saved;
    return { ...saved, tags: [...saved.tags] };
  }

  async softDelete(id: string): Promise<void> {
    const entry = this.entries.find((e) => e.id === id);
    if (!entry) {
      throw new Error("ENTRY_NOT_FOUND");
    }
    entry.deletedAt = new Date().toISOString();
    entry.updatedAt = new Date().toISOString();
  }

  async restore(id: string): Promise<void> {
    const entry = this.entries.find((e) => e.id === id);
    if (!entry) {
      throw new Error("ENTRY_NOT_FOUND");
    }
    if (this.hasActiveDateConflict(entry.entryDate, id)) {
      throw new Error("ENTRY_DATE_EXISTS");
    }
    entry.deletedAt = null;
    entry.updatedAt = new Date().toISOString();
  }

  async permanentlyDelete(id: string): Promise<void> {
    this.entries = this.entries.filter((e) => e.id !== id);
  }

  async listSummaries(query: SummaryQuery = {}): Promise<DiaryEntrySummary[]> {
    const kind = query.kind ?? "all";
    const terms = (query.q ?? "")
      .trim()
      .toLocaleLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    return this.entries
      .filter((entry) => {
        if (kind === "trash") {
          return Boolean(entry.deletedAt);
        }
        if (entry.deletedAt) {
          return false;
        }
        if (kind === "today") {
          return entry.entryDate === todayKey();
        }
        if (kind === "favorites") {
          return entry.isFavorite;
        }
        if (kind === "date" && query.date) {
          return entry.entryDate === query.date;
        }
        if (kind === "tag" && query.tag) {
          return entry.tags.includes(query.tag);
        }
        return true;
      })
      .filter((entry) => {
        if (query.year && Number(entry.entryDate.slice(0, 4)) !== query.year) {
          return false;
        }
        if (terms.length === 0) {
          return true;
        }
        const hay = [entry.title, entry.bodyMd, entry.tags.join(" ")]
          .join(" ")
          .toLocaleLowerCase();
        return terms.every((t) => hay.includes(t));
      })
      .sort((a, b) => b.entryDate.localeCompare(a.entryDate))
      .map((entry) => ({
        id: entry.id,
        entryDate: entry.entryDate,
        writtenAt: entry.writtenAt,
        title: entry.title,
        excerpt: buildEntryExcerpt(entry.bodyMd),
        charCount: countDiaryBodyCharacters(entry.bodyMd),
        isFavorite: entry.isFavorite,
        tags: [...entry.tags],
        createdAt: entry.createdAt,
        updatedAt: entry.updatedAt,
        deletedAt: entry.deletedAt,
        importFingerprint: entry.importFingerprint,
        matchSnippet: terms.length > 0 ? buildEntryExcerpt(entry.bodyMd) : null,
      }));
  }

  async getById(id: string): Promise<DiaryEntry> {
    const found = this.entries.find((e) => e.id === id);
    if (!found) {
      throw new Error("ENTRY_NOT_FOUND");
    }
    return { ...found, tags: [...found.tags] };
  }

  async getLibraryMeta(today = todayKey()): Promise<LibraryMeta> {
    const active = this.entries.filter((e) => !e.deletedAt);
    const tagCounts = new Map<string, number>();
    for (const e of active) {
      for (const tag of e.tags) {
        tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
      }
    }
    return {
      counts: {
        all: active.length,
        today: active.filter((e) => e.entryDate === today).length,
        favorites: active.filter((e) => e.isFavorite).length,
        trash: this.entries.filter((e) => e.deletedAt).length,
      },
      totalCharacterCount: active.reduce(
        (sum, e) => sum + countDiaryBodyCharacters(e.bodyMd),
        0,
      ),
      tags: [...tagCounts.entries()].map(([name, count]) => ({ name, count })),
      entryDates: [...new Set(active.map((e) => e.entryDate))],
      availableYears: [
        ...new Set(active.map((e) => Number(e.entryDate.slice(0, 4)))),
      ].sort((a, b) => b - a),
    };
  }

  async getOnThisDay(date = todayKey()): Promise<OnThisDayItem[]> {
    const currentYear = Number(date.slice(0, 4));
    const md = date.slice(5);
    const summaries = await this.listSummaries({ kind: "all" });
    return summaries
      .filter(
        (s) =>
          s.entryDate.slice(5) === md &&
          Number(s.entryDate.slice(0, 4)) !== currentYear,
      )
      .map((entry) => ({
        entry,
        yearsAgo: Math.max(0, currentYear - Number(entry.entryDate.slice(0, 4))),
      }));
  }

  async getRandomEntry(excludeId?: string): Promise<DiaryEntrySummary | null> {
    const summaries = await this.listSummaries({ kind: "all" });
    return summaries.find((s) => s.id !== excludeId) ?? summaries[0] ?? null;
  }

  async listRevisions(entryId: string): Promise<EntryRevision[]> {
    return this.revisions.get(entryId) ?? [];
  }

  async restoreRevision(
    entryId: string,
    revisionId: number,
  ): Promise<DiaryEntry> {
    const rev = (this.revisions.get(entryId) ?? []).find(
      (r) => r.id === revisionId,
    );
    if (!rev) {
      throw new Error("REVISION_NOT_FOUND");
    }
    const current = await this.getById(entryId);
    return this.save({
      id: entryId,
      entryDate: current.entryDate,
      writtenAt: current.writtenAt,
      title: rev.title,
      bodyMd: rev.bodyMd,
      isFavorite: current.isFavorite,
      tags: current.tags,
    });
  }

  async renameTag(oldName: string, newName: string): Promise<void> {
    for (const e of this.entries) {
      if (e.tags.includes(oldName)) {
        e.tags = [...new Set(e.tags.map((t) => (t === oldName ? newName : t)))];
      }
    }
  }

  async deleteTag(name: string): Promise<void> {
    for (const e of this.entries) {
      e.tags = e.tags.filter((t) => t !== name);
    }
  }

  async getSettings(): Promise<AppSettings> {
    return this.settings;
  }

  async updateSettings(partial: Partial<AppSettings>): Promise<AppSettings> {
    this.settings = appSettingsSchema.parse({ ...this.settings, ...partial });
    return this.settings;
  }

  async listBackups(): Promise<BackupInfo[]> {
    return [];
  }

  async exportSingleEntry(id: string, format: "md" | "txt") {
    const entry = await this.getById(id);
    return {
      fileName: `${entry.entryDate}.${format}`,
      content: entry.bodyMd,
      mimeType: "text/plain; charset=utf-8",
    };
  }

  async exportPdf(
    request: Partial<PdfExportRequest>,
  ): Promise<PdfExportResponse> {
    this.pdfRequests.push(request);
    return {
      cancelled: false,
      exportedCount: request.entryId ? 1 : this.entries.length,
      filePath: "C:\\Export\\diary.pdf",
    };
  }

  async importMany(items: DiaryImportItem[]) {
    const entries = items.map((item) => item.entry);
    const ids = new Set(this.entries.map((entry) => entry.id));
    const activeDates = new Set(
      this.entries
        .filter((entry) => !entry.deletedAt)
        .map((entry) => entry.entryDate),
    );
    let imported = 0;
    for (const entry of entries) {
      if (ids.has(entry.id) || activeDates.has(entry.entryDate)) {
        continue;
      }
      this.entries.push(entry);
      ids.add(entry.id);
      activeDates.add(entry.entryDate);
      imported += 1;
    }
    return {
      imported,
      skipped: entries.length - imported,
    };
  }

  async createDatabaseBackup() {
    return "test-backup.db";
  }

  async getStorageInfo(): Promise<RuntimeStorageInfo> {
    return {
      databasePath: "test.db",
      backupDirectory: "test-backups",
      schemaVersion: 4,
      entryCount: this.entries.length,
      journalMode: "WAL",
      integrity: "ok",
      isDefaultDatabase: true,
    };
  }

  async getStatistics(
    range: DiaryStatisticsRange = {},
  ): Promise<DiaryStatistics> {
    const filtered = this.entries
      .filter((entry) => !entry.deletedAt)
      .filter(
        (entry) =>
          (!range.startDate || entry.entryDate >= range.startDate) &&
          (!range.endDate || entry.entryDate <= range.endDate),
      )
      .sort((a, b) => a.entryDate.localeCompare(b.entryDate));
    const days = filtered.map((entry) => ({
      date: entry.entryDate,
      entryId: entry.id,
      characterCount: countDiaryBodyCharacters(entry.bodyMd),
      writtenAt: entry.writtenAt,
      writtenAtMinutes: minutesFromWrittenAt(entry.writtenAt),
    }));
    const totalCharacterCount = days.reduce(
      (total, day) => total + day.characterCount,
      0,
    );
    const maxCharacterDay = days.reduce<DiaryStatistics["maxCharacterDay"]>(
      (maxDay, day) =>
        !maxDay || day.characterCount > maxDay.characterCount ? day : maxDay,
      null,
    );
    return {
      startDate: range.startDate ?? days[0]?.date ?? null,
      endDate: range.endDate ?? days.at(-1)?.date ?? null,
      entryCount: filtered.length,
      activeDayCount: days.length,
      totalCharacterCount,
      averageCharactersPerEntry:
        filtered.length > 0 ? totalCharacterCount / filtered.length : 0,
      averageCharactersPerActiveDay:
        days.length > 0 ? totalCharacterCount / days.length : 0,
      maxCharacterDay,
      currentStreak: days.length > 0 ? 1 : 0,
      longestStreak: days.length > 0 ? 1 : 0,
      availableYears: [
        ...new Set(days.map((d) => Number(d.date.slice(0, 4)))),
      ],
      hourlyDistribution: Array.from({ length: 24 }, () => 0),
      days,
    };
  }

  private hasActiveDateConflict(entryDate: string, currentId: string): boolean {
    return this.entries.some(
      (entry) =>
        !entry.deletedAt &&
        entry.id !== currentId &&
        entry.entryDate === entryDate,
    );
  }
}

function minutesFromWrittenAt(writtenAt: string | null): number | null {
  const match = writtenAt?.match(/T(\d{2}):(\d{2})/);
  if (!match) {
    return null;
  }
  return Number(match[1]) * 60 + Number(match[2]);
}
