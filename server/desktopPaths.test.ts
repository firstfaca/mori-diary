// @vitest-environment node

import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolveDesktopRoot } from "./desktopPaths.js";

describe("desktop data paths", () => {
  it("honors MORI_DATA_DIR override above all other modes", () => {
    const customDir = path.resolve("custom", "mori-data");

    expect(
      resolveDesktopRoot({
        isPackaged: true,
        executablePath: path.resolve("Program Files", "Mori", "MoriDiary.exe"),
        workingDirectory: path.resolve("system"),
        portableExecutableDirectory: path.resolve("portable", "diary"),
        userDataDirectory: path.resolve("Users", "demo", "AppData", "Roaming", "Mori Diary"),
        overrideDataDirectory: customDir,
      }),
    ).toBe(customDir);
  });

  it("uses the project directory during development", () => {
    const workingDirectory = path.resolve("workspace", "mori-diary");
    const executablePath = path.resolve("ignored", "electron");

    expect(
      resolveDesktopRoot({
        isPackaged: false,
        executablePath,
        workingDirectory,
        userDataDirectory: path.resolve("Users", "demo", "AppData", "Roaming", "Mori Diary"),
      }),
    ).toBe(workingDirectory);
  });

  it("uses the portable executable directory when running as portable build", () => {
    const portableDir = path.resolve("portable", "diary");

    expect(
      resolveDesktopRoot({
        isPackaged: true,
        executablePath: path.resolve("temp", "runtime", "MoriDiary.exe"),
        workingDirectory: path.resolve("system"),
        portableExecutableDirectory: portableDir,
        userDataDirectory: path.resolve("Users", "demo", "AppData", "Roaming", "Mori Diary"),
      }),
    ).toBe(portableDir);
  });

  it("uses userDataDirectory for installed NSIS builds so upgrades and uninstalls never wipe data", () => {
    const userDataDir = path.resolve("Users", "demo", "AppData", "Roaming", "Mori Diary");

    expect(
      resolveDesktopRoot({
        isPackaged: true,
        executablePath: path.resolve("Program Files", "Mori Diary", "Mori Diary.exe"),
        workingDirectory: path.resolve("system"),
        userDataDirectory: userDataDir,
      }),
    ).toBe(userDataDir);
  });

  it("falls back to the executable directory when neither portable nor userData dir is provided", () => {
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
