import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import {
  releaseManifestSchema,
  type ReleaseManifest,
  type ReleaseManifestAsset,
  type UpdateStatus,
} from "../src/domain/diary.js";

export const DEFAULT_MANIFEST_URL =
  "https://github.com/firstfaca/mori-diary/releases/latest/download/release-manifest.json";
export const DEFAULT_RELEASES_URL =
  "https://github.com/firstfaca/mori-diary/releases";

export function parseSemver(version: string): [number, number, number] | null {
  const cleaned = version.trim().replace(/^v/i, "").split("-")[0];
  const parts = cleaned.split(".");
  if (parts.length < 2 || parts.length > 3) {
    return null;
  }
  const major = Number(parts[0]);
  const minor = Number(parts[1]);
  const patch = Number(parts[2] ?? "0");
  if (
    !Number.isInteger(major) ||
    !Number.isInteger(minor) ||
    !Number.isInteger(patch) ||
    major < 0 ||
    minor < 0 ||
    patch < 0
  ) {
    return null;
  }
  return [major, minor, patch];
}

export function compareSemver(left: string, right: string): number {
  const a = parseSemver(left);
  const b = parseSemver(right);
  if (!a || !b) {
    return 0;
  }
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) {
      return a[i] > b[i] ? 1 : -1;
    }
  }
  return 0;
}

export interface AppUpdaterOptions {
  currentVersion: string;
  edition: UpdateStatus["edition"];
  manifestUrl?: string;
  releasesUrl?: string;
  downloadDirectory?: string;
  fetchImpl?: typeof fetch;
}

export class AppUpdater {
  private readonly manifestUrl: string;
  private readonly releasesUrl: string;
  private readonly downloadDirectory: string;
  private readonly fetchImpl: typeof fetch;
  private status: UpdateStatus;
  private latestManifest: ReleaseManifest | null = null;
  private downloadPromise: Promise<UpdateStatus> | null = null;

  constructor(options: AppUpdaterOptions) {
    this.manifestUrl = options.manifestUrl ?? DEFAULT_MANIFEST_URL;
    this.releasesUrl = options.releasesUrl ?? DEFAULT_RELEASES_URL;
    this.downloadDirectory =
      options.downloadDirectory ?? path.join(os.tmpdir(), "mori-diary-updates");
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.status = {
      currentVersion: options.currentVersion,
      edition: options.edition,
      state: "idle",
      latestVersion: null,
      releaseUrl: this.releasesUrl,
      publishedAt: null,
      downloadPercent: null,
      downloadedFilePath: null,
      error: null,
      lastCheckedAt: null,
    };
  }

  getStatus(): UpdateStatus {
    return { ...this.status };
  }

  getReleasesUrl(): string {
    return this.status.releaseUrl || this.releasesUrl;
  }

  async checkForUpdates(): Promise<UpdateStatus> {
    if (this.status.state === "downloading") {
      return this.getStatus();
    }

    this.status = {
      ...this.status,
      state: "checking",
      error: null,
    };

    try {
      const response = await this.fetchImpl(this.manifestUrl, {
        headers: {
          Accept: "application/json",
          "User-Agent": `MoriDiary/${this.status.currentVersion}`,
        },
        signal: AbortSignal.timeout(15_000),
      });

      if (!response.ok) {
        throw new Error(`HTTP_${response.status}`);
      }

      const manifest = releaseManifestSchema.parse(await response.json());
      this.latestManifest = manifest;
      const hasNewer =
        compareSemver(manifest.version, this.status.currentVersion) > 0;

      // Preserve already-downloaded state if same version is already verified on disk
      const alreadyDownloaded =
        hasNewer &&
        this.status.downloadedFilePath &&
        this.status.latestVersion === manifest.version &&
        fs.existsSync(this.status.downloadedFilePath);

      this.status = {
        ...this.status,
        state: alreadyDownloaded
          ? "downloaded"
          : hasNewer
            ? "available"
            : "up-to-date",
        latestVersion: manifest.version,
        releaseUrl: manifest.notesUrl || this.releasesUrl,
        publishedAt: manifest.publishedAt ?? null,
        downloadPercent: alreadyDownloaded ? 100 : null,
        downloadedFilePath: alreadyDownloaded
          ? this.status.downloadedFilePath
          : null,
        error: null,
        lastCheckedAt: new Date().toISOString(),
      };
      return this.getStatus();
    } catch (error) {
      this.status = {
        ...this.status,
        state: "error",
        error:
          error instanceof Error ? error.message : "UPDATE_CHECK_FAILED",
        lastCheckedAt: new Date().toISOString(),
      };
      return this.getStatus();
    }
  }

  private selectAsset(): ReleaseManifestAsset | null {
    if (!this.latestManifest) {
      return null;
    }
    if (this.status.edition === "installer") {
      return this.latestManifest.installer ?? null;
    }
    if (this.status.edition === "portable") {
      return this.latestManifest.portable ?? null;
    }
    return this.latestManifest.installer ?? this.latestManifest.portable ?? null;
  }

  startDownload(): UpdateStatus {
    if (this.downloadPromise) {
      return this.getStatus();
    }
    const asset = this.selectAsset();
    if (!asset) {
      this.status = {
        ...this.status,
        state: "error",
        error: "NO_DOWNLOAD_ASSET",
      };
      return this.getStatus();
    }

    this.status = {
      ...this.status,
      state: "downloading",
      downloadPercent: 0,
      downloadedFilePath: null,
      error: null,
    };

    this.downloadPromise = this.performDownload(asset).finally(() => {
      this.downloadPromise = null;
    });
    return this.getStatus();
  }

  async downloadUpdateAndWait(): Promise<UpdateStatus> {
    this.startDownload();
    if (this.downloadPromise) {
      return await this.downloadPromise;
    }
    return this.getStatus();
  }

  private async performDownload(
    asset: ReleaseManifestAsset,
  ): Promise<UpdateStatus> {
    const safeFileName = path.basename(asset.fileName);
    fs.mkdirSync(this.downloadDirectory, { recursive: true });
    const targetPath = path.join(this.downloadDirectory, safeFileName);
    const partPath = `${targetPath}.${process.pid}.part`;

    try {
      const response = await this.fetchImpl(asset.url, {
        headers: {
          "User-Agent": `MoriDiary/${this.status.currentVersion}`,
        },
        signal: AbortSignal.timeout(300_000),
      });

      if (!response.ok || !response.body) {
        throw new Error(`HTTP_${response.status}`);
      }

      const contentLength = Number(
        response.headers.get("content-length") ?? asset.sizeBytes ?? 0,
      );
      const hash = crypto.createHash("sha256");
      const out = fs.createWriteStream(partPath);
      let transferred = 0;

      const bodyStream = Readable.fromWeb(
        response.body as Parameters<typeof Readable.fromWeb>[0],
      );

      await new Promise<void>((resolve, reject) => {
        bodyStream.on("data", (chunk: Buffer) => {
          hash.update(chunk);
          transferred += chunk.length;
          if (contentLength > 0) {
            const pct = Math.min(
              99,
              Math.round((transferred / contentLength) * 100),
            );
            this.status = { ...this.status, downloadPercent: pct };
          }
        });
        bodyStream.on("error", reject);
        out.on("error", reject);
        out.on("finish", resolve);
        bodyStream.pipe(out);
      });

      const actualSha256 = hash.digest("hex").toLowerCase();
      if (actualSha256 !== asset.sha256.toLowerCase()) {
        try {
          fs.unlinkSync(partPath);
        } catch {
          // ignore
        }
        throw new Error("SHA256_MISMATCH");
      }

      if (fs.existsSync(targetPath)) {
        fs.unlinkSync(targetPath);
      }
      fs.renameSync(partPath, targetPath);

      this.status = {
        ...this.status,
        state: "downloaded",
        downloadPercent: 100,
        downloadedFilePath: targetPath,
        error: null,
      };
      return this.getStatus();
    } catch (error) {
      try {
        if (fs.existsSync(partPath)) {
          fs.unlinkSync(partPath);
        }
      } catch {
        // ignore
      }
      this.status = {
        ...this.status,
        state: "error",
        downloadPercent: null,
        downloadedFilePath: null,
        error: error instanceof Error ? error.message : "DOWNLOAD_FAILED",
      };
      return this.getStatus();
    }
  }
}
