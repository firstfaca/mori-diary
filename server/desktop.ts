import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import {
  app,
  BrowserWindow,
  dialog,
  nativeTheme,
  shell,
  type OpenDialogOptions,
  type SaveDialogOptions,
} from "electron";
import type { PdfExportRequest } from "../src/domain/diary.js";
import {
  readDesktopPreferences,
  writeDesktopPreferences,
} from "./appPreferences.js";
import { DatabaseManager } from "./databaseManager.js";
import {
  isPathInsideDirectory,
  readConfiguredDataRoot,
  resolveDesktopRoot,
  writeConfiguredDataRoot,
} from "./desktopPaths.js";
import {
  exportEntriesToDirectory,
  renderEntriesToPrintHtml,
  type ExportFileFormat,
} from "./exporter.js";
import {
  createDiaryServer,
  type ChangeDataDirectoryResult,
  type ExportDirectoryResult,
  type ExportPdfResult,
} from "./http.js";
import {
  resolveStoragePaths,
  resolveStoragePathsForDatabase,
} from "./paths.js";
import { AppUpdater } from "./updater.js";

const host = "127.0.0.1";
const hasSingleInstanceLock = app.requestSingleInstanceLock();

let mainWindow: BrowserWindow | null = null;
let databaseManager: DatabaseManager | null = null;
let server: ReturnType<typeof createDiaryServer> | null = null;
let updater: AppUpdater | null = null;
let storageIniPath = "";
let prefsPath = "";
let shuttingDown = false;
let allowImmediateClose = false;

if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow) {
      return;
    }
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.show();
    mainWindow.focus();
  });

  app.whenReady().then(startDesktopApp).catch(handleStartupError);
}

function safeAppPath(name: "documents" | "userData"): string | undefined {
  try {
    return app.getPath(name);
  } catch {
    return undefined;
  }
}

async function startDesktopApp(): Promise<void> {
  const userDataDir = safeAppPath("userData");
  storageIniPath = userDataDir ? path.join(userDataDir, "storage.ini") : "";
  const configuredDataDirectory = storageIniPath
    ? readConfiguredDataRoot(storageIniPath) || undefined
    : undefined;

  const rootDirectory = resolveDesktopRoot({
    isPackaged: app.isPackaged,
    executablePath: process.execPath,
    workingDirectory: process.cwd(),
    portableExecutableDirectory:
      process.env.PORTABLE_EXECUTABLE_DIR || undefined,
    configuredDataDirectory,
    documentsDirectory: safeAppPath("documents"),
    userDataDirectory: userDataDir,
    overrideDataDirectory: process.env.MORI_DATA_DIR || undefined,
  });
  const defaultStoragePaths = resolveStoragePaths(rootDirectory);
  prefsPath = path.join(
    defaultStoragePaths.dataDirectory,
    "desktop-prefs.json",
  );
  const prefs = readDesktopPreferences(prefsPath);

  const edition = !app.isPackaged
    ? "web"
    : process.env.PORTABLE_EXECUTABLE_DIR
      ? "portable"
      : "installer";
  updater = new AppUpdater({
    currentVersion: app.getVersion(),
    edition,
  });

  let initialPaths = defaultStoragePaths;
  if (
    prefs.lastDatabasePath &&
    fs.existsSync(prefs.lastDatabasePath) &&
    path.resolve(prefs.lastDatabasePath).toLocaleLowerCase() !==
      path.resolve(defaultStoragePaths.databasePath).toLocaleLowerCase()
  ) {
    try {
      initialPaths = resolveStoragePathsForDatabase(prefs.lastDatabasePath);
    } catch {
      initialPaths = defaultStoragePaths;
    }
  }

  const staticDirectory = path.join(app.getAppPath(), "dist");
  const authToken = crypto.randomBytes(32).toString("hex");

  try {
    databaseManager = new DatabaseManager(initialPaths, {
      defaultDatabasePath: defaultStoragePaths.databasePath,
      onDatabaseChanged: (nextPath) => {
        const isDefault =
          path.resolve(nextPath).toLocaleLowerCase() ===
          path.resolve(defaultStoragePaths.databasePath).toLocaleLowerCase();
        try {
          writeDesktopPreferences(prefsPath, {
            lastDatabasePath: isDefault ? null : nextPath,
          });
        } catch {
          // ignore prefs write failure
        }
      },
    });
  } catch {
    databaseManager = new DatabaseManager(defaultStoragePaths, {
      defaultDatabasePath: defaultStoragePaths.databasePath,
      onDatabaseChanged: (nextPath) => {
        const isDefault =
          path.resolve(nextPath).toLocaleLowerCase() ===
          path.resolve(defaultStoragePaths.databasePath).toLocaleLowerCase();
        try {
          writeDesktopPreferences(prefsPath, {
            lastDatabasePath: isDefault ? null : nextPath,
          });
        } catch {
          // ignore
        }
      },
    });
    try {
      writeDesktopPreferences(prefsPath, { lastDatabasePath: null });
    } catch {
      // ignore
    }
  }

  const initialSettings = databaseManager.current.getSettings();
  const effectiveTheme = initialSettings.theme ?? prefs.theme;
  const useDarkBg =
    effectiveTheme === "dark" ||
    (effectiveTheme === "system" && nativeTheme.shouldUseDarkColors);

  server = createDiaryServer({
    database: databaseManager,
    host,
    port: 0,
    staticDirectory,
    authToken,
    isDesktop: true,
    updater,
    openDatabaseDialog,
    openDataFolderDialog,
    changeDataDirectoryDialog,
    installDownloadedUpdate,
    openReleasesPage,
    exportDirectoryDialog,
    exportPdfDialog,
    onSettingsUpdated: (settings) => {
      try {
        writeDesktopPreferences(prefsPath, { theme: settings.theme });
      } catch {
        // ignore
      }
    },
  });
  await listen(server);

  const port = (server.address() as AddressInfo).port;
  const appOrigin = `http://${host}:${port}`;

  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 960,
    minHeight: 640,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: useDarkBg ? "#171a18" : "#f4f0e8",
    title: initialSettings.locale === "en" ? "Mori Diary" : "Mori 日记",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://") || url.startsWith("http://")) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, targetUrl) => {
    if (!targetUrl.startsWith(`${appOrigin}/`)) {
      event.preventDefault();
      if (targetUrl.startsWith("https://") || targetUrl.startsWith("http://")) {
        void shell.openExternal(targetUrl);
      }
    }
  });

  mainWindow.on("close", (event) => {
    if (allowImmediateClose || !mainWindow || mainWindow.isDestroyed()) {
      return;
    }
    event.preventDefault();
    void flushAndCloseWindow(mainWindow);
  });

  mainWindow.once("ready-to-show", () => mainWindow?.show());
  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  await mainWindow.loadURL(`${appOrigin}/`);

  if (initialSettings.autoBackupEnabled) {
    void databaseManager.current
      .ensureDailyBackup(initialSettings.autoBackupRetentionDays)
      .catch(() => {
        // never disrupt UI if background auto-backup fails
      });
  }

  if (initialSettings.autoCheckUpdates && updater) {
    const activeUpdater = updater;
    const timer = setTimeout(() => {
      void activeUpdater.checkForUpdates().catch(() => {
        // never disrupt UI on background update check
      });
    }, 4000);
    timer.unref();
  }

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      allowImmediateClose = false;
      void startDesktopApp();
    }
  });
}

async function flushAndCloseWindow(targetWindow: BrowserWindow): Promise<void> {
  try {
    await Promise.race([
      targetWindow.webContents.executeJavaScript(
        `typeof window.__moriFlushBeforeClose === "function" ? window.__moriFlushBeforeClose() : true`,
        true,
      ),
      new Promise((resolve) => setTimeout(resolve, 3000)),
    ]);
  } catch {
    // proceed to close even if renderer is unresponsive
  } finally {
    allowImmediateClose = true;
    if (!targetWindow.isDestroyed()) {
      targetWindow.close();
    }
  }
}

function listen(
  target: ReturnType<typeof createDiaryServer>,
): Promise<void> {
  return new Promise((resolve, reject) => {
    target.once("error", reject);
    target.listen(0, host, () => {
      target.off("error", reject);
      resolve();
    });
  });
}

function handleStartupError(error: unknown): void {
  const message =
    error instanceof Error ? error.message : "未知桌面启动错误";
  dialog.showErrorBox(
    "Mori 日记无法启动",
    `无法打开本地数据库或应用资源。\n\n${message}`,
  );
  shutdown();
}

function shutdown(): void {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  server?.close();
  server = null;
  databaseManager?.close();
  databaseManager = null;
  app.quit();
}

app.on("window-all-closed", shutdown);
app.on("before-quit", () => {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  server?.close();
  server = null;
  databaseManager?.close();
  databaseManager = null;
});

async function openDatabaseDialog() {
  const options = {
    title: "打开 Mori 数据库",
    properties: ["openFile"],
    filters: [
      {
        name: "SQLite 数据库",
        extensions: ["db", "sqlite", "sqlite3"],
      },
    ],
  } satisfies OpenDialogOptions;
  const result = mainWindow
    ? await dialog.showOpenDialog(mainWindow, options)
    : await dialog.showOpenDialog(options);

  if (result.canceled || result.filePaths.length === 0) {
    return null;
  }
  if (!databaseManager) {
    throw new Error("DATABASE_MANAGER_UNAVAILABLE");
  }
  return databaseManager.openDatabaseFile(result.filePaths[0]);
}

async function openDataFolderDialog(): Promise<{
  opened: boolean;
  directory: string;
}> {
  if (!databaseManager) {
    throw new Error("DATABASE_MANAGER_UNAVAILABLE");
  }
  const dbPath = databaseManager.current.databasePath;
  const dataDir = path.dirname(dbPath);
  const parentName = path.basename(dataDir).toLocaleLowerCase();
  const folderToOpen = parentName === "data" ? path.dirname(dataDir) : dataDir;
  const errorMessage = await shell.openPath(folderToOpen);
  if (errorMessage) {
    throw new Error(errorMessage);
  }
  return { opened: true, directory: folderToOpen };
}

async function changeDataDirectoryDialog(): Promise<ChangeDataDirectoryResult> {
  if (!databaseManager) {
    throw new Error("DATABASE_MANAGER_UNAVAILABLE");
  }
  const settings = databaseManager.current.getSettings();
  const isEn = settings.locale === "en";
  const options = {
    title: isEn
      ? "Choose Diary Data Folder"
      : "选择新的日记数据目录",
    properties: ["openDirectory", "createDirectory"],
  } satisfies OpenDialogOptions;
  const result = mainWindow
    ? await dialog.showOpenDialog(mainWindow, options)
    : await dialog.showOpenDialog(options);

  if (result.canceled || result.filePaths.length === 0) {
    return { cancelled: true };
  }

  const chosenRoot = path.resolve(result.filePaths[0]);
  const isInstalledApp = app.isPackaged && !process.env.PORTABLE_EXECUTABLE_DIR;
  if (isInstalledApp) {
    const installDir = path.dirname(process.execPath);
    if (isPathInsideDirectory(chosenRoot, installDir)) {
      throw new Error("CANNOT_USE_INSTALL_DIR");
    }
  }

  const migrated = await databaseManager.migrateToDirectory(chosenRoot);
  if (isInstalledApp && storageIniPath) {
    writeConfiguredDataRoot(storageIniPath, chosenRoot);
  }
  const nextPrefsPath = path.join(
    path.dirname(migrated.health.storage.databasePath),
    "desktop-prefs.json",
  );
  prefsPath = nextPrefsPath;
  try {
    writeDesktopPreferences(nextPrefsPath, {
      theme: settings.theme,
      lastDatabasePath: null,
    });
  } catch {
    // ignore prefs write failure
  }

  return {
    cancelled: false,
    migrated: migrated.migrated,
    dataRoot: migrated.dataRoot,
    copiedBackups: migrated.copiedBackups,
    storage: migrated.health.storage,
    integrity: migrated.health.integrity,
  };
}

async function installDownloadedUpdate(): Promise<{
  started: boolean;
  action: "installer" | "reveal" | "releases";
}> {
  if (!updater) {
    throw new Error("UPDATER_UNAVAILABLE");
  }
  const status = updater.getStatus();
  if (
    status.state !== "downloaded" ||
    !status.downloadedFilePath ||
    !fs.existsSync(status.downloadedFilePath)
  ) {
    const url = updater.getReleasesUrl();
    await shell.openExternal(url);
    return { started: true, action: "releases" };
  }

  const downloadedPath = status.downloadedFilePath;
  if (status.edition === "portable") {
    shell.showItemInFolder(downloadedPath);
    return { started: true, action: "reveal" };
  }

  // Installer edition: flush unsaved edits, launch verified setup.exe detached, and exit gracefully
  setTimeout(() => {
    void (async () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        try {
          await Promise.race([
            mainWindow.webContents.executeJavaScript(
              `typeof window.__moriFlushBeforeClose === "function" ? window.__moriFlushBeforeClose() : true`,
              true,
            ),
            new Promise((resolve) => setTimeout(resolve, 3000)),
          ]);
        } catch {
          // proceed even if renderer does not respond
        }
      }
      const child = spawn(downloadedPath, [], {
        detached: true,
        stdio: "ignore",
      });
      child.unref();
      allowImmediateClose = true;
      shutdown();
    })();
  }, 150);

  return { started: true, action: "installer" };
}

async function openReleasesPage(): Promise<{ opened: boolean; url: string }> {
  const url =
    updater?.getReleasesUrl() ??
    "https://github.com/firstfaca/mori-diary/releases";
  await shell.openExternal(url);
  return { opened: true, url };
}

async function exportDirectoryDialog(
  format: ExportFileFormat,
): Promise<ExportDirectoryResult> {
  const options = {
    title:
      format === "txt" ? "选择 TXT 日记导出目录" : "选择 Markdown 导出目录",
    properties: ["openDirectory", "createDirectory"],
  } satisfies OpenDialogOptions;
  const result = mainWindow
    ? await dialog.showOpenDialog(mainWindow, options)
    : await dialog.showOpenDialog(options);

  if (result.canceled || result.filePaths.length === 0) {
    return { cancelled: true };
  }
  if (!databaseManager) {
    throw new Error("DATABASE_MANAGER_UNAVAILABLE");
  }
  const entries = databaseManager.current.list();
  const exported = exportEntriesToDirectory(
    entries,
    result.filePaths[0],
    format,
  );
  return {
    cancelled: false,
    exportedCount: exported.exportedCount,
    outputDirectory: exported.outputDirectory,
  };
}

async function exportPdfDialog(
  request: PdfExportRequest,
): Promise<ExportPdfResult> {
  if (!databaseManager) {
    throw new Error("DATABASE_MANAGER_UNAVAILABLE");
  }
  const entries = databaseManager.current.listForExport(request);
  if (entries.length === 0) {
    throw new Error("NO_ENTRIES_TO_EXPORT");
  }

  const settings = databaseManager.current.getSettings();
  const isEn = settings.locale === "en";
  const isSingle = Boolean(request.entryId);
  const firstDate = entries[0].entryDate;
  const lastDate = entries[entries.length - 1].entryDate;
  const spanMin = firstDate < lastDate ? firstDate : lastDate;
  const spanMax = firstDate < lastDate ? lastDate : firstDate;

  let defaultName: string;
  let bookTitle: string;
  let subtitle: string | undefined;

  if (isSingle) {
    defaultName = `${entries[0].entryDate}.pdf`;
    bookTitle =
      entries[0].title.trim() ||
      `${isEn ? "Mori Diary" : "Mori 日记"} · ${entries[0].entryDate}`;
  } else if (request.year) {
    defaultName = isEn
      ? `MoriDiary-${request.year}.pdf`
      : `Mori日记-${request.year}.pdf`;
    bookTitle = isEn
      ? `Mori Diary · ${request.year}`
      : `Mori 日记 · ${request.year} 年`;
    subtitle = `${spanMin} ${isEn ? "to" : "至"} ${spanMax}`;
  } else if (request.startDate || request.endDate) {
    defaultName = isEn
      ? `MoriDiary-${spanMin}_to_${spanMax}.pdf`
      : `Mori日记-${spanMin}_至_${spanMax}.pdf`;
    bookTitle = isEn ? "Mori Diary" : "Mori 日记";
    subtitle = `${spanMin} ${isEn ? "to" : "至"} ${spanMax}`;
  } else {
    defaultName = isEn
      ? `MoriDiary-Collection-${new Date().toISOString().slice(0, 10)}.pdf`
      : `Mori日记-合订本-${new Date().toISOString().slice(0, 10)}.pdf`;
    bookTitle = isEn ? "Mori Diary" : "Mori 日记";
    subtitle = `${spanMin} ${isEn ? "to" : "至"} ${spanMax}`;
  }

  const saveOptions = {
    title: isSingle
      ? isEn
        ? "Export Entry as PDF"
        : "导出单篇日记为 PDF"
      : isEn
        ? "Export PDF Diary Book"
        : "导出 PDF 日记本",
    defaultPath: defaultName,
    filters: [{ name: isEn ? "PDF Document" : "PDF 文档", extensions: ["pdf"] }],
  } satisfies SaveDialogOptions;

  const chosen = mainWindow
    ? await dialog.showSaveDialog(mainWindow, saveOptions)
    : await dialog.showSaveDialog(saveOptions);

  if (chosen.canceled || !chosen.filePath) {
    return { cancelled: true };
  }

  const html = renderEntriesToPrintHtml(entries, {
    bookTitle,
    subtitle,
    fontFamily: settings.fontFamily,
    locale: settings.locale,
    isSingleEntry: isSingle,
  });

  const tempHtmlPath = path.join(
    os.tmpdir(),
    `mori-pdf-${process.pid}-${Date.now()}.html`,
  );
  const pdfWindow = new BrowserWindow({
    show: false,
    width: 900,
    height: 1200,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  try {
    fs.writeFileSync(tempHtmlPath, html, "utf8");
    await pdfWindow.loadFile(tempHtmlPath);
    const pdfBuffer = await pdfWindow.webContents.printToPDF({
      pageSize: "A4",
      printBackground: true,
      margins: { top: 0.65, bottom: 0.72, left: 0.62, right: 0.62 },
      displayHeaderFooter: true,
      headerTemplate: "<div></div>",
      footerTemplate:
        '<div style="width:100%;text-align:center;font-size:9px;color:#8a8e85;font-family:Segoe UI,Microsoft YaHei,sans-serif;"><span class="pageNumber"></span> / <span class="totalPages"></span></div>',
    });

    const tmpPdfPath = `${chosen.filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPdfPath, pdfBuffer);
    fs.renameSync(tmpPdfPath, chosen.filePath);

    return {
      cancelled: false,
      exportedCount: entries.length,
      filePath: chosen.filePath,
    };
  } finally {
    if (!pdfWindow.isDestroyed()) {
      pdfWindow.destroy();
    }
    try {
      if (fs.existsSync(tempHtmlPath)) {
        fs.unlinkSync(tempHtmlPath);
      }
    } catch {
      // ignore temp cleanup failure
    }
  }
}
