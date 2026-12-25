import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import type {
  AppSettings,
  BackupInfo,
  DailyDiaryStatistics,
  DiaryEntry,
  DiaryEntrySummary,
  DiaryImportItem,
  DiaryStatistics,
  DiaryStatisticsRange,
  EntryDraft,
  EntryRevision,
  ImportRecord,
  LibraryMeta,
  OnThisDayItem,
  StorageInfo,
  SummaryQuery,
} from "../src/domain/diary.js";
import {
  appSettingsSchema,
  countDiaryBodyCharacters,
  defaultAppSettings,
  diaryEntrySchema,
  diaryImportItemSchema,
  diaryStatisticsRangeSchema,
  entryDraftSchema,
  summaryQuerySchema,
} from "../src/domain/diary.js";
import {
  buildEntryExcerpt,
  writtenAtFromTrailingTimestamp,
} from "../src/domain/diaryText.js";
import type { StoragePaths } from "./paths.js";

type SqliteDatabase = Database.Database;

interface EntryRow {
  id: string;
  entry_date: string;
  written_at: string | null;
  title: string;
  body_md: string;
  char_count?: number;
  excerpt?: string;
  mood: number | null;
  is_favorite: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  import_fingerprint: string | null;
}

interface SummaryRow {
  id: string;
  entry_date: string;
  written_at: string | null;
  title: string;
  excerpt: string;
  char_count: number;
  body_md?: string;
  mood: number | null;
  is_favorite: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  import_fingerprint: string | null;
}

interface StatisticsEntryRow {
  id: string;
  entry_date: string;
  written_at: string | null;
  char_count: number;
  body_md: string;
}

const CURRENT_SCHEMA_VERSION = 4;
const TAG_QUERY_CHUNK_SIZE = 400;

const schemaSql = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS entries (
  id TEXT PRIMARY KEY,
  entry_date TEXT NOT NULL,
  written_at TEXT,
  title TEXT NOT NULL DEFAULT '',
  body_md TEXT NOT NULL DEFAULT '',
  char_count INTEGER NOT NULL DEFAULT 0,
  excerpt TEXT NOT NULL DEFAULT '',
  mood INTEGER CHECK (mood BETWEEN 1 AND 5),
  is_favorite INTEGER NOT NULL DEFAULT 0 CHECK (is_favorite IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  import_fingerprint TEXT UNIQUE
);

CREATE INDEX IF NOT EXISTS idx_entries_date
  ON entries(entry_date DESC, written_at DESC);
CREATE INDEX IF NOT EXISTS idx_entries_active
  ON entries(deleted_at, updated_at DESC);

CREATE TABLE IF NOT EXISTS tags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS entry_tags (
  entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (entry_id, tag_id)
);

CREATE TABLE IF NOT EXISTS entry_revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body_md TEXT NOT NULL,
  saved_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_entry_revisions_entry
  ON entry_revisions(entry_id, saved_at DESC);

CREATE TABLE IF NOT EXISTS import_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  source_path TEXT NOT NULL,
  source_sha256 TEXT NOT NULL UNIQUE,
  source_modified_at TEXT,
  source_size INTEGER NOT NULL CHECK (source_size >= 0),
  imported_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_import_records_entry
  ON import_records(entry_id);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`;

export class DiaryDatabase {
  readonly databasePath: string;
  readonly backupDirectory: string;
  private readonly db: SqliteDatabase;
  private supportsTrigram = false;
  private cachedIntegrity: string | null = null;

  constructor(paths: StoragePaths) {
    fs.mkdirSync(paths.dataDirectory, { recursive: true });
    fs.mkdirSync(paths.backupDirectory, { recursive: true });
    this.databasePath = paths.databasePath;
    this.backupDirectory = paths.backupDirectory;
    this.db = new Database(paths.databasePath);
    this.configure();
    this.migrate();
    this.cachedIntegrity = this.db.pragma("quick_check", {
      simple: true,
    }) as string;
  }

  close(): void {
    this.db.close();
  }

  list(query = ""): DiaryEntry[] {
    const terms = splitSearchTerms(query);
    if (terms.length === 0) {
      const rows = this.db
        .prepare(
          `SELECT * FROM entries
           ORDER BY entry_date DESC, COALESCE(written_at, updated_at) DESC`,
        )
        .all() as EntryRow[];
      return this.attachTags(rows);
    }

    const { whereClause, params } = this.buildSearchWhere(terms);
    const rows = this.db
      .prepare(
        `SELECT e.*
         FROM entries e
         WHERE ${whereClause}
         ORDER BY e.entry_date DESC, COALESCE(e.written_at, e.updated_at) DESC`,
      )
      .all(...params) as EntryRow[];
    return this.attachTags(rows);
  }

  listSummaries(rawQuery: SummaryQuery = {}): DiaryEntrySummary[] {
    const options = summaryQuerySchema.parse(rawQuery);
    const conditions: string[] = [];
    const params: unknown[] = [];

    const kind = options.kind ?? "all";
    if (kind === "trash") {
      conditions.push("e.deleted_at IS NOT NULL");
    } else {
      conditions.push("e.deleted_at IS NULL");
    }

    if (kind === "today") {
      conditions.push("e.entry_date = ?");
      params.push(localTodayKey());
    } else if (kind === "favorites") {
      conditions.push("e.is_favorite = 1");
    } else if (kind === "date" && options.date) {
      conditions.push("e.entry_date = ?");
      params.push(options.date);
    } else if (kind === "tag" && options.tag) {
      conditions.push(
        `EXISTS (
          SELECT 1 FROM entry_tags et
          JOIN tags t ON t.id = et.tag_id
          WHERE et.entry_id = e.id AND t.name = ? COLLATE NOCASE
        )`,
      );
      params.push(options.tag);
    }

    if (options.year !== undefined) {
      conditions.push("substr(e.entry_date, 1, 4) = ?");
      params.push(String(options.year));
    }

    const terms = splitSearchTerms(options.q ?? "");
    const includeBodyForSnippet = terms.length > 0;
    if (terms.length > 0) {
      const search = this.buildSearchWhere(terms);
      conditions.push(search.whereClause);
      params.push(...search.params);
    }

    const whereSql =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    let orderSql =
      "ORDER BY e.entry_date DESC, COALESCE(e.written_at, e.updated_at) DESC";
    let selectCols = `e.id, e.entry_date, e.written_at, e.title, e.excerpt,
      e.char_count, e.is_favorite, e.created_at, e.updated_at,
      e.deleted_at, e.import_fingerprint`;
    if (includeBodyForSnippet) {
      selectCols += ", e.body_md";
    }

    let rows: SummaryRow[];
    if (
      options.sort === "relevance" &&
      terms.length === 1 &&
      [...terms[0]].length >= 3 &&
      this.supportsTrigram
    ) {
      const matchQuery = `"${terms[0].replaceAll('"', '""')}"`;
      rows = this.db
        .prepare(
          `SELECT ${selectCols}
           FROM entry_search s
           JOIN entries e ON e.id = s.entry_id
           ${whereSql ? `${whereSql} AND entry_search MATCH ?` : "WHERE entry_search MATCH ?"}
           ORDER BY s.rank, e.entry_date DESC`,
        )
        .all(...params, matchQuery) as SummaryRow[];
    } else {
      rows = this.db
        .prepare(`SELECT ${selectCols} FROM entries e ${whereSql} ${orderSql}`)
        .all(...params) as SummaryRow[];
    }

    const tagsByEntry = this.fetchTagsByEntryIds(rows.map((r) => r.id));
    return rows.map((row) => ({
      id: row.id,
      entryDate: row.entry_date,
      writtenAt: row.written_at,
      title: row.title,
      excerpt: row.excerpt,
      charCount: row.char_count,
      isFavorite: Boolean(row.is_favorite),
      tags: tagsByEntry.get(row.id) ?? [],
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      deletedAt: row.deleted_at,
      importFingerprint: row.import_fingerprint,
      matchSnippet: includeBodyForSnippet
        ? extractMatchSnippet(row.body_md ?? "", row.title, terms)
        : null,
    }));
  }

  listForExport(options: {
    entryId?: string;
    year?: number;
    startDate?: string | null;
    endDate?: string | null;
    order?: "asc" | "desc";
  } = {}): DiaryEntry[] {
    if (options.entryId) {
      return [this.getRequired(options.entryId)];
    }
    const conditions = ["deleted_at IS NULL"];
    const params: unknown[] = [];
    if (options.year !== undefined) {
      conditions.push("substr(entry_date, 1, 4) = ?");
      params.push(String(options.year));
    }
    if (options.startDate) {
      conditions.push("entry_date >= ?");
      params.push(options.startDate);
    }
    if (options.endDate) {
      conditions.push("entry_date <= ?");
      params.push(options.endDate);
    }
    if (
      options.startDate &&
      options.endDate &&
      options.startDate > options.endDate
    ) {
      throw new Error("INVALID_DATE_RANGE");
    }
    const direction = options.order === "desc" ? "DESC" : "ASC";
    const rows = this.db
      .prepare(
        `SELECT * FROM entries
         WHERE ${conditions.join(" AND ")}
         ORDER BY entry_date ${direction}, COALESCE(written_at, updated_at) ${direction}`,
      )
      .all(...params) as EntryRow[];
    return this.attachTags(rows);
  }

  getById(id: string): DiaryEntry {
    return this.getRequired(id);
  }

  getLibraryMeta(today = localTodayKey()): LibraryMeta {
    const countsRow = this.db
      .prepare(
        `SELECT
           SUM(CASE WHEN deleted_at IS NULL THEN 1 ELSE 0 END) AS all_count,
           SUM(CASE WHEN deleted_at IS NULL AND entry_date = ? THEN 1 ELSE 0 END) AS today_count,
           SUM(CASE WHEN deleted_at IS NULL AND is_favorite = 1 THEN 1 ELSE 0 END) AS fav_count,
           SUM(CASE WHEN deleted_at IS NOT NULL THEN 1 ELSE 0 END) AS trash_count,
           COALESCE(SUM(CASE WHEN deleted_at IS NULL THEN char_count ELSE 0 END), 0) AS total_chars
         FROM entries`,
      )
      .get(today) as {
      all_count: number | null;
      today_count: number | null;
      fav_count: number | null;
      trash_count: number | null;
      total_chars: number | null;
    };

    const tagRows = this.db
      .prepare(
        `SELECT t.name, COUNT(e.id) AS count
         FROM tags t
         JOIN entry_tags et ON et.tag_id = t.id
         JOIN entries e ON e.id = et.entry_id AND e.deleted_at IS NULL
         GROUP BY t.id
         ORDER BY count DESC, t.name COLLATE NOCASE ASC`,
      )
      .all() as Array<{ name: string; count: number }>;

    const dateRows = this.db
      .prepare(
        `SELECT DISTINCT entry_date
         FROM entries
         WHERE deleted_at IS NULL
         ORDER BY entry_date DESC`,
      )
      .all() as Array<{ entry_date: string }>;

    const yearRows = this.db
      .prepare(
        `SELECT DISTINCT CAST(substr(entry_date, 1, 4) AS INTEGER) AS year
         FROM entries
         WHERE deleted_at IS NULL
         ORDER BY year DESC`,
      )
      .all() as Array<{ year: number }>;

    return {
      counts: {
        all: countsRow.all_count ?? 0,
        today: countsRow.today_count ?? 0,
        favorites: countsRow.fav_count ?? 0,
        trash: countsRow.trash_count ?? 0,
      },
      totalCharacterCount: countsRow.total_chars ?? 0,
      tags: tagRows,
      entryDates: dateRows.map((row) => row.entry_date),
      availableYears: yearRows
        .map((row) => row.year)
        .filter((year) => Number.isFinite(year)),
    };
  }

  getOnThisDay(dateKey = localTodayKey()): OnThisDayItem[] {
    const currentYear = Number(dateKey.slice(0, 4));
    const monthDay = dateKey.slice(5); // MM-DD
    const rows = this.db
      .prepare(
        `SELECT id, entry_date, written_at, title, excerpt, char_count,
                is_favorite, created_at, updated_at, deleted_at,
                import_fingerprint
         FROM entries
         WHERE deleted_at IS NULL
           AND substr(entry_date, 6) = ?
           AND substr(entry_date, 1, 4) <> ?
         ORDER BY entry_date DESC`,
      )
      .all(monthDay, String(currentYear)) as SummaryRow[];

    const tagsByEntry = this.fetchTagsByEntryIds(rows.map((r) => r.id));
    return rows.map((row) => {
      const entryYear = Number(row.entry_date.slice(0, 4));
      return {
        yearsAgo: Math.max(0, currentYear - entryYear),
        entry: {
          id: row.id,
          entryDate: row.entry_date,
          writtenAt: row.written_at,
          title: row.title,
          excerpt: row.excerpt,
          charCount: row.char_count,
          isFavorite: Boolean(row.is_favorite),
          tags: tagsByEntry.get(row.id) ?? [],
          createdAt: row.created_at,
          updatedAt: row.updated_at,
          deletedAt: row.deleted_at,
          importFingerprint: row.import_fingerprint,
        },
      };
    });
  }

  getRandomEntry(excludeId?: string): DiaryEntrySummary | null {
    const row = (
      excludeId
        ? this.db
            .prepare(
              `SELECT id, entry_date, written_at, title, excerpt, char_count,
                      is_favorite, created_at, updated_at, deleted_at,
                      import_fingerprint
               FROM entries
               WHERE deleted_at IS NULL AND id <> ?
               ORDER BY RANDOM()
               LIMIT 1`,
            )
            .get(excludeId)
        : this.db
            .prepare(
              `SELECT id, entry_date, written_at, title, excerpt, char_count,
                      is_favorite, created_at, updated_at, deleted_at,
                      import_fingerprint
               FROM entries
               WHERE deleted_at IS NULL
               ORDER BY RANDOM()
               LIMIT 1`,
            )
            .get()
    ) as SummaryRow | undefined;

    if (!row) {
      return null;
    }
    const tagsByEntry = this.fetchTagsByEntryIds([row.id]);
    return {
      id: row.id,
      entryDate: row.entry_date,
      writtenAt: row.written_at,
      title: row.title,
      excerpt: row.excerpt,
      charCount: row.char_count,
      isFavorite: Boolean(row.is_favorite),
      tags: tagsByEntry.get(row.id) ?? [],
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      deletedAt: row.deleted_at,
      importFingerprint: row.import_fingerprint,
    };
  }

  create(rawEntry: DiaryEntry): DiaryEntry {
    const entry = diaryEntrySchema.parse(rawEntry);
    this.insertEntries([{ entry, source: null }], false);
    return this.getRequired(entry.id);
  }

  save(rawDraft: EntryDraft): DiaryEntry {
    const draft = normalizeDraftWrittenAt(entryDraftSchema.parse(rawDraft));
    const existing = this.getRequired(draft.id);
    const now = new Date().toISOString();
    const tags = normalizeTags(draft.tags);

    if (!existing.deletedAt) {
      this.assertEntryDateAvailable(draft.entryDate, draft.id);
    }

    const charCount = countDiaryBodyCharacters(draft.bodyMd);
    const excerpt = buildEntryExcerpt(draft.bodyMd);

    this.db.transaction(() => {
      if (
        existing.title !== draft.title ||
        existing.bodyMd !== draft.bodyMd
      ) {
        this.writeRevisionIfNeeded(existing, now, false);
      }

      const changed = this.db
        .prepare(
          `UPDATE entries
           SET entry_date = ?, written_at = ?, title = ?, body_md = ?,
               char_count = ?, excerpt = ?, is_favorite = ?,
               updated_at = ?
           WHERE id = ?`,
        )
        .run(
          draft.entryDate,
          draft.writtenAt,
          draft.title,
          draft.bodyMd,
          charCount,
          excerpt,
          draft.isFavorite ? 1 : 0,
          now,
          draft.id,
        );
      if (changed.changes !== 1) {
        throw new Error("ENTRY_NOT_FOUND");
      }
      this.replaceTags(draft.id, tags, now);
      this.cleanupOrphanTags();
      this.refreshSearchIndex(draft.id);
      this.trimRevisions(draft.id);
    })();

    return this.getRequired(draft.id);
  }

  listRevisions(entryId: string): EntryRevision[] {
    this.getRequired(entryId);
    const rows = this.db
      .prepare(
        `SELECT id, entry_id, title, body_md, saved_at
         FROM entry_revisions
         WHERE entry_id = ?
         ORDER BY saved_at DESC, id DESC`,
      )
      .all(entryId) as Array<{
      id: number;
      entry_id: string;
      title: string;
      body_md: string;
      saved_at: string;
    }>;
    return rows.map((row) => ({
      id: row.id,
      entryId: row.entry_id,
      title: row.title,
      bodyMd: row.body_md,
      savedAt: row.saved_at,
    }));
  }

  restoreRevision(entryId: string, revisionId: number): DiaryEntry {
    const existing = this.getRequired(entryId);
    const revision = this.db
      .prepare(
        `SELECT id, title, body_md
         FROM entry_revisions
         WHERE id = ? AND entry_id = ?`,
      )
      .get(revisionId, entryId) as
      | { id: number; title: string; body_md: string }
      | undefined;

    if (!revision) {
      throw new Error("REVISION_NOT_FOUND");
    }

    const now = new Date().toISOString();
    const writtenAt = writtenAtFromTrailingTimestamp(
      existing.entryDate,
      revision.body_md,
    );
    const charCount = countDiaryBodyCharacters(revision.body_md);
    const excerpt = buildEntryExcerpt(revision.body_md);

    this.db.transaction(() => {
      // Unconditionally preserve current state before rolling back
      if (
        existing.title !== revision.title ||
        existing.bodyMd !== revision.body_md
      ) {
        this.writeRevisionIfNeeded(existing, now, true);
      }

      this.db
        .prepare(
          `UPDATE entries
           SET title = ?, body_md = ?, written_at = ?, char_count = ?,
               excerpt = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(
          revision.title,
          revision.body_md,
          writtenAt,
          charCount,
          excerpt,
          now,
          entryId,
        );
      this.refreshSearchIndex(entryId);
      this.trimRevisions(entryId);
    })();

    return this.getRequired(entryId);
  }

  renameTag(oldName: string, newName: string): void {
    const cleanOld = oldName.trim();
    const cleanNew = newName.trim();
    if (!cleanOld || !cleanNew) {
      throw new Error("INVALID_TAG_NAME");
    }
    if (cleanOld === cleanNew) {
      return;
    }

    this.db.transaction(() => {
      const oldTag = this.db
        .prepare("SELECT id FROM tags WHERE name = ? COLLATE NOCASE")
        .get(cleanOld) as { id: number } | undefined;
      if (!oldTag) {
        throw new Error("TAG_NOT_FOUND");
      }

      const affectedEntries = (
        this.db
          .prepare("SELECT entry_id FROM entry_tags WHERE tag_id = ?")
          .all(oldTag.id) as Array<{ entry_id: string }>
      ).map((row) => row.entry_id);

      const existingTarget = this.db
        .prepare("SELECT id FROM tags WHERE name = ? COLLATE NOCASE")
        .get(cleanNew) as { id: number } | undefined;

      if (existingTarget && existingTarget.id !== oldTag.id) {
        this.db
          .prepare(
            "INSERT OR IGNORE INTO entry_tags(entry_id, tag_id) SELECT entry_id, ? FROM entry_tags WHERE tag_id = ?",
          )
          .run(existingTarget.id, oldTag.id);
        this.db.prepare("DELETE FROM tags WHERE id = ?").run(oldTag.id);
      } else {
        this.db
          .prepare("UPDATE tags SET name = ? WHERE id = ?")
          .run(cleanNew, oldTag.id);
      }

      for (const entryId of affectedEntries) {
        this.refreshSearchIndex(entryId);
      }
    })();
  }

  deleteTag(name: string): void {
    const clean = name.trim();
    if (!clean) {
      return;
    }
    this.db.transaction(() => {
      const tag = this.db
        .prepare("SELECT id FROM tags WHERE name = ? COLLATE NOCASE")
        .get(clean) as { id: number } | undefined;
      if (!tag) {
        return;
      }
      const affectedEntries = (
        this.db
          .prepare("SELECT entry_id FROM entry_tags WHERE tag_id = ?")
          .all(tag.id) as Array<{ entry_id: string }>
      ).map((row) => row.entry_id);

      this.db.prepare("DELETE FROM tags WHERE id = ?").run(tag.id);
      for (const entryId of affectedEntries) {
        this.refreshSearchIndex(entryId);
      }
    })();
  }

  getSettings(): AppSettings {
    const row = this.db
      .prepare("SELECT value_json FROM settings WHERE key = ?")
      .get("app_settings") as { value_json: string } | undefined;
    if (!row) {
      return { ...defaultAppSettings };
    }
    try {
      return appSettingsSchema.parse(JSON.parse(row.value_json));
    } catch {
      return { ...defaultAppSettings };
    }
  }

  updateSettings(partial: Partial<AppSettings>): AppSettings {
    const current = this.getSettings();
    const next = appSettingsSchema.parse({ ...current, ...partial });
    this.db
      .prepare(
        `INSERT INTO settings(key, value_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET
           value_json = excluded.value_json,
           updated_at = excluded.updated_at`,
      )
      .run("app_settings", JSON.stringify(next), new Date().toISOString());
    return next;
  }

  softDelete(id: string): void {
    this.updateDeletedAt(id, new Date().toISOString());
  }

  restore(id: string): void {
    const entry = this.getRequired(id);
    this.assertEntryDateAvailable(entry.entryDate, id);
    this.updateDeletedAt(id, null);
  }

  permanentlyDelete(id: string): void {
    this.db.transaction(() => {
      this.db.prepare("DELETE FROM entry_search WHERE entry_id = ?").run(id);
      const result = this.db
        .prepare("DELETE FROM entries WHERE id = ?")
        .run(id);
      if (result.changes !== 1) {
        throw new Error("ENTRY_NOT_FOUND");
      }
      this.cleanupOrphanTags();
    })();
  }

  importMany(rawItems: DiaryImportItem[]): {
    imported: number;
    skipped: number;
  } {
    const items = rawItems.map((item) => diaryImportItemSchema.parse(item));
    return this.insertEntries(items, true);
  }

  listImportRecords(): ImportRecord[] {
    return (
      this.db
        .prepare(
          `SELECT entry_id, source_path, source_sha256, source_modified_at,
                  source_size, imported_at
           FROM import_records
           ORDER BY imported_at, id`,
        )
        .all() as Array<{
        entry_id: string;
        source_path: string;
        source_sha256: string;
        source_modified_at: string | null;
        source_size: number;
        imported_at: string;
      }>
    ).map((row) => ({
      entryId: row.entry_id,
      sourcePath: row.source_path,
      sourceSha256: row.source_sha256,
      sourceModifiedAt: row.source_modified_at,
      sourceSize: row.source_size,
      importedAt: row.imported_at,
    }));
  }

  getStatistics(rawRange: DiaryStatisticsRange = {}): DiaryStatistics {
    const range = diaryStatisticsRangeSchema.parse(rawRange);
    const startDate = range.startDate ?? null;
    const endDate = range.endDate ?? null;
    if (startDate && endDate && startDate > endDate) {
      throw new Error("INVALID_DATE_RANGE");
    }

    const conditions = ["deleted_at IS NULL"];
    const params: string[] = [];
    if (startDate) {
      conditions.push("entry_date >= ?");
      params.push(startDate);
    }
    if (endDate) {
      conditions.push("entry_date <= ?");
      params.push(endDate);
    }

    const rows = this.db
      .prepare(
        `SELECT id, entry_date, written_at, char_count, body_md
         FROM entries
         WHERE ${conditions.join(" AND ")}
         ORDER BY entry_date ASC, COALESCE(written_at, updated_at) ASC`,
      )
      .all(...params) as StatisticsEntryRow[];

    const yearRows = this.db
      .prepare(
        `SELECT DISTINCT CAST(substr(entry_date, 1, 4) AS INTEGER) AS year
         FROM entries
         WHERE deleted_at IS NULL
         ORDER BY year DESC`,
      )
      .all() as Array<{ year: number }>;

    let totalCharacterCount = 0;
    const daysByDate = new Map<string, DailyDiaryStatistics>();
    const hourlyDistribution = Array.from({ length: 24 }, () => 0);

    for (const row of rows) {
      const characterCount =
        row.char_count > 0 || row.body_md.length === 0
          ? row.char_count
          : countDiaryBodyCharacters(row.body_md);
      totalCharacterCount += characterCount;

      const writtenAtMinutes = minutesFromWrittenAt(row.written_at);
      if (writtenAtMinutes !== null) {
        const hour = Math.floor(writtenAtMinutes / 60);
        if (hour >= 0 && hour < 24) {
          hourlyDistribution[hour] += 1;
        }
      }

      const existing = daysByDate.get(row.entry_date);
      if (existing) {
        existing.characterCount += characterCount;
        if (existing.writtenAtMinutes === null && writtenAtMinutes !== null) {
          existing.entryId = row.id;
          existing.writtenAt = row.written_at;
          existing.writtenAtMinutes = writtenAtMinutes;
        }
        continue;
      }

      daysByDate.set(row.entry_date, {
        date: row.entry_date,
        entryId: row.id,
        characterCount,
        writtenAt: row.written_at,
        writtenAtMinutes,
      });
    }

    const days = [...daysByDate.values()];
    const activeDayCount = days.length;
    const maxCharacterDay = days.reduce<DailyDiaryStatistics | null>(
      (maxDay, day) =>
        !maxDay || day.characterCount > maxDay.characterCount ? day : maxDay,
      null,
    );
    const { currentStreak, longestStreak } = calculateStreaks(
      days.map((d) => d.date),
    );

    return {
      startDate: startDate ?? days[0]?.date ?? null,
      endDate: endDate ?? days.at(-1)?.date ?? null,
      entryCount: rows.length,
      activeDayCount,
      totalCharacterCount,
      averageCharactersPerEntry:
        rows.length > 0 ? totalCharacterCount / rows.length : 0,
      averageCharactersPerActiveDay:
        activeDayCount > 0 ? totalCharacterCount / activeDayCount : 0,
      maxCharacterDay,
      currentStreak,
      longestStreak,
      availableYears: yearRows
        .map((row) => row.year)
        .filter((year) => Number.isFinite(year)),
      hourlyDistribution,
      days,
    };
  }

  getStorageInfo(): StorageInfo {
    const entryCount = (
      this.db.prepare("SELECT COUNT(*) AS count FROM entries").get() as {
        count: number;
      }
    ).count;
    const journalMode = (
      this.db.pragma("journal_mode", { simple: true }) as string
    ).toUpperCase();
    return {
      databasePath: this.databasePath,
      backupDirectory: this.backupDirectory,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      entryCount,
      journalMode,
    };
  }

  integrityCheck(force = false): string {
    if (!force && this.cachedIntegrity === "ok") {
      this.db.prepare("SELECT 1").get();
      return this.cachedIntegrity;
    }
    const result = this.db.pragma("integrity_check", {
      simple: true,
    }) as string;
    this.cachedIntegrity = result;
    return result;
  }

  listBackups(): BackupInfo[] {
    if (!fs.existsSync(this.backupDirectory)) {
      return [];
    }
    const entries = fs.readdirSync(this.backupDirectory, {
      withFileTypes: true,
    });
    const backups: BackupInfo[] = [];

    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.toLocaleLowerCase().endsWith(".db")) {
        continue;
      }
      const fullPath = path.join(this.backupDirectory, entry.name);
      try {
        const stat = fs.statSync(fullPath);
        backups.push({
          fileName: entry.name,
          path: fullPath,
          sizeBytes: stat.size,
          createdAt: stat.mtime.toISOString(),
          reason: parseBackupReason(entry.name),
        });
      } catch {
        // skip unreadable entries
      }
    }

    return backups.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async exportStandaloneCopy(finalPath: string): Promise<string> {
    const resolvedTarget = path.resolve(finalPath);
    fs.mkdirSync(path.dirname(resolvedTarget), { recursive: true });
    this.db.pragma("wal_checkpoint(PASSIVE)");
    const temporaryPath = `${resolvedTarget}.${process.pid}.tmp`;
    try {
      await this.db.backup(temporaryPath);

      const backupDb = new Database(temporaryPath);
      try {
        // Convert snapshot from WAL to standalone single-file DELETE mode so
        // read-only inspection never leaves -shm/-wal sidecars behind.
        backupDb.pragma("journal_mode = DELETE");
        const result = backupDb.pragma("integrity_check", {
          simple: true,
        }) as string;
        if (result !== "ok") {
          throw new Error(`BACKUP_INTEGRITY_FAILED: ${result}`);
        }
      } finally {
        backupDb.close();
      }
      removeSqliteSidecars(temporaryPath);
      fs.renameSync(temporaryPath, resolvedTarget);
      return resolvedTarget;
    } catch (error) {
      safeUnlink(temporaryPath);
      removeSqliteSidecars(temporaryPath);
      throw error;
    }
  }

  async createBackup(reason = "manual"): Promise<string> {
    fs.mkdirSync(this.backupDirectory, { recursive: true });
    const timestamp = new Date()
      .toISOString()
      .replaceAll(":", "-")
      .replace(".", "-");
    const safeReason = reason.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 32);
    const finalPath = path.join(
      this.backupDirectory,
      `mori-${timestamp}-${safeReason}.db`,
    );
    return this.exportStandaloneCopy(finalPath);
  }

  async ensureDailyBackup(
    retentionDays = 14,
  ): Promise<{ createdPath: string | null; pruned: number }> {
    this.cleanupStaleBackupTempFiles();
    if (this.getStorageInfo().entryCount === 0) {
      return { createdPath: null, pruned: 0 };
    }

    const today = localTodayKey();
    const backups = this.listBackups();
    const hasTodayAutoBackup = backups.some(
      (b) =>
        b.fileName.endsWith("-auto-daily.db") &&
        localDateKeyFromIso(b.createdAt) === today,
    );

    let createdPath: string | null = null;
    if (!hasTodayAutoBackup) {
      const dbMtime = fs.existsSync(this.databasePath)
        ? fs.statSync(this.databasePath).mtimeMs
        : Date.now();
      const latestBackupMtime = backups[0]
        ? Date.parse(backups[0].createdAt)
        : 0;
      if (backups.length === 0 || dbMtime > latestBackupMtime) {
        createdPath = await this.createBackup("auto-daily");
      }
    }

    const pruned = this.pruneAutoBackups(retentionDays);
    return { createdPath, pruned };
  }

  pruneAutoBackups(retentionDays = 14): number {
    const autoBackups = this.listBackups().filter((b) =>
      b.fileName.endsWith("-auto-daily.db"),
    );
    if (autoBackups.length <= retentionDays) {
      return 0;
    }

    const keptMonthly = new Set<string>();
    let pruned = 0;

    for (let index = 0; index < autoBackups.length; index += 1) {
      const backup = autoBackups[index];
      if (index < retentionDays) {
        continue;
      }
      const monthKey = localDateKeyFromIso(backup.createdAt).slice(0, 7);
      if (!keptMonthly.has(monthKey)) {
        keptMonthly.add(monthKey);
        continue;
      }
      try {
        fs.unlinkSync(backup.path);
        pruned += 1;
      } catch {
        // ignore delete failures
      }
    }

    return pruned;
  }

  private cleanupStaleBackupTempFiles(): void {
    if (!fs.existsSync(this.backupDirectory)) {
      return;
    }
    const cutoff = Date.now() - 60_000;
    for (const entry of fs.readdirSync(this.backupDirectory, {
      withFileTypes: true,
    })) {
      if (!entry.isFile()) {
        continue;
      }
      if (!/\.tmp(?:-(?:wal|shm))?$/i.test(entry.name)) {
        continue;
      }
      const fullPath = path.join(this.backupDirectory, entry.name);
      try {
        const stat = fs.statSync(fullPath);
        if (stat.mtimeMs < cutoff || /\.tmp-(?:wal|shm)$/i.test(entry.name)) {
          fs.unlinkSync(fullPath);
        }
      } catch {
        // ignore locked files
      }
    }
  }

  private configure(): void {
    this.db.pragma("foreign_keys = ON");
    this.db.pragma("journal_mode = WAL");
    this.db.pragma("synchronous = FULL");
    this.db.pragma("busy_timeout = 5000");
    this.db.pragma("wal_autocheckpoint = 1000");
  }

  private migrate(): void {
    this.db.exec(schemaSql);
    try {
      this.db.exec(`
        CREATE VIRTUAL TABLE IF NOT EXISTS entry_search USING fts5(
          entry_id UNINDEXED,
          title,
          body_md,
          tags,
          tokenize = 'trigram'
        );
      `);
      const ftsDef = this.db
        .prepare("SELECT sql FROM sqlite_master WHERE name = 'entry_search'")
        .get() as { sql?: string } | undefined;
      this.supportsTrigram = Boolean(ftsDef?.sql?.includes("trigram"));
    } catch {
      this.db.exec(`
        CREATE VIRTUAL TABLE IF NOT EXISTS entry_search USING fts5(
          entry_id UNINDEXED,
          title,
          body_md,
          tags
        );
      `);
      this.supportsTrigram = false;
    }

    const recordMigration = this.db.prepare(
      `INSERT OR IGNORE INTO schema_migrations(version, applied_at)
       VALUES (?, ?)`,
    );
    const now = new Date().toISOString();
    recordMigration.run(1, now);
    recordMigration.run(2, now);

    const hasTimestampRepair = Boolean(
      this.db
        .prepare("SELECT 1 FROM schema_migrations WHERE version = 3")
        .get(),
    );
    if (!hasTimestampRepair) {
      const importedEntries = this.db
        .prepare(
          `SELECT id, written_at, body_md
           FROM entries
           WHERE import_fingerprint IS NOT NULL
             AND written_at IS NOT NULL`,
        )
        .all() as Array<{
        id: string;
        written_at: string;
        body_md: string;
      }>;
      const repairs = importedEntries.flatMap((entry) => {
        const time = entry.written_at.match(/T(\d{2}:\d{2}:\d{2})/)?.[1];
        if (!time || entry.body_md.trimEnd().endsWith(`[${time}]`)) {
          return [];
        }
        return [{ ...entry, timestamp: `[${time}]` }];
      });

      if (repairs.length > 0) {
        this.createMigrationBackup("before-v3-timestamp-repair");
      }
      this.db.transaction(() => {
        const updateBody = this.db.prepare(
          "UPDATE entries SET body_md = ? WHERE id = ?",
        );
        for (const entry of repairs) {
          const separator =
            entry.body_md.length === 0 || entry.body_md.endsWith("\n")
              ? ""
              : "\n";
          updateBody.run(
            `${entry.body_md}${separator}${entry.timestamp}`,
            entry.id,
          );
          this.refreshSearchIndex(entry.id);
        }
        recordMigration.run(3, now);
      })();
    }

    // Schema v4: precomputed char_count & excerpt, drop duplicate fingerprint index, enforce unique active date
    const hasV4 = Boolean(
      this.db
        .prepare("SELECT 1 FROM schema_migrations WHERE version = 4")
        .get(),
    );
    if (!hasV4) {
      const existingCount = (
        this.db.prepare("SELECT COUNT(*) AS count FROM entries").get() as {
          count: number;
        }
      ).count;
      if (existingCount > 0) {
        this.createMigrationBackup("before-v4-schema-upgrade");
      }

      const columns = new Set(
        (
          this.db.prepare("PRAGMA table_info(entries)").all() as Array<{
            name: string;
          }>
        ).map((col) => col.name),
      );
      if (!columns.has("char_count")) {
        this.db.exec(
          "ALTER TABLE entries ADD COLUMN char_count INTEGER NOT NULL DEFAULT 0",
        );
      }
      if (!columns.has("excerpt")) {
        this.db.exec(
          "ALTER TABLE entries ADD COLUMN excerpt TEXT NOT NULL DEFAULT ''",
        );
      }

      this.db.transaction(() => {
        const allEntries = this.db
          .prepare("SELECT id, body_md FROM entries")
          .all() as Array<{ id: string; body_md: string }>;
        const updateDerived = this.db.prepare(
          "UPDATE entries SET char_count = ?, excerpt = ? WHERE id = ?",
        );
        for (const row of allEntries) {
          updateDerived.run(
            countDiaryBodyCharacters(row.body_md),
            buildEntryExcerpt(row.body_md),
            row.id,
          );
        }

        this.db.exec("DROP INDEX IF EXISTS idx_entries_import_fingerprint");

        const dupDates = (
          this.db
            .prepare(
              `SELECT COUNT(*) AS count FROM (
                SELECT entry_date FROM entries
                WHERE deleted_at IS NULL
                GROUP BY entry_date HAVING COUNT(*) > 1
              )`,
            )
            .get() as { count: number }
        ).count;
        if (dupDates === 0) {
          this.db.exec(
            `CREATE UNIQUE INDEX IF NOT EXISTS idx_entries_active_date
             ON entries(entry_date) WHERE deleted_at IS NULL`,
          );
        }

        recordMigration.run(4, now);
      })();
    } else {
      // Ensure partial unique index exists on fresh v4 databases too
      const dupDates = (
        this.db
          .prepare(
            `SELECT COUNT(*) AS count FROM (
              SELECT entry_date FROM entries
              WHERE deleted_at IS NULL
              GROUP BY entry_date HAVING COUNT(*) > 1
            )`,
          )
          .get() as { count: number }
      ).count;
      if (dupDates === 0) {
        this.db.exec(
          `CREATE UNIQUE INDEX IF NOT EXISTS idx_entries_active_date
           ON entries(entry_date) WHERE deleted_at IS NULL`,
        );
      }
    }

    this.rebuildSearchIndexIfNeeded();
  }

  private createMigrationBackup(reason: string): string {
    const timestamp = new Date()
      .toISOString()
      .replaceAll(":", "-")
      .replace(".", "-");
    const finalPath = path.join(
      this.backupDirectory,
      `mori-${timestamp}-${reason}.db`,
    );
    const temporaryPath = `${finalPath}.${process.pid}.tmp`;
    const escapedPath = temporaryPath.replaceAll("'", "''");
    try {
      this.db.exec(`VACUUM INTO '${escapedPath}'`);

      const backupDb = new Database(temporaryPath);
      try {
        backupDb.pragma("journal_mode = DELETE");
        const result = backupDb.pragma("integrity_check", {
          simple: true,
        }) as string;
        if (result !== "ok") {
          throw new Error(`MIGRATION_BACKUP_INTEGRITY_FAILED: ${result}`);
        }
      } finally {
        backupDb.close();
      }
      removeSqliteSidecars(temporaryPath);
      fs.renameSync(temporaryPath, finalPath);
      return finalPath;
    } catch (error) {
      safeUnlink(temporaryPath);
      removeSqliteSidecars(temporaryPath);
      throw error;
    }
  }

  private buildSearchWhere(terms: string[]): {
    whereClause: string;
    params: string[];
  } {
    const clauses: string[] = [];
    const params: string[] = [];

    for (const term of terms) {
      if ([...term].length >= 3 && this.supportsTrigram) {
        clauses.push(
          "e.id IN (SELECT entry_id FROM entry_search WHERE entry_search MATCH ?)",
        );
        params.push(`"${term.replaceAll('"', '""')}"`);
      } else {
        const pattern = `%${escapeLikePattern(term)}%`;
        clauses.push(
          `(e.title LIKE ? ESCAPE '\\'
            OR e.body_md LIKE ? ESCAPE '\\'
            OR EXISTS (
              SELECT 1 FROM entry_tags et
              JOIN tags t ON t.id = et.tag_id
              WHERE et.entry_id = e.id AND t.name LIKE ? ESCAPE '\\'
            ))`,
        );
        params.push(pattern, pattern, pattern);
      }
    }

    return {
      whereClause: clauses.join(" AND "),
      params,
    };
  }

  private insertEntries(
    items: DiaryImportItem[],
    skipDuplicates: boolean,
  ): { imported: number; skipped: number } {
    return this.db.transaction(() =>
      this.insertEntriesInCurrentTransaction(items, skipDuplicates),
    )();
  }

  private insertEntriesInCurrentTransaction(
    items: DiaryImportItem[],
    skipDuplicates: boolean,
  ): { imported: number; skipped: number } {
    let imported = 0;
    let skipped = 0;
    const insert = this.db.prepare(
      `${skipDuplicates ? "INSERT OR IGNORE" : "INSERT"} INTO entries(
        id, entry_date, written_at, title, body_md, char_count, excerpt,
        mood, is_favorite, created_at, updated_at, deleted_at,
        import_fingerprint
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    const insertImportRecord = this.db.prepare(
      `INSERT INTO import_records(
        entry_id, source_path, source_sha256, source_modified_at,
        source_size, imported_at
      ) VALUES (?, ?, ?, ?, ?, ?)`,
    );

    for (const { entry, source } of items) {
      if (
        !entry.deletedAt &&
        this.hasActiveEntryDate(entry.entryDate, entry.id)
      ) {
        if (skipDuplicates) {
          skipped += 1;
          continue;
        }
        throw new Error("ENTRY_DATE_EXISTS");
      }

      const charCount = countDiaryBodyCharacters(entry.bodyMd);
      const excerpt = buildEntryExcerpt(entry.bodyMd);

      const result = insert.run(
        entry.id,
        entry.entryDate,
        entry.writtenAt,
        entry.title,
        entry.bodyMd,
        charCount,
        excerpt,
        null,
        entry.isFavorite ? 1 : 0,
        entry.createdAt,
        entry.updatedAt,
        entry.deletedAt,
        entry.importFingerprint,
      );
      if (result.changes === 0) {
        skipped += 1;
        continue;
      }
      imported += 1;
      this.replaceTags(
        entry.id,
        normalizeTags(entry.tags),
        entry.createdAt,
      );
      this.refreshSearchIndex(entry.id);
      if (source) {
        if (!entry.importFingerprint) {
          throw new Error("IMPORT_FINGERPRINT_REQUIRED");
        }
        insertImportRecord.run(
          entry.id,
          source.relativePath,
          entry.importFingerprint,
          source.modifiedAt,
          source.byteLength,
          new Date().toISOString(),
        );
      }
    }
    return { imported, skipped };
  }

  private assertEntryDateAvailable(entryDate: string, currentId: string): void {
    if (this.hasActiveEntryDate(entryDate, currentId)) {
      throw new Error("ENTRY_DATE_EXISTS");
    }
  }

  private hasActiveEntryDate(entryDate: string, currentId: string): boolean {
    return Boolean(
      this.db
        .prepare(
          `SELECT 1
           FROM entries
           WHERE entry_date = ?
             AND deleted_at IS NULL
             AND id <> ?
           LIMIT 1`,
        )
        .get(entryDate, currentId),
    );
  }

  private replaceTags(entryId: string, tags: string[], now: string): void {
    this.db.prepare("DELETE FROM entry_tags WHERE entry_id = ?").run(entryId);
    const insertTag = this.db.prepare(
      "INSERT OR IGNORE INTO tags(name, created_at) VALUES (?, ?)",
    );
    const findTag = this.db.prepare(
      "SELECT id FROM tags WHERE name = ? COLLATE NOCASE",
    );
    const linkTag = this.db.prepare(
      "INSERT INTO entry_tags(entry_id, tag_id) VALUES (?, ?)",
    );

    for (const tag of tags) {
      insertTag.run(tag, now);
      const row = findTag.get(tag) as { id: number };
      linkTag.run(entryId, row.id);
    }
  }

  private cleanupOrphanTags(): void {
    this.db
      .prepare(
        `DELETE FROM tags
         WHERE id NOT IN (SELECT DISTINCT tag_id FROM entry_tags)`,
      )
      .run();
  }

  private refreshSearchIndex(entryId: string): void {
    const entry = this.db
      .prepare("SELECT title, body_md FROM entries WHERE id = ?")
      .get(entryId) as { title: string; body_md: string } | undefined;
    this.db.prepare("DELETE FROM entry_search WHERE entry_id = ?").run(entryId);
    if (!entry) {
      return;
    }
    const tags = (
      this.db
        .prepare(
          `SELECT t.name
           FROM tags t
           JOIN entry_tags et ON et.tag_id = t.id
           WHERE et.entry_id = ?
           ORDER BY t.name COLLATE NOCASE`,
        )
        .all(entryId) as Array<{ name: string }>
    )
      .map((row) => row.name)
      .join(" ");
    this.db
      .prepare(
        "INSERT INTO entry_search(entry_id, title, body_md, tags) VALUES (?, ?, ?, ?)",
      )
      .run(entryId, entry.title, entry.body_md, tags);
  }

  private rebuildSearchIndexIfNeeded(): void {
    const indexed = (
      this.db.prepare("SELECT COUNT(*) AS count FROM entry_search").get() as {
        count: number;
      }
    ).count;
    const entries = (
      this.db.prepare("SELECT COUNT(*) AS count FROM entries").get() as {
        count: number;
      }
    ).count;
    if (indexed === entries) {
      return;
    }
    this.db.transaction(() => {
      this.db.prepare("DELETE FROM entry_search").run();
      const ids = this.db.prepare("SELECT id FROM entries").all() as Array<{
        id: string;
      }>;
      for (const { id } of ids) {
        this.refreshSearchIndex(id);
      }
    })();
  }

  private fetchTagsByEntryIds(entryIds: string[]): Map<string, string[]> {
    const tagsByEntry = new Map<string, string[]>();
    if (entryIds.length === 0) {
      return tagsByEntry;
    }

    if (entryIds.length > TAG_QUERY_CHUNK_SIZE * 2) {
      // Faster & zero parameter-limit risk when loading large lists
      const wanted = new Set(entryIds);
      const tagRows = this.db
        .prepare(
          `SELECT et.entry_id, t.name
           FROM entry_tags et
           JOIN tags t ON t.id = et.tag_id
           ORDER BY t.name COLLATE NOCASE`,
        )
        .all() as Array<{ entry_id: string; name: string }>;
      for (const row of tagRows) {
        if (!wanted.has(row.entry_id)) {
          continue;
        }
        const tags = tagsByEntry.get(row.entry_id) ?? [];
        tags.push(row.name);
        tagsByEntry.set(row.entry_id, tags);
      }
      return tagsByEntry;
    }

    for (let offset = 0; offset < entryIds.length; offset += TAG_QUERY_CHUNK_SIZE) {
      const chunk = entryIds.slice(offset, offset + TAG_QUERY_CHUNK_SIZE);
      const placeholders = chunk.map(() => "?").join(",");
      const tagRows = this.db
        .prepare(
          `SELECT et.entry_id, t.name
           FROM entry_tags et
           JOIN tags t ON t.id = et.tag_id
           WHERE et.entry_id IN (${placeholders})
           ORDER BY t.name COLLATE NOCASE`,
        )
        .all(...chunk) as Array<{ entry_id: string; name: string }>;
      for (const row of tagRows) {
        const tags = tagsByEntry.get(row.entry_id) ?? [];
        tags.push(row.name);
        tagsByEntry.set(row.entry_id, tags);
      }
    }
    return tagsByEntry;
  }

  private attachTags(rows: EntryRow[]): DiaryEntry[] {
    const tagsByEntry = this.fetchTagsByEntryIds(rows.map((r) => r.id));
    return rows.map((row) => ({
      id: row.id,
      entryDate: row.entry_date,
      writtenAt: row.written_at,
      title: row.title,
      bodyMd: row.body_md,
      isFavorite: Boolean(row.is_favorite),
      tags: tagsByEntry.get(row.id) ?? [],
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      deletedAt: row.deleted_at,
      importFingerprint: row.import_fingerprint,
    }));
  }

  private getRequired(id: string): DiaryEntry {
    const row = this.db
      .prepare("SELECT * FROM entries WHERE id = ?")
      .get(id) as EntryRow | undefined;
    if (!row) {
      throw new Error("ENTRY_NOT_FOUND");
    }
    return this.attachTags([row])[0];
  }

  private updateDeletedAt(id: string, deletedAt: string | null): void {
    const result = this.db
      .prepare(
        "UPDATE entries SET deleted_at = ?, updated_at = ? WHERE id = ?",
      )
      .run(deletedAt, new Date().toISOString(), id);
    if (result.changes !== 1) {
      throw new Error("ENTRY_NOT_FOUND");
    }
  }

  private writeRevisionIfNeeded(
    entry: DiaryEntry,
    now: string,
    force: boolean,
  ): void {
    if (!force) {
      const latest = this.db
        .prepare(
          `SELECT saved_at
           FROM entry_revisions
           WHERE entry_id = ?
           ORDER BY saved_at DESC
           LIMIT 1`,
        )
        .get(entry.id) as { saved_at: string } | undefined;
      if (
        latest &&
        Date.parse(now) - Date.parse(latest.saved_at) < 5 * 60 * 1000
      ) {
        return;
      }
    }
    this.db
      .prepare(
        `INSERT INTO entry_revisions(entry_id, title, body_md, saved_at)
         VALUES (?, ?, ?, ?)`,
      )
      .run(entry.id, entry.title, entry.bodyMd, now);
  }

  private trimRevisions(entryId: string): void {
    this.db
      .prepare(
        `DELETE FROM entry_revisions
         WHERE entry_id = ?
           AND id NOT IN (
             SELECT id FROM entry_revisions
             WHERE entry_id = ?
             ORDER BY saved_at DESC, id DESC
             LIMIT 50
           )`,
      )
      .run(entryId, entryId);
  }
}

function safeUnlink(filePath: string): void {
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // ignore cleanup error
  }
}

function removeSqliteSidecars(databasePath: string): void {
  safeUnlink(`${databasePath}-wal`);
  safeUnlink(`${databasePath}-shm`);
}

function normalizeTags(tags: string[]): string[] {
  return [...new Set(tags.map((tag) => tag.trim()).filter(Boolean))].slice(
    0,
    12,
  );
}

function normalizeDraftWrittenAt(draft: EntryDraft): EntryDraft {
  return {
    ...draft,
    writtenAt: writtenAtFromTrailingTimestamp(draft.entryDate, draft.bodyMd),
  };
}

function minutesFromWrittenAt(writtenAt: string | null): number | null {
  const match = writtenAt?.match(/T(\d{2}):(\d{2})/);
  if (!match) {
    return null;
  }
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (
    !Number.isInteger(hours) ||
    !Number.isInteger(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return null;
  }
  return hours * 60 + minutes;
}

function splitSearchTerms(query: string): string[] {
  return query
    .trim()
    .split(/\s+/)
    .map((term) => term.trim())
    .filter(Boolean)
    .slice(0, 8);
}

function escapeLikePattern(value: string): string {
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll("%", "\\%")
    .replaceAll("_", "\\_");
}

function extractMatchSnippet(
  bodyMd: string,
  title: string,
  terms: string[],
): string | null {
  const cleanBody = bodyMd.replace(/\s+/g, " ").trim();
  const lowerBody = cleanBody.toLocaleLowerCase();
  for (const term of terms) {
    const idx = lowerBody.indexOf(term.toLocaleLowerCase());
    if (idx >= 0) {
      const start = Math.max(0, idx - 32);
      const end = Math.min(cleanBody.length, idx + term.length + 68);
      const prefix = start > 0 ? "…" : "";
      const suffix = end < cleanBody.length ? "…" : "";
      return `${prefix}${cleanBody.slice(start, end)}${suffix}`;
    }
  }
  const lowerTitle = title.toLocaleLowerCase();
  for (const term of terms) {
    if (lowerTitle.includes(term.toLocaleLowerCase())) {
      return buildEntryExcerpt(bodyMd, 95) || null;
    }
  }
  return null;
}

function localTodayKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function localDateKeyFromIso(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso.slice(0, 10);
  }
  return localTodayKey(parsed);
}

function parseBackupReason(fileName: string): string {
  const match = fileName.match(
    /^mori-\d{4}-\d{2}-\d{2}(?:T[\d-]+Z)?-(.+)\.db$/i,
  );
  return match?.[1] ?? "snapshot";
}

function calculateStreaks(sortedDateKeys: string[]): {
  currentStreak: number;
  longestStreak: number;
} {
  if (sortedDateKeys.length === 0) {
    return { currentStreak: 0, longestStreak: 0 };
  }

  const dayNumbers = sortedDateKeys.map(dateKeyToDayNumber);
  let longest = 1;
  let running = 1;
  for (let i = 1; i < dayNumbers.length; i += 1) {
    if (dayNumbers[i] === dayNumbers[i - 1] + 1) {
      running += 1;
      if (running > longest) {
        longest = running;
      }
    } else if (dayNumbers[i] !== dayNumbers[i - 1]) {
      running = 1;
    }
  }

  const todayNum = dateKeyToDayNumber(localTodayKey());
  const latestNum = dayNumbers[dayNumbers.length - 1];
  let current = 0;
  if (latestNum >= todayNum - 1) {
    current = 1;
    for (let i = dayNumbers.length - 2; i >= 0; i -= 1) {
      if (dayNumbers[i] === dayNumbers[i + 1] - 1) {
        current += 1;
      } else {
        break;
      }
    }
  }

  return { currentStreak: current, longestStreak: longest };
}

function dateKeyToDayNumber(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  return Math.floor(Date.UTC(y, (m || 1) - 1, d || 1) / 86_400_000);
}
