import { z } from "zod";
import { isValidCalendarDateKey } from "./diaryText.js";

export const dateKeySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(isValidCalendarDateKey, { message: "INVALID_CALENDAR_DATE" });

export const diaryEntrySchema = z.object({
  id: z.string().min(1),
  entryDate: dateKeySchema,
  writtenAt: z.string().nullable(),
  title: z.string(),
  bodyMd: z.string(),
  isFavorite: z.boolean(),
  tags: z.array(z.string()),
  createdAt: z.string(),
  updatedAt: z.string(),
  deletedAt: z.string().nullable(),
  importFingerprint: z.string().nullable(),
});

export type DiaryEntry = z.infer<typeof diaryEntrySchema>;

export const diaryEntrySummarySchema = z.object({
  id: z.string().min(1),
  entryDate: dateKeySchema,
  writtenAt: z.string().nullable(),
  title: z.string(),
  excerpt: z.string(),
  charCount: z.number().int().nonnegative(),
  isFavorite: z.boolean(),
  tags: z.array(z.string()),
  createdAt: z.string(),
  updatedAt: z.string(),
  deletedAt: z.string().nullable(),
  importFingerprint: z.string().nullable(),
  matchSnippet: z.string().nullable().optional(),
});

export type DiaryEntrySummary = z.infer<typeof diaryEntrySummarySchema>;

export const entryDraftSchema = diaryEntrySchema.pick({
  id: true,
  entryDate: true,
  writtenAt: true,
  title: true,
  bodyMd: true,
  isFavorite: true,
  tags: true,
});

export type EntryDraft = z.infer<typeof entryDraftSchema>;

export type EntryFilter =
  | { kind: "all" }
  | { kind: "today" }
  | { kind: "favorites" }
  | { kind: "trash" }
  | { kind: "date"; date: string }
  | { kind: "tag"; tag: string };

export const summaryQuerySchema = z.object({
  q: z.string().optional(),
  kind: z.enum(["all", "today", "favorites", "trash", "date", "tag"]).optional(),
  date: dateKeySchema.optional(),
  tag: z.string().optional(),
  year: z.number().int().min(1900).max(2999).optional(),
  sort: z.enum(["date", "relevance"]).optional(),
});

export type SummaryQuery = z.infer<typeof summaryQuerySchema>;

export const pdfExportRequestSchema = z.object({
  entryId: z.string().min(1).optional(),
  year: z.number().int().min(1900).max(2999).optional(),
  startDate: dateKeySchema.nullable().optional(),
  endDate: dateKeySchema.nullable().optional(),
  order: z.enum(["asc", "desc"]).default("asc"),
});

export type PdfExportRequest = z.infer<typeof pdfExportRequestSchema>;

export const tagCountSchema = z.object({
  name: z.string(),
  count: z.number().int().nonnegative(),
});

export type TagCount = z.infer<typeof tagCountSchema>;

export const libraryMetaSchema = z.object({
  counts: z.object({
    all: z.number().int().nonnegative(),
    today: z.number().int().nonnegative(),
    favorites: z.number().int().nonnegative(),
    trash: z.number().int().nonnegative(),
  }),
  totalCharacterCount: z.number().int().nonnegative(),
  tags: z.array(tagCountSchema),
  entryDates: z.array(dateKeySchema),
  availableYears: z.array(z.number().int()),
});

export type LibraryMeta = z.infer<typeof libraryMetaSchema>;

export const entryRevisionSchema = z.object({
  id: z.number().int().positive(),
  entryId: z.string().min(1),
  title: z.string(),
  bodyMd: z.string(),
  savedAt: z.string(),
});

export type EntryRevision = z.infer<typeof entryRevisionSchema>;

export const onThisDayItemSchema = z.object({
  entry: diaryEntrySummarySchema,
  yearsAgo: z.number().int().nonnegative(),
});

export type OnThisDayItem = z.infer<typeof onThisDayItemSchema>;

export const backupInfoSchema = z.object({
  fileName: z.string(),
  path: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  createdAt: z.string(),
  reason: z.string(),
});

export type BackupInfo = z.infer<typeof backupInfoSchema>;

export const appLocaleSchema = z.enum(["zh-CN", "en"]);
export type AppLocale = z.infer<typeof appLocaleSchema>;

export const appSettingsSchema = z.object({
  locale: appLocaleSchema.default("zh-CN"),
  theme: z.enum(["system", "light", "dark"]).default("system"),
  fontFamily: z.enum(["serif", "sans", "kai"]).default("serif"),
  fontSize: z.number().int().min(14).max(22).default(16),
  editorWidth: z.enum(["compact", "comfortable", "wide"]).default("comfortable"),
  autoBackupEnabled: z.boolean().default(true),
  autoBackupRetentionDays: z.number().int().min(3).max(90).default(14),
  autoAppendTimestamp: z.boolean().default(false),
  autoCheckUpdates: z.boolean().default(true),
});

export type AppSettings = z.infer<typeof appSettingsSchema>;

export const defaultAppSettings: AppSettings = appSettingsSchema.parse({});

export interface ImportPreview {
  fileName: string;
  relativePath: string;
  fingerprint: string;
  encoding: "UTF-8" | "GB18030";
  byteLength: number;
  modifiedAt: string | null;
  entryDate: string;
  writtenAt: string | null;
  suggestedTitle: string;
  bodyMd: string;
  warnings: string[];
  duplicateEntryId: string | null;
}

export interface ImportFailure {
  fileName: string;
  message: string;
}

export interface DiaryRepository {
  list(query?: string): Promise<DiaryEntry[]>;
  create(entry: DiaryEntry): Promise<DiaryEntry>;
  save(draft: EntryDraft): Promise<DiaryEntry>;
  softDelete(id: string): Promise<void>;
  restore(id: string): Promise<void>;
  permanentlyDelete(id: string): Promise<void>;
}

export const importSourceSchema = z.object({
  relativePath: z.string().min(1).max(2_048),
  modifiedAt: z.string().nullable(),
  byteLength: z.number().int().nonnegative(),
});

export type ImportSource = z.infer<typeof importSourceSchema>;

export const diaryImportItemSchema = z.object({
  entry: diaryEntrySchema,
  source: importSourceSchema.nullable(),
});

export type DiaryImportItem = z.infer<typeof diaryImportItemSchema>;

export const diaryImportBatchSchema = z.object({
  items: z.array(diaryImportItemSchema).max(100_000),
});

export interface ImportRecord {
  entryId: string;
  sourcePath: string;
  sourceSha256: string;
  sourceModifiedAt: string | null;
  sourceSize: number;
  importedAt: string;
}

export interface StorageInfo {
  databasePath: string;
  backupDirectory: string;
  schemaVersion: number;
  entryCount: number;
  journalMode: string;
  isDefaultDatabase?: boolean;
}

export const releaseManifestAssetSchema = z.object({
  fileName: z.string().min(1),
  sha256: z.string().regex(/^[a-fA-F0-9]{64}$/),
  url: z.string().url(),
  sizeBytes: z.number().int().nonnegative().optional(),
});

export type ReleaseManifestAsset = z.infer<typeof releaseManifestAssetSchema>;

export const releaseManifestSchema = z.object({
  version: z.string().min(1),
  tag: z.string().min(1),
  publishedAt: z.string().optional(),
  notesUrl: z.string().url(),
  installer: releaseManifestAssetSchema.optional(),
  portable: releaseManifestAssetSchema.optional(),
});

export type ReleaseManifest = z.infer<typeof releaseManifestSchema>;

export interface UpdateStatus {
  currentVersion: string;
  edition: "installer" | "portable" | "web";
  state:
    | "idle"
    | "checking"
    | "available"
    | "up-to-date"
    | "downloading"
    | "downloaded"
    | "error";
  latestVersion: string | null;
  releaseUrl: string | null;
  publishedAt: string | null;
  downloadPercent: number | null;
  downloadedFilePath: string | null;
  error: string | null;
  lastCheckedAt: string | null;
}

export const diaryStatisticsRangeSchema = z.object({
  startDate: dateKeySchema.nullable().optional(),
  endDate: dateKeySchema.nullable().optional(),
});

export type DiaryStatisticsRange = z.infer<typeof diaryStatisticsRangeSchema>;

export const dailyDiaryStatisticsSchema = z.object({
  date: dateKeySchema,
  entryId: z.string().nullable(),
  characterCount: z.number().int().nonnegative(),
  writtenAt: z.string().nullable(),
  writtenAtMinutes: z.number().int().min(0).max(1439).nullable(),
});

export type DailyDiaryStatistics = z.infer<typeof dailyDiaryStatisticsSchema>;

export const diaryStatisticsSchema = z.object({
  startDate: dateKeySchema.nullable(),
  endDate: dateKeySchema.nullable(),
  entryCount: z.number().int().nonnegative(),
  activeDayCount: z.number().int().nonnegative(),
  totalCharacterCount: z.number().int().nonnegative(),
  averageCharactersPerEntry: z.number().nonnegative(),
  averageCharactersPerActiveDay: z.number().nonnegative(),
  maxCharacterDay: dailyDiaryStatisticsSchema.nullable(),
  currentStreak: z.number().int().nonnegative().default(0),
  longestStreak: z.number().int().nonnegative().default(0),
  availableYears: z.array(z.number().int()).default([]),
  hourlyDistribution: z.array(z.number().int().nonnegative()).default([]),
  days: z.array(dailyDiaryStatisticsSchema),
});

export type DiaryStatistics = z.infer<typeof diaryStatisticsSchema>;

export function countDiaryBodyCharacters(value: string): number {
  return [...value.replace(/\s/g, "")].length;
}
