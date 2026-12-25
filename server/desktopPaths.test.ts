// @vitest-environment node

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  isPathInsideDirectory,
  readConfiguredDataRoot,
  resolveDesktopRoot,
  writeConfiguredDataRoot,
} from "./desktopPaths.js";

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("desktop data paths", () => {
  it("honors MORI_DATA_DIR override above all other modes", () => {
    const customDir = path.resolve("custom", "mori-data");

    expect(
      resolveDesktopRoot({
        isPackaged: true,
        executablePath: path.resolve("Program Files", "MoriDiary", "MoriDiary.exe"),
        workingDirectory: path.resolve("system"),
        portableExecutableDirectory: path.resolve("portable", "diary"),
        configuredDataDirectory: path.resolve("configured", "diary"),
        documentsDirectory: path.resolve("Users", "demo", "Documents"),
        userDataDirectory: path.resolve("Users", "demo", "AppData", "Roaming", "MoriDiary"),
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
        configuredDataDirectory: path.resolve("configured", "diary"),
        documentsDirectory: path.resolve("Users", "demo", "Documents"),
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
        configuredDataDirectory: path.resolve("configured", "diary"),
        documentsDirectory: path.resolve("Users", "demo", "Documents"),
      }),
    ).toBe(portableDir);
  });

  it("uses configuredDataDirectory from installer or settings for installed builds", () => {
    const chosenDir = path.resolve("D_drive", "MyDiary");

    expect(
      resolveDesktopRoot({
        isPackaged: true,
        executablePath: path.resolve("MoriDiary", "MoriDiary.exe"),
        workingDirectory: path.resolve("system"),
        configuredDataDirectory: chosenDir,
        documentsDirectory: path.resolve("Users", "demo", "Documents"),
        userDataDirectory: path.resolve("Users", "demo", "AppData", "Roaming", "MoriDiary"),
      }),
    ).toBe(chosenDir);
  });

  it("defaults installed builds to Documents/MoriDiary when no custom directory is set", () => {
    const docsDir = path.resolve("Users", "demo", "Documents");

    expect(
      resolveDesktopRoot({
        isPackaged: true,
        executablePath: path.resolve("MoriDiary", "MoriDiary.exe"),
        workingDirectory: path.resolve("system"),
        documentsDirectory: docsDir,
        userDataDirectory: path.resolve("Users", "demo", "AppData", "Roaming", "MoriDiary"),
      }),
    ).toBe(path.join(docsDir, "MoriDiary"));
  });

  it("falls back to userDataDirectory then executable directory", () => {
    const userDataDir = path.resolve("Users", "demo", "AppData", "Roaming", "MoriDiary");
    expect(
      resolveDesktopRoot({
        isPackaged: true,
        executablePath: path.resolve("apps", "mori", "MoriDiary.exe"),
        workingDirectory: path.resolve("system"),
        userDataDirectory: userDataDir,
      }),
    ).toBe(userDataDir);

    const appDir = path.resolve("apps", "mori");
    expect(
      resolveDesktopRoot({
        isPackaged: true,
        executablePath: path.join(appDir, "MoriDiary.exe"),
        workingDirectory: path.resolve("system"),
      }),
    ).toBe(appDir);
  });

  it("reads and writes Unicode DataDir in storage.ini (UTF-16LE and UTF-8)", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mori-ini-"));
    tempDirs.push(tmp);
    const iniPath = path.join(tmp, "storage.ini");
    const unicodeTarget = path.join(tmp, "我的日记", "MoriData");

    writeConfiguredDataRoot(iniPath, unicodeTarget);
    expect(readConfiguredDataRoot(iniPath)).toBe(path.resolve(unicodeTarget));

    // Also supports plain UTF-8 storage.ini
    const utf8IniPath = path.join(tmp, "storage-utf8.ini");
    fs.writeFileSync(utf8IniPath, `[MoriDiary]\nDataDir=${unicodeTarget}\n`, "utf8");
    expect(readConfiguredDataRoot(utf8IniPath)).toBe(path.resolve(unicodeTarget));

    // Also supports legacy Win32 ANSI/GBK storage.ini (e.g. Chinese "文档" bytes CE C4 B5 B5)
    const gbkIniPath = path.join(tmp, "storage-gbk.ini");
    const gbkPrefix = Buffer.from("[MoriDiary]\r\nDataDir=C:\\Demo\\", "ascii");
    const gbkDocs = Buffer.from([0xce, 0xc4, 0xb5, 0xb5]); // "文档" in GBK/GB18030
    const gbkSuffix = Buffer.from("\\MoriDiary\r\n", "ascii");
    fs.writeFileSync(gbkIniPath, Buffer.concat([gbkPrefix, gbkDocs, gbkSuffix]));
    expect(readConfiguredDataRoot(gbkIniPath)).toContain("文档");
  });

  it("detects when a target path is inside or equal to the install directory", () => {
    const installDir = path.resolve("apps", "MoriDiary");
    expect(isPathInsideDirectory(installDir, installDir)).toBe(true);
    expect(isPathInsideDirectory(path.join(installDir, "data"), installDir)).toBe(true);
    expect(isPathInsideDirectory(path.resolve("apps", "MoriDiaryData"), installDir)).toBe(false);
  });
});
