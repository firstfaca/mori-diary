import { z } from "zod";
import type {
  AppSettings,
  BackupInfo,
  DiaryEntry,
  DiaryEntrySummary,
  DiaryImportItem,
  DiaryRepository,
  DiaryStatistics,
  DiaryStatisticsRange,
  EntryDraft,
  EntryRevision,
  LibraryMeta,
  OnThisDayItem,
  PdfExportRequest,
  StorageInfo,
  SummaryQuery,
  UpdateStatus,
} from "../domain/diary";
import {
  appSettingsSchema,
  backupInfoSchema,
  diaryEntrySchema,
  diaryEntrySummarySchema,
  diaryImportBatchSchema,
  diaryStatisticsRangeSchema,
  diaryStatisticsSchema,
  entryDraftSchema,
  entryRevisionSchema,
  libraryMetaSchema,
  onThisDayItemSchema,
  pdfExportRequestSchema,
} from "../domain/diary";

const entriesResponseSchema = z.object({
  entries: z.array(diaryEntrySchema),
});
const summariesResponseSchema = z.object({
  entries: z.array(diaryEntrySummarySchema),
});
const entryResponseSchema = z.object({
  entry: diaryEntrySchema,
});
const randomEntryResponseSchema = z.object({
  entry: diaryEntrySummarySchema.nullable(),
});
const metaResponseSchema = z.object({
  meta: libraryMetaSchema,
});
const onThisDayResponseSchema = z.object({
  items: z.array(onThisDayItemSchema),
});
const revisionsResponseSchema = z.object({
  revisions: z.array(entryRevisionSchema),
});
const settingsResponseSchema = z.object({
  settings: appSettingsSchema,
});
const importResponseSchema = z.object({
  imported: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
});
const backupResponseSchema = z.object({
  backupPath: z.string(),
});
const backupsListResponseSchema = z.object({
  backups: z.array(backupInfoSchema),
});
const storageInfoSchema = z.object({
  databasePath: z.string(),
  backupDirectory: z.string(),
  schemaVersion: z.number().int(),
  entryCount: z.number().int().nonnegative(),
  journalMode: z.string(),
  isDefaultDatabase: z.boolean().optional(),
});
const healthResponseSchema = z.object({
  status: z.literal("ok"),
  integrity: z.string(),
  isDesktop: z.boolean().optional(),
  storage: storageInfoSchema,
});
const statisticsResponseSchema = z.object({
  statistics: diaryStatisticsSchema,
});
const databaseOpenResponseSchema = z.union([
  z.object({
    cancelled: z.literal(true),
  }),
  z.object({
    cancelled: z.literal(false),
    integrity: z.string(),
    storage: storageInfoSchema,
  }),
]);
const restoreBackupResponseSchema = z.object({
  ok: z.literal(true),
  safetyBackupPath: z.string(),
  integrity: z.string(),
  storage: storageInfoSchema,
});
const exportSingleResponseSchema = z.object({
  fileName: z.string(),
  content: z.string(),
  mimeType: z.string(),
});
const exportDirectoryResponseSchema = z.object({
  cancelled: z.boolean(),
  exportedCount: z.number().int().nonnegative().optional(),
  outputDirectory: z.string().optional(),
});
const exportPdfResponseSchema = z.object({
  cancelled: z.boolean(),
  exportedCount: z.number().int().nonnegative().optional(),
  filePath: z.string().optional(),
  html: z.string().optional(),
});
const openFolderResponseSchema = z.object({
  opened: z.boolean(),
  directory: z.string(),
});
const changeDataDirectoryResponseSchema = z.object({
  cancelled: z.boolean(),
  migrated: z.boolean().optional(),
  dataRoot: z.string().optional(),
  copiedBackups: z.number().int().nonnegative().optional(),
  integrity: z.string().optional(),
  storage: storageInfoSchema.optional(),
});
const updateStatusSchema = z.object({
  currentVersion: z.string(),
  edition: z.enum(["installer", "portable", "web"]),
  state: z.enum([
    "idle",
    "checking",
    "available",
    "up-to-date",
    "downloading",
    "downloaded",
    "error",
  ]),
  latestVersion: z.string().nullable(),
  releaseUrl: z.string().nullable(),
  publishedAt: z.string().nullable(),
  downloadPercent: z.number().nullable(),
  downloadedFilePath: z.string().nullable(),
  error: z.string().nullable(),
  lastCheckedAt: z.string().nullable(),
});
const updateResponseSchema = z.object({
  update: updateStatusSchema,
});
const installUpdateResponseSchema = z.object({
  started: z.boolean(),
  action: z.enum(["installer", "reveal", "releases"]),
});
const openReleasesResponseSchema = z.object({
  opened: z.boolean(),
  url: z.string(),
});

export interface ChangeDataDirectoryResponse {
  cancelled: boolean;
  migrated?: boolean;
  dataRoot?: string;
  copiedBackups?: number;
  info?: RuntimeStorageInfo;
}

export interface RuntimeStorageInfo extends StorageInfo {
  integrity: string;
  isDesktop?: boolean;
}

export interface PdfExportResponse {
  cancelled: boolean;
  exportedCount?: number;
  filePath?: string;
  html?: string;
}

export interface AppRepository extends DiaryRepository {
  listSummaries(query?: SummaryQuery): Promise<DiaryEntrySummary[]>;
  getById(id: string): Promise<DiaryEntry>;
  getLibraryMeta(today?: string): Promise<LibraryMeta>;
  getOnThisDay(date?: string): Promise<OnThisDayItem[]>;
  getRandomEntry(excludeId?: string): Promise<DiaryEntrySummary | null>;
  listRevisions(entryId: string): Promise<EntryRevision[]>;
  restoreRevision(entryId: string, revisionId: number): Promise<DiaryEntry>;
  renameTag(oldName: string, newName: string): Promise<void>;
  deleteTag(name: string): Promise<void>;
  getSettings(): Promise<AppSettings>;
  updateSettings(partial: Partial<AppSettings>): Promise<AppSettings>;
  listBackups(): Promise<BackupInfo[]>;
  restoreFromBackup?(
    fileName: string,
  ): Promise<{ info: RuntimeStorageInfo; safetyBackupPath: string }>;
  exportSingleEntry(
    id: string,
    format: "md" | "txt",
  ): Promise<{ fileName: string; content: string; mimeType: string }>;
  exportDirectory?(
    format: "md" | "txt",
  ): Promise<{
    cancelled: boolean;
    exportedCount?: number;
    outputDirectory?: string;
  }>;
  exportPdf?(request: Partial<PdfExportRequest>): Promise<PdfExportResponse>;
  importMany(items: DiaryImportItem[]): Promise<{
    imported: number;
    skipped: number;
  }>;
  createDatabaseBackup(reason: string): Promise<string>;
  getStorageInfo(deep?: boolean): Promise<RuntimeStorageInfo>;
  getStatistics(range?: DiaryStatisticsRange): Promise<DiaryStatistics>;
  openDatabase?(): Promise<RuntimeStorageInfo | null>;
  openDefaultDatabase?(): Promise<RuntimeStorageInfo>;
  openDataFolder?(): Promise<{ opened: boolean; directory: string }>;
  changeDataDirectory?(): Promise<ChangeDataDirectoryResponse>;
  getUpdateStatus?(): Promise<UpdateStatus>;
  checkForUpdates?(): Promise<UpdateStatus>;
  downloadUpdate?(): Promise<UpdateStatus>;
  installUpdate?(): Promise<{
    started: boolean;
    action: "installer" | "reveal" | "releases";
  }>;
  openReleasesPage?(): Promise<{ opened: boolean; url: string }>;
  saveKeepalive?(draft: EntryDraft): Promise<void>;
  createKeepalive?(entry: DiaryEntry): Promise<void>;
}

export class ApiDiaryRepository implements AppRepository {
  async list(query = ""): Promise<DiaryEntry[]> {
    const suffix = query ? `?q=${encodeURIComponent(query)}` : "";
    const response = entriesResponseSchema.parse(
      await request(`/api/entries${suffix}`),
    );
    return response.entries;
  }

  async listSummaries(query: SummaryQuery = {}): Promise<DiaryEntrySummary[]> {
    const params = new URLSearchParams();
    if (query.q?.trim()) {
      params.set("q", query.q.trim());
    }
    if (query.kind) {
      params.set("kind", query.kind);
    }
    if (query.date) {
      params.set("date", query.date);
    }
    if (query.tag) {
      params.set("tag", query.tag);
    }
    if (query.year !== undefined) {
      params.set("year", String(query.year));
    }
    if (query.sort) {
      params.set("sort", query.sort);
    }
    const qs = params.toString();
    const response = summariesResponseSchema.parse(
      await request(`/api/entries/summaries${qs ? `?${qs}` : ""}`),
    );
    return response.entries;
  }

  async getById(id: string): Promise<DiaryEntry> {
    return entryResponseSchema.parse(
      await request(`/api/entries/${encodeURIComponent(id)}`),
    ).entry;
  }

  async getLibraryMeta(today?: string): Promise<LibraryMeta> {
    const suffix = today ? `?today=${encodeURIComponent(today)}` : "";
    return metaResponseSchema.parse(await request(`/api/meta${suffix}`)).meta;
  }

  async getOnThisDay(date?: string): Promise<OnThisDayItem[]> {
    const suffix = date ? `?date=${encodeURIComponent(date)}` : "";
    return onThisDayResponseSchema.parse(
      await request(`/api/entries/on-this-day${suffix}`),
    ).items;
  }

  async getRandomEntry(excludeId?: string): Promise<DiaryEntrySummary | null> {
    const suffix = excludeId
      ? `?excludeId=${encodeURIComponent(excludeId)}`
      : "";
    return randomEntryResponseSchema.parse(
      await request(`/api/entries/random${suffix}`),
    ).entry;
  }

  async listRevisions(entryId: string): Promise<EntryRevision[]> {
    return revisionsResponseSchema.parse(
      await request(`/api/entries/${encodeURIComponent(entryId)}/revisions`),
    ).revisions;
  }

  async restoreRevision(
    entryId: string,
    revisionId: number,
  ): Promise<DiaryEntry> {
    return entryResponseSchema.parse(
      await request(
        `/api/entries/${encodeURIComponent(entryId)}/revisions/${revisionId}/restore`,
        { method: "POST", body: "{}" },
      ),
    ).entry;
  }

  async renameTag(oldName: string, newName: string): Promise<void> {
    await request("/api/tags/rename", {
      method: "PUT",
      body: JSON.stringify({ oldName, newName }),
    });
  }

  async deleteTag(name: string): Promise<void> {
    await request(`/api/tags/${encodeURIComponent(name)}`, {
      method: "DELETE",
    });
  }

  async getSettings(): Promise<AppSettings> {
    return settingsResponseSchema.parse(await request("/api/settings")).settings;
  }

  async updateSettings(partial: Partial<AppSettings>): Promise<AppSettings> {
    return settingsResponseSchema.parse(
      await request("/api/settings", {
        method: "PUT",
        body: JSON.stringify(partial),
      }),
    ).settings;
  }

  async listBackups(): Promise<BackupInfo[]> {
    return backupsListResponseSchema.parse(await request("/api/backups"))
      .backups;
  }

  async restoreFromBackup(
    fileName: string,
  ): Promise<{ info: RuntimeStorageInfo; safetyBackupPath: string }> {
    const response = restoreBackupResponseSchema.parse(
      await request("/api/backups/restore", {
        method: "POST",
        body: JSON.stringify({ fileName }),
      }),
    );
    return {
      info: { ...response.storage, integrity: response.integrity },
      safetyBackupPath: response.safetyBackupPath,
    };
  }

  async exportSingleEntry(
    id: string,
    format: "md" | "txt",
  ): Promise<{ fileName: string; content: string; mimeType: string }> {
    return exportSingleResponseSchema.parse(
      await request(
        `/api/entries/${encodeURIComponent(id)}/export?format=${format}`,
      ),
    );
  }

  async exportDirectory(format: "md" | "txt"): Promise<{
    cancelled: boolean;
    exportedCount?: number;
    outputDirectory?: string;
  }> {
    return exportDirectoryResponseSchema.parse(
      await request("/api/export/directory", {
        method: "POST",
        body: JSON.stringify({ format }),
      }),
    );
  }

  async exportPdf(
    rawRequest: Partial<PdfExportRequest>,
  ): Promise<PdfExportResponse> {
    const body = pdfExportRequestSchema.parse(rawRequest);
    return exportPdfResponseSchema.parse(
      await request("/api/export/pdf", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    );
  }

  async create(rawEntry: DiaryEntry): Promise<DiaryEntry> {
    const entry = diaryEntrySchema.parse(rawEntry);
    return entryResponseSchema.parse(
      await request("/api/entries", {
        method: "POST",
        body: JSON.stringify(entry),
      }),
    ).entry;
  }

  async createKeepalive(rawEntry: DiaryEntry): Promise<void> {
    const entry = diaryEntrySchema.parse(rawEntry);
    await fetch("/api/entries", {
      method: "POST",
      keepalive: true,
      headers: buildHeaders(),
      body: JSON.stringify(entry),
    });
  }

  async save(rawDraft: EntryDraft): Promise<DiaryEntry> {
    const draft = entryDraftSchema.parse(rawDraft);
    return entryResponseSchema.parse(
      await request(`/api/entries/${encodeURIComponent(draft.id)}`, {
        method: "PUT",
        body: JSON.stringify(draft),
      }),
    ).entry;
  }

  async saveKeepalive(rawDraft: EntryDraft): Promise<void> {
    const draft = entryDraftSchema.parse(rawDraft);
    await fetch(`/api/entries/${encodeURIComponent(draft.id)}`, {
      method: "PUT",
      keepalive: true,
      headers: buildHeaders(),
      body: JSON.stringify(draft),
    });
  }

  async softDelete(id: string): Promise<void> {
    await request(`/api/entries/${encodeURIComponent(id)}/trash`, {
      method: "POST",
    });
  }

  async restore(id: string): Promise<void> {
    await request(`/api/entries/${encodeURIComponent(id)}/restore`, {
      method: "POST",
    });
  }

  async permanentlyDelete(id: string): Promise<void> {
    await request(`/api/entries/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  }

  async importMany(rawItems: DiaryImportItem[]): Promise<{
    imported: number;
    skipped: number;
  }> {
    const body = diaryImportBatchSchema.parse({ items: rawItems });
    return importResponseSchema.parse(
      await request("/api/entries/import", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    );
  }

  async createDatabaseBackup(reason: string): Promise<string> {
    return backupResponseSchema.parse(
      await request("/api/backups", {
        method: "POST",
        body: JSON.stringify({ reason }),
      }),
    ).backupPath;
  }

  async getStorageInfo(deep = false): Promise<RuntimeStorageInfo> {
    const suffix = deep ? "?deep=1" : "";
    const health = healthResponseSchema.parse(
      await request(`/api/health${suffix}`),
    );
    return {
      ...health.storage,
      integrity: health.integrity,
      isDesktop: health.isDesktop,
    };
  }

  async getStatistics(
    rawRange: DiaryStatisticsRange = {},
  ): Promise<DiaryStatistics> {
    const range = diaryStatisticsRangeSchema.parse(rawRange);
    const params = new URLSearchParams();
    if (range.startDate) {
      params.set("start", range.startDate);
    }
    if (range.endDate) {
      params.set("end", range.endDate);
    }
    const query = params.toString();
    const suffix = query ? `?${query}` : "";
    return statisticsResponseSchema.parse(await request(`/api/stats${suffix}`))
      .statistics;
  }

  async openDatabase(): Promise<RuntimeStorageInfo | null> {
    const response = databaseOpenResponseSchema.parse(
      await request("/api/database/open-dialog", {
        method: "POST",
        body: "{}",
      }),
    );
    return response.cancelled
      ? null
      : { ...response.storage, integrity: response.integrity };
  }

  async openDefaultDatabase(): Promise<RuntimeStorageInfo> {
    const response = databaseOpenResponseSchema.parse(
      await request("/api/database/open-default", {
        method: "POST",
        body: "{}",
      }),
    );
    if (response.cancelled) {
      throw new Error("DATABASE_OPEN_CANCELLED");
    }
    return { ...response.storage, integrity: response.integrity };
  }

  async openDataFolder(): Promise<{ opened: boolean; directory: string }> {
    return openFolderResponseSchema.parse(
      await request("/api/storage/open-folder", {
        method: "POST",
        body: "{}",
      }),
    );
  }

  async changeDataDirectory(): Promise<ChangeDataDirectoryResponse> {
    const response = changeDataDirectoryResponseSchema.parse(
      await request("/api/storage/change-directory", {
        method: "POST",
        body: "{}",
      }),
    );
    if (response.cancelled || !response.storage) {
      return { cancelled: true };
    }
    return {
      cancelled: false,
      migrated: response.migrated,
      dataRoot: response.dataRoot,
      copiedBackups: response.copiedBackups,
      info: {
        ...response.storage,
        integrity: response.integrity ?? "ok",
        isDesktop: true,
      },
    };
  }

  async getUpdateStatus(): Promise<UpdateStatus> {
    return updateResponseSchema.parse(await request("/api/updates/status"))
      .update;
  }

  async checkForUpdates(): Promise<UpdateStatus> {
    return updateResponseSchema.parse(
      await request("/api/updates/check", {
        method: "POST",
        body: "{}",
      }),
    ).update;
  }

  async downloadUpdate(): Promise<UpdateStatus> {
    return updateResponseSchema.parse(
      await request("/api/updates/download", {
        method: "POST",
        body: "{}",
      }),
    ).update;
  }

  async installUpdate(): Promise<{
    started: boolean;
    action: "installer" | "reveal" | "releases";
  }> {
    return installUpdateResponseSchema.parse(
      await request("/api/updates/install", {
        method: "POST",
        body: "{}",
      }),
    );
  }

  async openReleasesPage(): Promise<{ opened: boolean; url: string }> {
    return openReleasesResponseSchema.parse(
      await request("/api/updates/open-releases", {
        method: "POST",
        body: "{}",
      }),
    );
  }
}

function readSessionToken(): string | null {
  if (typeof document === "undefined") {
    return null;
  }
  return (
    document
      .querySelector<HTMLMetaElement>('meta[name="mori-token"]')
      ?.getAttribute("content") ?? null
  );
}

function buildHeaders(extra?: HeadersInit): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  const token = readSessionToken();
  if (token) {
    headers["X-Mori-Token"] = token;
  }
  if (extra) {
    if (extra instanceof Headers) {
      extra.forEach((value, key) => {
        headers[key] = value;
      });
    } else if (Array.isArray(extra)) {
      for (const [key, value] of extra) {
        headers[key] = value;
      }
    } else {
      Object.assign(headers, extra);
    }
  }
  return headers;
}

async function request(
  url: string,
  init: RequestInit = {},
): Promise<unknown> {
  const method = init.method ?? "GET";
  const attempts = method === "GET" ? 5 : 1;
  let lastError: unknown;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetch(url, {
        ...init,
        headers: buildHeaders(init.headers),
      });
      const text = await response.text();
      if (!text.trim()) {
        throw new Error("STORAGE_SERVICE_STARTING");
      }

      let body: { error?: string };
      try {
        body = JSON.parse(text) as { error?: string };
      } catch {
        throw new Error("STORAGE_SERVICE_INVALID_RESPONSE");
      }

      if (!response.ok) {
        throw new Error(body.error ?? `HTTP_${response.status}`);
      }
      return body;
    } catch (error) {
      lastError = error;
      if (attempt + 1 < attempts) {
        await delay(150 * 2 ** attempt);
      }
    }
  }

  throw normalizeStorageError(lastError);
}

function normalizeStorageError(error: unknown): Error {
  if (
    error instanceof Error &&
    (error.message === "STORAGE_SERVICE_STARTING" ||
      error.message === "STORAGE_SERVICE_INVALID_RESPONSE" ||
      error.name === "TypeError")
  ) {
    return new Error("本机存储服务正在启动或重启，请稍候");
  }
  return error instanceof Error ? error : new Error("本机存储服务连接失败");
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
}
