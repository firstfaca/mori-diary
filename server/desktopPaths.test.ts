// @vitest-environment node

import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolveDesktopRoot } from "./desktopPaths.js";

describe("desktop data paths", () => {
  it("uses the project directory during development", () => {
    const workingDirectory = path.resolve("workspace", "mori-diary");
    const executablePath = path.resolve("ignored", "electron");

    expect(
      resolveDesktopRoot({
        isPackaged: false,
        executablePath,
        workingDirectory,
      }),
    ).toBe(workingDirectory);
  });

  it("uses the portable executable directory when packaged", () => {
    const portableDir = path.resolve("portable", "diary");

    expect(
      resolveDesktopRoot({
        isPackaged: true,
        executablePath: path.resolve("temp", "runtime", "MoriDiary.exe"),
        workingDirectory: path.resolve("system"),
        portableExecutableDirectory: portableDir,
      }),
    ).toBe(portableDir);
  });

  it("falls back to the executable directory for unpacked builds", () => {
    const appDir = path.resolve("apps", "mori");

    expect(
      resolveDesktopRoot({
        isPackaged: true,
        executablePath: path.join(appDir, "MoriDiary.exe"),
        workingDirectory: path.resolve("system"),
      }),
    ).toBe(appDir);
  });
});
