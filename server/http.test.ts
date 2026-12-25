// @vitest-environment node

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { DiaryEntry } from "../src/domain/diary.js";
import { DiaryDatabase } from "./database.js";
import { createDiaryServer } from "./http.js";
import { resolveStoragePaths } from "./paths.js";

let temporaryRoot = "";
let database: DiaryDatabase;

beforeEach(() => {
  temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "mori-http-test-"));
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

describe("local HTTP service", () => {
  it("persists entries and exposes storage health, summaries, meta, and settings", async () => {
    const server = createDiaryServer({
      database,
      host: "127.0.0.1",
      port: 0,
    });
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const healthResponse = await fetch(`${baseUrl}/api/health`);
      expect(await healthResponse.json()).toMatchObject({
        status: "ok",
        integrity: "ok",
        storage: {
          schemaVersion: 4,
          journalMode: "WAL",
          entryCount: 0,
        },
      });

      const entry: DiaryEntry = {
        id: "http-entry",
        entryDate: "2026-06-14",
        writtenAt: null,
        title: "HTTP 集成测试",
        bodyMd: "虚构内容包含青石路。",
        isFavorite: false,
        tags: ["测试"],
        createdAt: "2026-06-14T10:00:00.000+08:00",
        updatedAt: "2026-06-14T10:00:00.000+08:00",
        deletedAt: null,
        importFingerprint: null,
      };
      const createResponse = await fetch(`${baseUrl}/api/entries`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: baseUrl,
        },
        body: JSON.stringify(entry),
      });
      expect(createResponse.status).toBe(201);

      const summariesRes = await fetch(
        `${baseUrl}/api/entries/summaries?q=${encodeURIComponent("青石路")}`,
      );
      expect(await summariesRes.json()).toMatchObject({
        entries: [{ id: "http-entry", title: "HTTP 集成测试" }],
      });

      const metaRes = await fetch(`${baseUrl}/api/meta`);
      expect(await metaRes.json()).toMatchObject({
        meta: { counts: { all: 1 } },
      });

      const singleRes = await fetch(`${baseUrl}/api/entries/http-entry`);
      expect(await singleRes.json()).toMatchObject({
        entry: { id: "http-entry", bodyMd: "虚构内容包含青石路。" },
      });

      const pdfRes = await fetch(`${baseUrl}/api/export/pdf`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: baseUrl },
        body: JSON.stringify({ entryId: "http-entry" }),
      });
      expect(pdfRes.status).toBe(200);
      expect(await pdfRes.json()).toMatchObject({
        cancelled: false,
        exportedCount: 1,
        html: expect.stringContaining("HTTP 集成测试"),
      });
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }
  });

  it("enforces session token, exact port Origin check, and injects token meta into index.html", async () => {
    const staticDir = path.join(temporaryRoot, "static");
    fs.mkdirSync(path.join(staticDir, "sub"), { recursive: true });
    fs.writeFileSync(
      path.join(staticDir, "index.html"),
      "<!doctype html><html><head><title>Mori</title></head><body></body></html>",
      "utf8",
    );

    const token = "secret-session-token-123456";
    const server = createDiaryServer({
      database,
      host: "127.0.0.1",
      port: 0,
      staticDirectory: staticDir,
      authToken: token,
    });
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      // Index HTML gets session token meta tag
      const htmlRes = await fetch(`${baseUrl}/`);
      const html = await htmlRes.text();
      expect(html).toContain(`<meta name="mori-token" content="${token}" />`);

      // Directory request safely falls back to index.html without EISDIR crash
      const dirRes = await fetch(`${baseUrl}/sub`);
      expect(dirRes.status).toBe(200);

      // Malformed percent encoding returns 400 safely
      const badUri = await fetch(`${baseUrl}/%E0%A4%A`);
      expect(badUri.status).toBe(400);

      // Missing token is rejected
      const noToken = await fetch(`${baseUrl}/api/health`);
      expect(noToken.status).toBe(403);

      // Cross-port localhost origin is rejected even with valid token
      const crossPort = await fetch(`${baseUrl}/api/backups`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://127.0.0.1:9999",
          "X-Mori-Token": token,
        },
        body: "{}",
      });
      expect(crossPort.status).toBe(403);

      // Matching origin + valid token succeeds
      const okRes = await fetch(`${baseUrl}/api/health`, {
        headers: {
          Origin: baseUrl,
          "X-Mori-Token": token,
        },
      });
      expect(okRes.status).toBe(200);
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }
  });

  it("serves diary statistics with streaks and hourly distribution", async () => {
    database.create({
      id: "stats-entry",
      entryDate: "2026-06-14",
      writtenAt: "2026-06-14T06:30:00+08:00",
      title: "stats",
      bodyMd: "A B C",
      isFavorite: false,
      tags: [],
      createdAt: "2026-06-14T10:00:00.000+08:00",
      updatedAt: "2026-06-14T10:00:00.000+08:00",
      deletedAt: null,
      importFingerprint: null,
    });
    const server = createDiaryServer({
      database,
      host: "127.0.0.1",
      port: 0,
    });
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const port = (server.address() as AddressInfo).port;

    try {
      const response = await fetch(
        `http://127.0.0.1:${port}/api/stats?start=2026-06-01&end=2026-06-30`,
      );
      expect(await response.json()).toMatchObject({
        statistics: {
          totalCharacterCount: 3,
          entryCount: 1,
          longestStreak: 1,
          days: [
            {
              date: "2026-06-14",
              characterCount: 3,
              writtenAtMinutes: 390,
            },
          ],
        },
      });
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }
  });
});
