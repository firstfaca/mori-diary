import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  resolveStoragePaths,
  resolveStoragePathsForDatabase,
} from "./paths.js";

describe("storage paths", () => {
  it("stores data under the current working directory by default", () => {
    const paths = resolveStoragePaths(undefined);

    expect(paths.rootDirectory).toBe(path.resolve(process.cwd()));
    expect(paths.databasePath).toBe(
      path.resolve(process.cwd(), "data", "mori.db"),
    );
    expect(paths.backupDirectory).toBe(
      path.resolve(process.cwd(), "backups"),
    );
  });

  it("keeps MORI_DATA_DIR overrides available", () => {
    const paths = resolveStoragePaths("relative-storage");

    expect(paths.rootDirectory).toBe(
      path.resolve(process.cwd(), "relative-storage"),
    );
  });

  it("avoids nesting backups/backups when opening a backup snapshot file", () => {
    const snapshotPath = path.resolve(
      process.cwd(),
      "backups",
      "mori-2026-12-20-manual.db",
    );
    const paths = resolveStoragePathsForDatabase(snapshotPath);

    expect(paths.backupDirectory).toBe(path.resolve(process.cwd(), "backups"));
  });

  it("uses sibling backups folder when opening a database inside data/", () => {
    const dbPath = path.resolve(process.cwd(), "other-root", "data", "mori.db");
    const paths = resolveStoragePathsForDatabase(dbPath);

    expect(paths.backupDirectory).toBe(
      path.resolve(process.cwd(), "other-root", "backups"),
    );
  });
});
