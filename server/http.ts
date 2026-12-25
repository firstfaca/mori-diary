import crypto from "node:crypto";
import fs from "node:fs";
import http, {
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import {
  appSettingsSchema,
  dateKeySchema,
  diaryEntrySchema,
  diaryImportBatchSchema,
  diaryStatisticsRangeSchema,
  entryDraftSchema,
  pdfExportRequestSchema,
  summaryQuerySchema,
  type AppSettings,
  type PdfExportRequest,
} from "../src/domain/diary.js";
import { DiaryDatabase } from "./database.js";
import {
  DatabaseManager,
  type DataDirectoryMigrationResult,
  type DatabaseHealth,
} from "./databaseManager.js";
import {
  formatEntryForExport,
  renderEntriesToPrintHtml,
  type ExportFileFormat,
} from "./exporter.js";
import type { AppUpdater } from "./updater.js";

export interface ChangeDataDirectoryResult {
  cancelled: boolean;
  migrated?: boolean;
  dataRoot?: string;
  copiedBackups?: number;
  storage?: DataDirectoryMigrationResult["health"]["storage"];
  integrity?: string;
}

export interface ExportDirectoryResult {
  cancelled: boolean;
  exportedCount?: number;
  outputDirectory?: string;
}

export interface ExportPdfResult {
  cancelled: boolean;
  exportedCount?: number;
  filePath?: string;
  html?: string;
}

export interface ServerOptions {
  database: DiaryDatabase | DatabaseManager;
  host: string;
  port: number;
  staticDirectory?: string;
  authToken?: string;
  allowedOrigins?: string[];
  isDesktop?: boolean;
  updater?: AppUpdater;
  openDatabaseDialog?: () => Promise<DatabaseHealth | null>;
  openDataFolderDialog?: () => Promise<{ opened: boolean; directory: string }>;
  changeDataDirectoryDialog?: () => Promise<ChangeDataDirectoryResult>;
  installDownloadedUpdate?: () => Promise<{ started: boolean; action: "installer" | "reveal" | "releases" }>;
  openReleasesPage?: () => Promise<{ opened: boolean; url: string }>;
  exportDirectoryDialog?: (
    format: ExportFileFormat,
  ) => Promise<ExportDirectoryResult>;
  exportPdfDialog?: (request: PdfExportRequest) => Promise<ExportPdfResult>;
  onSettingsUpdated?: (settings: AppSettings) => void;
}

const MIME_TYPES: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

const backupRestoreRequestSchema = z.object({
  fileName: z.string().min(1).max(255),
});

const tagRenameRequestSchema = z.object({
  oldName: z.string().min(1).max(120),
  newName: z.string().min(1).max(120),
});

const exportDirectoryRequestSchema = z.object({
  format: z.enum(["md", "txt"]).default("md"),
});

export function createDiaryServer(options: ServerOptions): http.Server {
  const server = http.createServer(async (request, response) => {
    try {
      const boundPort = resolveBoundPort(server, options.port);
      if (request.url?.startsWith("/api/")) {
        await handleApi(request, response, options, boundPort);
        return;
      }
      if (options.staticDirectory) {
        serveStatic(
          request,
          response,
          options.staticDirectory,
          options.authToken,
        );
        return;
      }
      sendJson(response, 404, { error: "NOT_FOUND" });
    } catch (error) {
      const message = error instanceof Error ? error.message : "UNKNOWN_ERROR";
      const status =
        message === "ENTRY_NOT_FOUND" ||
        message === "REVISION_NOT_FOUND" ||
        message === "TAG_NOT_FOUND" ||
        message === "BACKUP_NOT_FOUND"
          ? 404
          : message === "INVALID_ORIGIN" || message === "UNAUTHORIZED"
            ? 403
            : 400;
      sendJson(response, status, { error: message });
    }
  });
  return server;
}

async function handleApi(
  request: IncomingMessage,
  response: ServerResponse,
  options: ServerOptions,
  boundPort: number,
): Promise<void> {
  if (!isAllowedHostHeader(request.headers.host)) {
    sendJson(response, 403, { error: "INVALID_HOST" });
    return;
  }

  const origin = request.headers.origin;
  if (
    origin &&
    !isAllowedOrigin(origin, boundPort, options.allowedOrigins)
  ) {
    sendJson(response, 403, { error: "INVALID_ORIGIN" });
    return;
  }

  if (options.authToken) {
    const provided = request.headers["x-mori-token"];
    const tokenValue = Array.isArray(provided) ? provided[0] : provided;
    if (!tokenValue || !safeTokenEquals(tokenValue, options.authToken)) {
      sendJson(response, 403, { error: "UNAUTHORIZED" });
      return;
    }
  }

  const url = new URL(request.url ?? "/", "http://127.0.0.1");
  const method = request.method ?? "GET";
  const databaseSource = options.database;
  const database = currentDatabase(databaseSource);

  if (method === "GET" && url.pathname === "/api/health") {
    const deep = url.searchParams.get("deep") === "1";
    const health =
      databaseSource instanceof DatabaseManager
        ? databaseSource.getHealth(deep)
        : {
            storage: database.getStorageInfo(),
            integrity: database.integrityCheck(deep),
          };
    sendJson(response, 200, {
      status: "ok",
      isDesktop: Boolean(options.isDesktop),
      ...health,
    });
    return;
  }

  if (method === "GET" && url.pathname === "/api/meta") {
    const todayParam = url.searchParams.get("today");
    const today = todayParam ? dateKeySchema.parse(todayParam) : undefined;
    sendJson(response, 200, {
      meta: database.getLibraryMeta(today),
    });
    return;
  }

  if (method === "GET" && url.pathname === "/api/stats") {
    const startDate = url.searchParams.get("start");
    const endDate = url.searchParams.get("end");
    sendJson(response, 200, {
      statistics: database.getStatistics(
        diaryStatisticsRangeSchema.parse({
          startDate: startDate || null,
          endDate: endDate || null,
        }),
      ),
    });
    return;
  }

  if (method === "GET" && url.pathname === "/api/settings") {
    sendJson(response, 200, { settings: database.getSettings() });
    return;
  }

  if (method === "PUT" && url.pathname === "/api/settings") {
    const partial = appSettingsSchema
      .partial()
      .parse(await readJsonBody(request));
    const settings = database.updateSettings(partial);
    options.onSettingsUpdated?.(settings);
    sendJson(response, 200, { settings });
    return;
  }

  if (method === "POST" && url.pathname === "/api/database/open-dialog") {
    if (!options.openDatabaseDialog) {
      sendJson(response, 404, { error: "DATABASE_DIALOG_UNAVAILABLE" });
      return;
    }
    const opened = await options.openDatabaseDialog();
    sendJson(
      response,
      200,
      opened ? { cancelled: false, ...opened } : { cancelled: true },
    );
    return;
  }

  if (method === "POST" && url.pathname === "/api/database/open-default") {
    if (!(databaseSource instanceof DatabaseManager)) {
      sendJson(response, 404, { error: "DATABASE_SWITCH_UNAVAILABLE" });
      return;
    }
    sendJson(response, 200, {
      cancelled: false,
      ...databaseSource.openDefaultDatabase(),
    });
    return;
  }

  if (method === "POST" && url.pathname === "/api/storage/open-folder") {
    if (!options.openDataFolderDialog) {
      sendJson(response, 404, { error: "OPEN_FOLDER_UNAVAILABLE" });
      return;
    }
    sendJson(response, 200, await options.openDataFolderDialog());
    return;
  }

  if (method === "POST" && url.pathname === "/api/storage/change-directory") {
    if (!options.changeDataDirectoryDialog) {
      sendJson(response, 404, { error: "CHANGE_DIRECTORY_UNAVAILABLE" });
      return;
    }
    sendJson(response, 200, await options.changeDataDirectoryDialog());
    return;
  }

  if (method === "GET" && url.pathname === "/api/updates/status") {
    if (!options.updater) {
      sendJson(response, 404, { error: "UPDATER_UNAVAILABLE" });
      return;
    }
    sendJson(response, 200, { update: options.updater.getStatus() });
    return;
  }

  if (method === "POST" && url.pathname === "/api/updates/check") {
    if (!options.updater) {
      sendJson(response, 404, { error: "UPDATER_UNAVAILABLE" });
      return;
    }
    const status = await options.updater.checkForUpdates();
    sendJson(response, 200, { update: status });
    return;
  }

  if (method === "POST" && url.pathname === "/api/updates/download") {
    if (!options.updater) {
      sendJson(response, 404, { error: "UPDATER_UNAVAILABLE" });
      return;
    }
    const status = options.updater.startDownload();
    sendJson(response, 200, { update: status });
    return;
  }

  if (method === "POST" && url.pathname === "/api/updates/install") {
    if (!options.installDownloadedUpdate) {
      sendJson(response, 404, { error: "UPDATE_INSTALL_UNAVAILABLE" });
      return;
    }
    sendJson(response, 200, await options.installDownloadedUpdate());
    return;
  }

  if (method === "POST" && url.pathname === "/api/updates/open-releases") {
    if (!options.openReleasesPage) {
      sendJson(response, 404, { error: "OPEN_RELEASES_UNAVAILABLE" });
      return;
    }
    sendJson(response, 200, await options.openReleasesPage());
    return;
  }

  if (method === "GET" && url.pathname === "/api/entries") {
    sendJson(response, 200, {
      entries: database.list(url.searchParams.get("q") ?? ""),
    });
    return;
  }

  if (method === "GET" && url.pathname === "/api/entries/summaries") {
    const yearParam = url.searchParams.get("year");
    const parsedQuery = summaryQuerySchema.parse({
      q: url.searchParams.get("q") || undefined,
      kind: url.searchParams.get("kind") || undefined,
      date: url.searchParams.get("date") || undefined,
      tag: url.searchParams.get("tag") || undefined,
      year: yearParam ? Number(yearParam) : undefined,
      sort: url.searchParams.get("sort") || undefined,
    });
    sendJson(response, 200, {
      entries: database.listSummaries(parsedQuery),
    });
    return;
  }

  if (method === "GET" && url.pathname === "/api/entries/on-this-day") {
    const dateParam = url.searchParams.get("date");
    const date = dateParam ? dateKeySchema.parse(dateParam) : undefined;
    sendJson(response, 200, {
      items: database.getOnThisDay(date),
    });
    return;
  }

  if (method === "GET" && url.pathname === "/api/entries/random") {
    const excludeId = url.searchParams.get("excludeId") || undefined;
    sendJson(response, 200, {
      entry: database.getRandomEntry(excludeId),
    });
    return;
  }

  if (method === "POST" && url.pathname === "/api/entries") {
    const entry = diaryEntrySchema.parse(await readJsonBody(request));
    sendJson(response, 201, { entry: database.create(entry) });
    return;
  }

  if (method === "POST" && url.pathname === "/api/entries/import") {
    const body = diaryImportBatchSchema.parse(await readJsonBody(request));
    sendJson(response, 200, database.importMany(body.items));
    return;
  }

  if (method === "GET" && url.pathname === "/api/backups") {
    sendJson(response, 200, { backups: database.listBackups() });
    return;
  }

  if (method === "POST" && url.pathname === "/api/backups") {
    const body = (await readJsonBody(request, true)) as
      | { reason?: string }
      | undefined;
    const backupPath = await database.createBackup(body?.reason ?? "manual");
    sendJson(response, 201, { backupPath });
    return;
  }

  if (method === "POST" && url.pathname === "/api/backups/restore") {
    if (!(databaseSource instanceof DatabaseManager)) {
      sendJson(response, 404, { error: "SNAPSHOT_RESTORE_UNAVAILABLE" });
      return;
    }
    const body = backupRestoreRequestSchema.parse(await readJsonBody(request));
    const result = await databaseSource.restoreFromBackupFile(body.fileName);
    sendJson(response, 200, {
      ok: true,
      safetyBackupPath: result.safetyBackupPath,
      ...result.health,
    });
    return;
  }

  if (method === "POST" && url.pathname === "/api/export/directory") {
    if (!options.exportDirectoryDialog) {
      sendJson(response, 404, { error: "EXPORT_DIALOG_UNAVAILABLE" });
      return;
    }
    const body = exportDirectoryRequestSchema.parse(
      (await readJsonBody(request, true)) ?? {},
    );
    const result = await options.exportDirectoryDialog(body.format);
    sendJson(response, 200, result);
    return;
  }

  if (method === "POST" && url.pathname === "/api/export/pdf") {
    const body = pdfExportRequestSchema.parse(
      (await readJsonBody(request, true)) ?? {},
    );
    if (options.exportPdfDialog) {
      const result = await options.exportPdfDialog(body);
      sendJson(response, 200, result);
      return;
    }
    // Non-desktop browser fallback: return print-ready HTML document
    const entries = database.listForExport(body);
    if (entries.length === 0) {
      throw new Error("NO_ENTRIES_TO_EXPORT");
    }
    const settings = database.getSettings();
    const isSingle = Boolean(body.entryId);
    const isEn = settings.locale === "en";
    const html = renderEntriesToPrintHtml(entries, {
      bookTitle: isSingle
        ? entries[0].title.trim() ||
          `${isEn ? "Mori Diary" : "Mori 日记"} · ${entries[0].entryDate}`
        : body.year
          ? isEn
            ? `Mori Diary · ${body.year}`
            : `Mori 日记 · ${body.year} 年`
          : isEn
            ? "Mori Diary"
            : "Mori 日记",
      subtitle:
        !isSingle && entries.length > 0
          ? `${entries[0].entryDate} ${isEn ? "to" : "至"} ${entries[entries.length - 1].entryDate}`
          : undefined,
      fontFamily: settings.fontFamily,
      locale: settings.locale,
      isSingleEntry: isSingle,
    });
    sendJson(response, 200, {
      cancelled: false,
      exportedCount: entries.length,
      html,
    });
    return;
  }

  if (method === "PUT" && url.pathname === "/api/tags/rename") {
    const body = tagRenameRequestSchema.parse(await readJsonBody(request));
    database.renameTag(body.oldName, body.newName);
    sendJson(response, 200, { ok: true });
    return;
  }

  const tagDeleteMatch = url.pathname.match(/^\/api\/tags\/([^/]+)$/);
  if (method === "DELETE" && tagDeleteMatch) {
    const name = decodeURIComponent(tagDeleteMatch[1]);
    database.deleteTag(name);
    sendJson(response, 200, { ok: true });
    return;
  }

  const revisionRestoreMatch = url.pathname.match(
    /^\/api\/entries\/([^/]+)\/revisions\/(\d+)\/restore$/,
  );
  if (method === "POST" && revisionRestoreMatch) {
    const entryId = decodeURIComponent(revisionRestoreMatch[1]);
    const revisionId = Number(revisionRestoreMatch[2]);
    sendJson(response, 200, {
      entry: database.restoreRevision(entryId, revisionId),
    });
    return;
  }

  const entryMatch = url.pathname.match(
    /^\/api\/entries\/([^/]+)(?:\/([^/]+))?$/,
  );
  if (entryMatch) {
    const id = decodeURIComponent(entryMatch[1]);
    const action = entryMatch[2];

    if (method === "GET" && !action) {
      sendJson(response, 200, { entry: database.getById(id) });
      return;
    }
    if (method === "GET" && action === "revisions") {
      sendJson(response, 200, { revisions: database.listRevisions(id) });
      return;
    }
    if (method === "GET" && action === "export") {
      const formatParam = url.searchParams.get("format") === "txt" ? "txt" : "md";
      const entry = database.getById(id);
      const formatted = formatEntryForExport(entry, formatParam);
      sendJson(response, 200, formatted);
      return;
    }
    if (method === "PUT" && !action) {
      const draft = entryDraftSchema.parse(await readJsonBody(request));
      if (draft.id !== id) {
        throw new Error("ENTRY_ID_MISMATCH");
      }
      sendJson(response, 200, { entry: database.save(draft) });
      return;
    }
    if (method === "POST" && action === "trash") {
      database.softDelete(id);
      sendJson(response, 200, { ok: true });
      return;
    }
    if (method === "POST" && action === "restore") {
      database.restore(id);
      sendJson(response, 200, { ok: true });
      return;
    }
    if (method === "DELETE" && !action) {
      database.permanentlyDelete(id);
      sendJson(response, 200, { ok: true });
      return;
    }
  }

  sendJson(response, 404, { error: "NOT_FOUND" });
}

function currentDatabase(
  databaseSource: DiaryDatabase | DatabaseManager,
): DiaryDatabase {
  return databaseSource instanceof DatabaseManager
    ? databaseSource.current
    : databaseSource;
}

function resolveBoundPort(server: http.Server, fallbackPort: number): number {
  const address = server.address();
  if (address && typeof address === "object") {
    return (address as AddressInfo).port;
  }
  return fallbackPort;
}

function isAllowedHostHeader(hostHeader: string | undefined): boolean {
  if (!hostHeader) {
    return true;
  }
  try {
    const parsed = new URL(`http://${hostHeader}`);
    return parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost";
  } catch {
    return false;
  }
}

function isAllowedOrigin(
  origin: string,
  boundPort: number,
  extraAllowedOrigins?: string[],
): boolean {
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    if (parsed.hostname !== "127.0.0.1" && parsed.hostname !== "localhost") {
      return false;
    }
    const originPort =
      parsed.port || (parsed.protocol === "https:" ? "443" : "80");
    if (boundPort > 0 && originPort === String(boundPort)) {
      return true;
    }
    if (extraAllowedOrigins?.includes(origin)) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function safeTokenEquals(left: string, right: string): boolean {
  const leftBuf = Buffer.from(left, "utf8");
  const rightBuf = Buffer.from(right, "utf8");
  if (leftBuf.length !== rightBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(leftBuf, rightBuf);
}

async function readJsonBody(
  request: IncomingMessage,
  allowEmpty = false,
): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > 128 * 1024 * 1024) {
      throw new Error("REQUEST_TOO_LARGE");
    }
    chunks.push(buffer);
  }
  if (chunks.length === 0 && allowEmpty) {
    return undefined;
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function serveStatic(
  request: IncomingMessage,
  response: ServerResponse,
  staticDirectory: string,
  authToken?: string,
): void {
  const requestPath = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
  let relativePath: string;
  try {
    relativePath =
      requestPath === "/"
        ? "index.html"
        : decodeURIComponent(requestPath.slice(1));
  } catch {
    response.writeHead(400).end();
    return;
  }

  const resolvedRoot = path.resolve(staticDirectory);
  const candidate = path.resolve(resolvedRoot, relativePath);
  const isValidStaticFile =
    candidate.startsWith(`${resolvedRoot}${path.sep}`) &&
    fs.existsSync(candidate) &&
    fs.statSync(candidate).isFile();

  const filePath = isValidStaticFile
    ? candidate
    : path.join(resolvedRoot, "index.html");

  if (
    !filePath.startsWith(resolvedRoot) ||
    !fs.existsSync(filePath) ||
    !fs.statSync(filePath).isFile()
  ) {
    response.writeHead(404).end();
    return;
  }

  const isIndexHtml =
    path.basename(filePath).toLocaleLowerCase() === "index.html";
  const headers: Record<string, string> = {
    "Content-Type":
      MIME_TYPES[path.extname(filePath).toLocaleLowerCase()] ??
      "application/octet-stream",
    "Cache-Control": isIndexHtml
      ? "no-store"
      : "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy":
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'",
  };

  if (isIndexHtml && authToken) {
    const html = fs.readFileSync(filePath, "utf8");
    const injected = html.replace(
      "</head>",
      `  <meta name="mori-token" content="${authToken}" />\n  </head>`,
    );
    response.writeHead(200, headers);
    response.end(injected);
    return;
  }

  response.writeHead(200, headers);
  fs.createReadStream(filePath).pipe(response);
}

function sendJson(
  response: ServerResponse,
  statusCode: number,
  value: unknown,
): void {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(JSON.stringify(value));
}

export function resolveDefaultStaticDirectory(): string {
  return path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "..",
    "dist",
  );
}
