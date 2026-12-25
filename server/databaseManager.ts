import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import type { StorageInfo } from "../src/domain/diary.js";
import { DiaryDatabase } from "./database.js";
import {
  resolveStoragePaths,
  resolveStoragePathsForDatabase,
  type StoragePaths,
} from "./paths.js";

export interface DatabaseHealth {
  storage: StorageInfo;
  integrity: string;
}

export interface DataDirectoryMigrationResult {
  health: DatabaseHealth;
  migrated: boolean;
  dataRoot: string;
  copiedBackups: number;
}

const databaseExtensions = new Set([".db", ".sqlite", ".sqlite3"]);

export class DatabaseManager {
  private database: DiaryDatabase;
  private currentPaths: StoragePaths;
  private defaultDatabasePath: string;
  private readonly onDatabaseChanged?: (databasePath: string) => void;

  constructor(
    initialPaths: StoragePaths,
    options: {
      defaultDatabasePath?: string;
      onDatabaseChanged?: (databasePath: string) => void;
    } = {},
  ) {
    this.defaultDatabasePath = path.resolve(
      options.defaultDatabasePath ?? initialPaths.databasePath,
    );
    this.onDatabaseChanged = options.onDatabaseChanged;
    this.currentPaths = initialPaths;
    this.database = new DiaryDatabase(initialPaths);
  }

  get current(): DiaryDatabase {
    return this.database;
  }

  getHealth(deep = false): DatabaseHealth {
    const storage = this.database.getStorageInfo();
    return {
      storage: {
        ...storage,
        isDefaultDatabase: samePath(
          storage.databasePath,
          this.defaultDatabasePath,
        ),
      },
      integrity: this.database.integrityCheck(deep),
    };
  }

  openDatabaseFile(databasePath: string): DatabaseHealth {
    const paths = resolveStoragePathsForDatabase(databasePath);
    ensureSupportedDatabasePath(paths.databasePath);

    if (samePath(paths.databasePath, this.database.databasePath)) {
      return this.getHealth();
    }

    ensureWritableDatabaseDirectory(paths.dataDirectory, paths.databasePath);
    validateExistingMoriDatabase(paths.databasePath);
    const nextDatabase = new DiaryDatabase(paths);
    try {
      const integrity = nextDatabase.integrityCheck(true);
      if (integrity !== "ok") {
        throw new Error(`DATABASE_INTEGRITY_FAILED: ${integrity}`);
      }
    } catch (error) {
      nextDatabase.close();
      throw error;
    }

    const previousDatabase = this.database;
    this.database = nextDatabase;
    this.currentPaths = paths;
    previousDatabase.close();
    this.onDatabaseChanged?.(paths.databasePath);
    return this.getHealth();
  }

  openDefaultDatabase(): DatabaseHealth {
    return this.openDatabaseFile(this.defaultDatabasePath);
  }

  /**
   * Safely migrates (or switches) the active Mori data root to `targetRoot`.
   * - If `<targetRoot>/data/mori.db` already exists, validates & switches without overwriting it.
   * - Otherwise creates a verified standalone SQLite copy + copies existing `.db` snapshots,
   *   keeping the original folder intact as a fallback safety copy.
   */
  async migrateToDirectory(
    targetRoot: string,
  ): Promise<DataDirectoryMigrationResult> {
    const resolvedRoot = path.resolve(targetRoot);
    const targetPaths = resolveStoragePaths(resolvedRoot);

    if (samePath(targetPaths.databasePath, this.database.databasePath)) {
      return {
        health: this.getHealth(),
        migrated: false,
        dataRoot: resolvedRoot,
        copiedBackups: 0,
      };
    }

    fs.mkdirSync(targetPaths.dataDirectory, { recursive: true });
    fs.mkdirSync(targetPaths.backupDirectory, { recursive: true });
    verifyDirectoryWritable(targetPaths.dataDirectory);
    verifyDirectoryWritable(targetPaths.backupDirectory);

    const hasExistingTargetDb =
      fs.existsSync(targetPaths.databasePath) &&
      fs.statSync(targetPaths.databasePath).size > 0;

    let copiedBackups = 0;
    if (hasExistingTargetDb) {
      validateExistingMoriDatabase(targetPaths.databasePath);
      verifyDatabaseIntegrity(targetPaths.databasePath);
    } else {
      await this.database.exportStandaloneCopy(targetPaths.databasePath);
      const oldBackupDir = path.resolve(this.database.backupDirectory);
      if (
        fs.existsSync(oldBackupDir) &&
        !samePath(oldBackupDir, targetPaths.backupDirectory)
      ) {
        for (const item of fs.readdirSync(oldBackupDir, {
          withFileTypes: true,
        })) {
          if (!item.isFile() || !item.name.toLocaleLowerCase().endsWith(".db")) {
            continue;
          }
          const src = path.join(oldBackupDir, item.name);
          const dst = path.join(targetPaths.backupDirectory, item.name);
          if (!fs.existsSync(dst)) {
            fs.copyFileSync(src, dst);
            copiedBackups += 1;
          }
        }
      }
    }

    const nextDatabase = new DiaryDatabase(targetPaths);
    try {
      const integrity = nextDatabase.integrityCheck(true);
      if (integrity !== "ok") {
        throw new Error(`DATABASE_INTEGRITY_FAILED: ${integrity}`);
      }
    } catch (error) {
      nextDatabase.close();
      throw error;
    }

    const previousDatabase = this.database;
    this.database = nextDatabase;
    this.currentPaths = targetPaths;
    this.defaultDatabasePath = path.resolve(targetPaths.databasePath);
    previousDatabase.close();
    this.onDatabaseChanged?.(targetPaths.databasePath);

    return {
      health: this.getHealth(),
      migrated: !hasExistingTargetDb,
      dataRoot: resolvedRoot,
      copiedBackups,
    };
  }

  async restoreFromBackupFile(
    fileName: string,
  ): Promise<{ health: DatabaseHealth; safetyBackupPath: string }> {
    const safeName = path.basename(fileName);
    if (safeName !== fileName || !safeName.toLocaleLowerCase().endsWith(".db")) {
      throw new Error("INVALID_BACKUP_FILENAME");
    }

    const backupDir = path.resolve(this.database.backupDirectory);
    const backupPath = path.resolve(backupDir, safeName);
    if (
      !backupPath.startsWith(`${backupDir}${path.sep}`) ||
      !fs.existsSync(backupPath)
    ) {
      throw new Error("BACKUP_NOT_FOUND");
    }

    validateExistingMoriDatabase(backupPath);
    verifyDatabaseIntegrity(backupPath);

    const safetyBackupPath = await this.database.createBackup(
      "before-snapshot-restore",
    );
    const targetPaths = this.currentPaths;
    const stagedPath = `${targetPaths.databasePath}.restoring.${process.pid}.tmp`;

    const sourceDb = new Database(backupPath, {
      readonly: true,
      fileMustExist: true,
    });
    try {
      await sourceDb.backup(stagedPath);
    } finally {
      sourceDb.close();
    }
    const stagedDb = new Database(stagedPath);
    try {
      stagedDb.pragma("journal_mode = DELETE");
      const integrity = stagedDb.pragma("integrity_check", {
        simple: true,
      }) as string;
      if (integrity !== "ok") {
        throw new Error(`DATABASE_INTEGRITY_FAILED: ${integrity}`);
      }
    } finally {
      stagedDb.close();
    }
    removeSidecarFiles(stagedPath);

    const previousBackup = `${targetPaths.databasePath}.rollback.${process.pid}.tmp`;
    this.database.close();

    try {
      if (fs.existsSync(targetPaths.databasePath)) {
        fs.renameSync(targetPaths.databasePath, previousBackup);
      }
      removeSidecarFiles(targetPaths.databasePath);
      fs.renameSync(stagedPath, targetPaths.databasePath);

      const reopened = new DiaryDatabase(targetPaths);
      const integrity = reopened.integrityCheck(true);
      if (integrity !== "ok") {
        reopened.close();
        throw new Error(`RESTORED_DATABASE_INTEGRITY_FAILED: ${integrity}`);
      }
      this.database = reopened;
      try {
        if (fs.existsSync(previousBackup)) {
          fs.unlinkSync(previousBackup);
        }
        removeSidecarFiles(previousBackup);
      } catch {
        // ignore rollback cleanup failure
      }
      return { health: this.getHealth(), safetyBackupPath };
    } catch (error) {
      try {
        if (fs.existsSync(stagedPath)) {
          fs.unlinkSync(stagedPath);
        }
        removeSidecarFiles(stagedPath);
        if (fs.existsSync(previousBackup)) {
          removeSidecarFiles(targetPaths.databasePath);
          fs.renameSync(previousBackup, targetPaths.databasePath);
        }
      } catch {
        // best-effort rollback
      }
      this.database = new DiaryDatabase(targetPaths);
      throw error;
    }
  }

  close(): void {
    this.database.close();
  }
}

function ensureSupportedDatabasePath(databasePath: string): void {
  const extension = path.extname(databasePath).toLocaleLowerCase();
  if (!databaseExtensions.has(extension)) {
    throw new Error("INVALID_DATABASE_EXTENSION");
  }
}

function ensureWritableDatabaseDirectory(
  directory: string,
  databasePath: string,
): void {
  if (fs.existsSync(databasePath)) {
    try {
      fs.accessSync(databasePath, fs.constants.R_OK | fs.constants.W_OK);
    } catch {
      throw new Error("DATABASE_READ_ONLY");
    }
  }
  if (fs.existsSync(directory)) {
    try {
      fs.accessSync(directory, fs.constants.W_OK);
    } catch {
      throw new Error("DATABASE_DIRECTORY_READ_ONLY");
    }
  }
}

function validateExistingMoriDatabase(databasePath: string): void {
  if (!fs.existsSync(databasePath) || fs.statSync(databasePath).size === 0) {
    return;
  }

  const db = new Database(databasePath, {
    readonly: true,
    fileMustExist: true,
  });
  try {
    const rows = db
      .prepare(
        `SELECT name
         FROM sqlite_master
         WHERE type = 'table'
           AND name IN ('entries', 'schema_migrations')`,
      )
      .all() as Array<{ name: string }>;
    const tableNames = new Set(rows.map((row) => row.name));
    if (!tableNames.has("entries") || !tableNames.has("schema_migrations")) {
      throw new Error("NOT_MORI_DATABASE");
    }
  } finally {
    db.close();
  }
}

function verifyDatabaseIntegrity(databasePath: string): void {
  const db = new Database(databasePath, {
    readonly: true,
    fileMustExist: true,
  });
  try {
    const result = db.pragma("integrity_check", { simple: true }) as string;
    if (result !== "ok") {
      throw new Error(`DATABASE_INTEGRITY_FAILED: ${result}`);
    }
  } finally {
    db.close();
  }
}

function removeSidecarFiles(databasePath: string): void {
  for (const suffix of ["-wal", "-shm"]) {
    const sidecar = `${databasePath}${suffix}`;
    try {
      if (fs.existsSync(sidecar)) {
        fs.unlinkSync(sidecar);
      }
    } catch {
      // ignore
    }
  }
}

function verifyDirectoryWritable(directory: string): void {
  const probe = path.join(directory, `.mori-write-check-${process.pid}.tmp`);
  try {
    fs.writeFileSync(probe, "ok", "utf8");
    fs.unlinkSync(probe);
  } catch {
    throw new Error("DATABASE_DIRECTORY_READ_ONLY");
  }
}

function samePath(left: string, right: string): boolean {
  return (
    path.resolve(left).toLocaleLowerCase() ===
    path.resolve(right).toLocaleLowerCase()
  );
}
