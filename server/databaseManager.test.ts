// @vitest-environment node

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import SqliteDatabase from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { DiaryEntry } from "../src/domain/diary.js";
import { DatabaseManager } from "./databaseManager.js";
import {
  resolveStoragePaths,
  resolveStoragePathsForDatabase,
} from "./paths.js";

let temporaryRoot = "";
let manager: DatabaseManager;

function entry(id: string, entryDate: string): DiaryEntry {
  const timestamp = "2026-06-14T10:00:00.000+08:00";
  return {
    id,
    entryDate,
    writtenAt: null,
    title: id,
    bodyMd: `body ${id}`,
    isFavorite: false,
    tags: [],
    createdAt: timestamp,
    updatedAt: timestamp,
    deletedAt: null,
    importFingerprint: null,
  };
}

beforeEach(() => {
  temporaryRoot = fs.mkdtempSync(
    path.join(os.tmpdir(), "mori-database-manager-test-"),
  );
  manager = new DatabaseManager(
    resolveStoragePaths(path.join(temporaryRoot, "one")),
  );
});

afterEach(() => {
  manager.close();
  const resolved = path.resolve(temporaryRoot);
  const tempRoot = path.resolve(os.tmpdir());
  if (!resolved.startsWith(`${tempRoot}${path.sep}`)) {
    throw new Error(`Refusing to remove non-temporary path: ${resolved}`);
  }
  fs.rmSync(resolved, { recursive: true, force: true });
});

describe("DatabaseManager", () => {
  it("switches the current database without losing the previous database", () => {
    const firstPath = manager.current.databasePath;
    manager.current.create(entry("first", "2026-06-10"));

    const secondPath = path.join(temporaryRoot, "two", "custom.db");
    const opened = manager.openDatabaseFile(secondPath);
    expect(opened.storage.databasePath).toBe(
      resolveStoragePathsForDatabase(secondPath).databasePath,
    );
    expect(opened.storage.isDefaultDatabase).toBe(false);
    expect(manager.current.list()).toEqual([]);

    manager.current.create(entry("second", "2026-06-11"));
    const back = manager.openDefaultDatabase();

    expect(back.storage.databasePath).toBe(firstPath);
    expect(back.storage.isDefaultDatabase).toBe(true);
    expect(manager.current.list().map((item) => item.id)).toEqual(["first"]);
  });

  it("keeps the current database when a non-Mori SQLite file is rejected", () => {
    manager.current.create(entry("kept", "2026-06-10"));
    const invalidPath = path.join(temporaryRoot, "notes.db");
    const rawDatabase = new SqliteDatabase(invalidPath);
    rawDatabase.exec("CREATE TABLE notes(id TEXT PRIMARY KEY)");
    rawDatabase.close();

    expect(() => manager.openDatabaseFile(invalidPath)).toThrow(
      "NOT_MORI_DATABASE",
    );
    expect(manager.current.list().map((item) => item.id)).toEqual(["kept"]);
  });

  it("restores from a verified SQLite backup while creating a safety backup first", async () => {
    manager.current.create(entry("before", "2026-06-10"));
    const backupPath = await manager.current.createBackup("manual");
    const backupFileName = path.basename(backupPath);

    manager.current.create(entry("after", "2026-06-11"));
    expect(manager.current.list()).toHaveLength(2);

    const restored = await manager.restoreFromBackupFile(backupFileName);
    expect(restored.health.integrity).toBe("ok");
    expect(fs.existsSync(restored.safetyBackupPath)).toBe(true);
    expect(manager.current.list().map((item) => item.id)).toEqual(["before"]);
  });

  it("rejects path traversal in snapshot restore filenames", async () => {
    await expect(
      manager.restoreFromBackupFile("../data/mori.db"),
    ).rejects.toThrow("INVALID_BACKUP_FILENAME");
  });

  it("migrates database and backups to a new data root while keeping original untouched", async () => {
    const oldDbPath = manager.current.databasePath;
    manager.current.create(entry("first", "2026-06-10"));
    manager.current.create(entry("second", "2026-06-11"));
    const snapshotPath = await manager.current.createBackup("manual");
    const snapshotName = path.basename(snapshotPath);

    const newRoot = path.join(temporaryRoot, "custom-visible-dir");
    const result = await manager.migrateToDirectory(newRoot);

    expect(result.migrated).toBe(true);
    expect(result.copiedBackups).toBe(1);
    expect(result.health.integrity).toBe("ok");
    expect(result.health.storage.isDefaultDatabase).toBe(true);
    expect(result.health.storage.databasePath).toBe(
      path.join(newRoot, "data", "mori.db"),
    );
    expect(fs.existsSync(path.join(newRoot, "backups", snapshotName))).toBe(true);
    // Original database remains untouched as fallback
    expect(fs.existsSync(oldDbPath)).toBe(true);
    expect(manager.current.list()).toHaveLength(2);
  });

  it("switches to an existing Mori data folder without overwriting its entries", async () => {
    manager.current.create(entry("old-root", "2026-06-10"));

    const existingRoot = path.join(temporaryRoot, "existing-root");
    const existingManager = new DatabaseManager(resolveStoragePaths(existingRoot));
    existingManager.current.create(entry("preexisting", "2026-07-01"));
    existingManager.close();

    const result = await manager.migrateToDirectory(existingRoot);
    expect(result.migrated).toBe(false);
    expect(manager.current.list().map((item) => item.id)).toEqual(["preexisting"]);
  });
});
