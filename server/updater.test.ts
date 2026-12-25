// @vitest-environment node

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { AppUpdater, compareSemver } from "./updater.js";

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("AppUpdater", () => {
  it("compares semantic versions accurately", () => {
    expect(compareSemver("1.1.0", "1.0.0")).toBe(1);
    expect(compareSemver("v1.10.0", "v1.2.0")).toBe(1);
    expect(compareSemver("1.1.0", "1.1.0")).toBe(0);
    expect(compareSemver("1.0.9", "1.1.0")).toBe(-1);
  });

  it("detects newer release, downloads asset, and verifies SHA-256 checksum", async () => {
    const downloadDir = fs.mkdtempSync(path.join(os.tmpdir(), "mori-upd-"));
    tempDirs.push(downloadDir);

    const payload = Buffer.from("fake-setup-exe-binary-payload-v1.2.0", "utf8");
    const sha256 = crypto.createHash("sha256").update(payload).digest("hex");

    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("release-manifest.json")) {
        return new Response(
          JSON.stringify({
            version: "1.2.0",
            tag: "v1.2.0",
            publishedAt: "2026-12-26T00:00:00Z",
            notesUrl: "https://github.com/firstfaca/mori-diary/releases/tag/v1.2.0",
            installer: {
              fileName: "MoriDiary-1.2.0-setup.exe",
              sha256,
              url: "https://example.invalid/MoriDiary-1.2.0-setup.exe",
              sizeBytes: payload.length,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(payload, {
        status: 200,
        headers: { "Content-Length": String(payload.length) },
      });
    };

    const updater = new AppUpdater({
      currentVersion: "1.1.0",
      edition: "installer",
      downloadDirectory: downloadDir,
      fetchImpl: mockFetch,
    });

    const checked = await updater.checkForUpdates();
    expect(checked.state).toBe("available");
    expect(checked.latestVersion).toBe("1.2.0");

    const downloaded = await updater.downloadUpdateAndWait();
    expect(downloaded.state).toBe("downloaded");
    expect(downloaded.downloadPercent).toBe(100);
    expect(downloaded.downloadedFilePath).toBe(
      path.join(downloadDir, "MoriDiary-1.2.0-setup.exe"),
    );
    expect(fs.readFileSync(downloaded.downloadedFilePath!)).toEqual(payload);
  });

  it("rejects and deletes downloaded files whose SHA-256 does not match the manifest", async () => {
    const downloadDir = fs.mkdtempSync(path.join(os.tmpdir(), "mori-upd-bad-"));
    tempDirs.push(downloadDir);

    const payload = Buffer.from("tampered-binary", "utf8");
    const wrongHash = "0".repeat(64);

    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("release-manifest.json")) {
        return new Response(
          JSON.stringify({
            version: "1.2.0",
            tag: "v1.2.0",
            notesUrl: "https://github.com/firstfaca/mori-diary/releases/tag/v1.2.0",
            installer: {
              fileName: "MoriDiary-1.2.0-setup.exe",
              sha256: wrongHash,
              url: "https://example.invalid/MoriDiary-1.2.0-setup.exe",
            },
          }),
          { status: 200 },
        );
      }
      return new Response(payload, { status: 200 });
    };

    const updater = new AppUpdater({
      currentVersion: "1.1.0",
      edition: "installer",
      downloadDirectory: downloadDir,
      fetchImpl: mockFetch,
    });

    await updater.checkForUpdates();
    const result = await updater.downloadUpdateAndWait();
    expect(result.state).toBe("error");
    expect(result.error).toBe("SHA256_MISMATCH");
    expect(fs.readdirSync(downloadDir)).toEqual([]);
  });

  it("reports up-to-date when current version matches or exceeds latest", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          version: "1.1.0",
          tag: "v1.1.0",
          notesUrl: "https://github.com/firstfaca/mori-diary/releases/tag/v1.1.0",
        }),
        { status: 200 },
      );

    const updater = new AppUpdater({
      currentVersion: "1.1.0",
      edition: "portable",
      fetchImpl: mockFetch,
    });

    const status = await updater.checkForUpdates();
    expect(status.state).toBe("up-to-date");
    expect(status.latestVersion).toBe("1.1.0");
  });
});
