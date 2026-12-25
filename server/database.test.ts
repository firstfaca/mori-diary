// @vitest-environment node

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import SqliteDatabase from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { DiaryEntry } from "../src/domain/diary.js";
import { DiaryDatabase } from "./database.js";
import { resolveStoragePaths } from "./paths.js";

let temporaryRoot = "";
let database: DiaryDatabase;

function entry(
  id: string,
  overrides: Partial<DiaryEntry> = {},
): DiaryEntry {
  const timestamp = "2026-06-14T10:00:00.000+08:00";
  return {
    id,
    entryDate: "2026-06-14",
    writtenAt: null,
    title: "虚构测试日记",
    bodyMd: "今天完成了 SQLite 存储测试。",
    isFavorite: false,
    tags: ["测试", "数据库"],
    createdAt: timestamp,
    updatedAt: timestamp,
    deletedAt: null,
    importFingerprint: null,
    ...overrides,
  };
}

beforeEach(() => {
  temporaryRoot = fs.mkdtempSync(
    path.join(os.tmpdir(), "mori-database-test-"),
  );
  database = new DiaryDatabase(resolveStoragePaths(temporaryRoot));
});

afterEach(() => {
  database.close();
  const resolved = path.resolve(temporaryRoot);
  const tempRoot = path.resolve(os.tmpdir());
  if (!resolved.startsWith(`${tempRoot}${path.sep}`)) {
    throw new Error(`Refusing to remove non-temporary path: ${resolved}`);
  }
  fs.rmSync(resolved, { recursive: true, force: true });
});

describe("DiaryDatabase", () => {
  it("creates a WAL database at schema v4 and persists entries across restarts", () => {
    const paths = resolveStoragePaths(temporaryRoot);
    database.create(entry("persisted"));

    expect(database.getStorageInfo()).toMatchObject({
      entryCount: 1,
      journalMode: "WAL",
      schemaVersion: 4,
    });
    expect(database.integrityCheck(true)).toBe("ok");
    database.close();

    database = new DiaryDatabase(paths);
    expect(database.list()).toHaveLength(1);
    expect(database.list()[0].title).toBe("虚构测试日记");
  });

  it("keeps tags and search index in sync with edits and supports multi-keyword search", () => {
    database.create(entry("searchable"));

    expect(database.list("SQLite")).toHaveLength(1);
    expect(database.list("数据库")).toHaveLength(1);
    expect(database.list("SQLite 测试")).toHaveLength(1);
    expect(database.list("SQLite 不存在的词")).toHaveLength(0);

    database.save({
      id: "searchable",
      entryDate: "2026-06-14",
      writtenAt: null,
      title: "修改后的标题",
      bodyMd: "新的正文包含青石路和晚风这两个关键词，还有反斜杠 C:\\test。",
      isFavorite: true,
      tags: ["散步"],
    });

    expect(database.list("青石路 晚风")[0]).toMatchObject({
      title: "修改后的标题",
      isFavorite: true,
      tags: ["散步"],
    });
    expect(database.list("C:\\")).toHaveLength(1);
    expect(database.list("SQLite")).toHaveLength(0);
    expect(database.list("散步")).toHaveLength(1);

    const summaries = database.listSummaries({ q: "青石路", year: 2026 });
    expect(summaries).toHaveLength(1);
    expect(summaries[0].matchSnippet).toContain("青石路");
  });

  it("updates writtenAt from a trailing timestamp and rejects invalid time strings safely", () => {
    database.create(entry("written-at", { entryDate: "2026-06-15" }));

    const saved = database.save({
      id: "written-at",
      entryDate: "2026-06-15",
      writtenAt: null,
      title: "界面保存",
      bodyMd: "界面中补充落笔时间。\n[04:05:06]",
      isFavorite: false,
      tags: ["保存"],
    });

    expect(saved.writtenAt).toMatch(/^2026-06-15T04:05:06[+-]\d{2}:\d{2}$/);

    // Invalid timestamp in body should safely parse to null without crashing stats
    const invalidTime = database.save({
      id: "written-at",
      entryDate: "2026-06-15",
      writtenAt: null,
      title: "界面保存",
      bodyMd: "误写时间。\n[25:99:99]",
      isFavorite: false,
      tags: ["保存"],
    });
    expect(invalidTime.writtenAt).toBeNull();
    expect(database.getStatistics().days[0].writtenAtMinutes).toBeNull();
  });

  it("summarizes body characters, streaks, hourly distribution and writing times", () => {
    database.create(
      entry("stats-one", {
        entryDate: "2026-06-10",
        writtenAt: "2026-06-10T04:05:06+08:00",
        bodyMd: "Hello 世界\n ",
      }),
    );
    database.create(
      entry("stats-two", {
        entryDate: "2026-06-11",
        writtenAt: "2026-06-11T22:30:00+08:00",
        bodyMd: "A B C",
      }),
    );
    database.create(
      entry("stats-trash", {
        entryDate: "2026-06-12",
        bodyMd: "deleted",
        deletedAt: "2026-06-12T00:00:00.000+08:00",
      }),
    );

    const statistics = database.getStatistics({
      startDate: "2026-06-10",
      endDate: "2026-06-11",
    });

    expect(statistics).toMatchObject({
      startDate: "2026-06-10",
      endDate: "2026-06-11",
      entryCount: 2,
      activeDayCount: 2,
      totalCharacterCount: 10,
      longestStreak: 2,
      availableYears: [2026],
      maxCharacterDay: {
        date: "2026-06-10",
        characterCount: 7,
        writtenAtMinutes: 245,
      },
    });
    expect(statistics.hourlyDistribution[4]).toBe(1);
    expect(statistics.hourlyDistribution[22]).toBe(1);
  });

  it("rejects duplicate active entry dates at both app and database levels", () => {
    database.create(entry("first", { entryDate: "2026-06-16" }));

    expect(() =>
      database.create(entry("second", { entryDate: "2026-06-16" })),
    ).toThrow("ENTRY_DATE_EXISTS");

    database.create(entry("third", { entryDate: "2026-06-17" }));
    expect(() =>
      database.save({
        id: "third",
        entryDate: "2026-06-16",
        writtenAt: null,
        title: "重复日期",
        bodyMd: "尝试改到已有日期。",
        isFavorite: false,
        tags: [],
      }),
    ).toThrow("ENTRY_DATE_EXISTS");
  });

  it("records revision history and safely restores a previous version", () => {
    database.create(
      entry("rev-entry", {
        entryDate: "2026-06-20",
        title: "初始标题",
        bodyMd: "第一版内容",
      }),
    );
    database.save({
      id: "rev-entry",
      entryDate: "2026-06-20",
      writtenAt: null,
      title: "第二版标题",
      bodyMd: "第二版内容",
      isFavorite: false,
      tags: ["测试"],
    });

    const revisions = database.listRevisions("rev-entry");
    expect(revisions).toHaveLength(1);
    expect(revisions[0].bodyMd).toBe("第一版内容");

    const restored = database.restoreRevision("rev-entry", revisions[0].id);
    expect(restored.bodyMd).toBe("第一版内容");
    expect(restored.title).toBe("初始标题");

    // Current state before rollback was also preserved as a new revision!
    const afterRevisions = database.listRevisions("rev-entry");
    expect(afterRevisions).toHaveLength(2);
    expect(afterRevisions[0].bodyMd).toBe("第二版内容");
  });

  it("supports renaming, merging, and deleting tags while keeping search index synced", () => {
    database.create(
      entry("tag-1", { entryDate: "2026-07-01", tags: ["旧标签", "共有"] }),
    );
    database.create(
      entry("tag-2", { entryDate: "2026-07-02", tags: ["目标标签"] }),
    );

    database.renameTag("旧标签", "目标标签");
    expect(database.getById("tag-1").tags).toEqual(["共有", "目标标签"]);
    expect(database.list("目标标签")).toHaveLength(2);

    database.deleteTag("共有");
    expect(database.getById("tag-1").tags).toEqual(["目标标签"]);
  });

  it("serves On This Day, random entries, library meta, and persisted settings", () => {
    database.create(entry("y2022", { entryDate: "2022-12-20", bodyMd: "2022 年今天" }));
    database.create(entry("y2024", { entryDate: "2024-12-20", bodyMd: "2024 年今天" }));
    database.create(entry("y2026", { entryDate: "2026-12-20", bodyMd: "今年今天" }));

    const onThisDay = database.getOnThisDay("2026-12-20");
    expect(onThisDay.map((i) => i.yearsAgo)).toEqual([2, 4]);
    expect(database.getRandomEntry("y2026")?.id).not.toBe("y2026");

    const meta = database.getLibraryMeta("2026-12-20");
    expect(meta.counts.all).toBe(3);
    expect(meta.counts.today).toBe(1);
    expect(meta.availableYears).toEqual([2026, 2024, 2022]);

    const updated = database.updateSettings({
      theme: "dark",
      fontFamily: "kai",
      fontSize: 18,
    });
    expect(updated).toMatchObject({ theme: "dark", fontFamily: "kai", fontSize: 18 });
    expect(database.getSettings()).toMatchObject({ theme: "dark", fontFamily: "kai", fontSize: 18 });
  });

  it("imports a batch atomically and skips duplicate fingerprints and dates", () => {
    const first = entry("first", { importFingerprint: "same-content" });
    const second = entry("second", { importFingerprint: "same-content" });

    expect(
      database.importMany([
        {
          entry: first,
          source: {
            relativePath: "2026-6/first.txt",
            modifiedAt: "2026-06-14T01:00:00.000Z",
            byteLength: 120,
          },
        },
        {
          entry: second,
          source: {
            relativePath: "2026-6/second.txt",
            modifiedAt: "2026-06-14T01:01:00.000Z",
            byteLength: 120,
          },
        },
      ]),
    ).toEqual({
      imported: 1,
      skipped: 1,
    });
    expect(database.list()).toHaveLength(1);
  });

  it("migrates a v3 database to v4 with pre-upgrade backup and backfills char_count/excerpt", () => {
    const paths = resolveStoragePaths(temporaryRoot);
    database.create(entry("v3-entry", { bodyMd: "测试升级前正文。\n[01:02:03]" }));
    database.close();

    // Simulate a v3 database before migration 4 ran
    const raw = new SqliteDatabase(paths.databasePath);
    raw.exec("DELETE FROM schema_migrations WHERE version = 4");
    raw.exec("UPDATE entries SET char_count = 0, excerpt = ''");
    raw.close();

    database = new DiaryDatabase(paths);
    const summaries = database.listSummaries({ kind: "all" });
    expect(summaries[0].charCount).toBeGreaterThan(0);
    expect(summaries[0].excerpt).toContain("测试升级前正文");
    expect(
      fs
        .readdirSync(paths.backupDirectory)
        .some((name) => name.includes("before-v4-schema-upgrade")),
    ).toBe(true);
  });

  it("supports trash, restore, permanent deletion, and daily auto-backup rotation", async () => {
    database.create(entry("trash-test"));
    database.softDelete("trash-test");
    expect(database.list()[0].deletedAt).not.toBeNull();

    database.restore("trash-test");
    expect(database.list()[0].deletedAt).toBeNull();

    const daily = await database.ensureDailyBackup(14);
    expect(daily.createdPath).not.toBeNull();
    expect(fs.existsSync(daily.createdPath!)).toBe(true);

    // Ensure no leftover .tmp / -shm / -wal sidecar files remain in backups/
    const backupFiles = fs.readdirSync(database.backupDirectory);
    expect(
      backupFiles.filter((name) => /(?:\.tmp|-wal|-shm)$/i.test(name)),
    ).toEqual([]);

    // Snapshot itself is standalone DELETE mode (opening read-only creates no sidecars)
    const inspectDb = new SqliteDatabase(daily.createdPath!, { readonly: true });
    expect(inspectDb.pragma("journal_mode", { simple: true })).toBe("delete");
    inspectDb.close();
    expect(
      fs
        .readdirSync(database.backupDirectory)
        .filter((name) => /(?:\.tmp|-wal|-shm)$/i.test(name)),
    ).toEqual([]);

    // Calling again on the same day does not create a duplicate auto-daily backup
    const secondDaily = await database.ensureDailyBackup(14);
    expect(secondDaily.createdPath).toBeNull();

    database.permanentlyDelete("trash-test");
    expect(database.list()).toEqual([]);
  });
});
