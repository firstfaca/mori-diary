import fs from "node:fs";
import path from "node:path";

export interface DesktopPathOptions {
  isPackaged: boolean;
  executablePath: string;
  workingDirectory: string;
  portableExecutableDirectory?: string;
  configuredDataDirectory?: string;
  documentsDirectory?: string;
  userDataDirectory?: string;
  overrideDataDirectory?: string;
}

export function resolveDesktopRoot(options: DesktopPathOptions): string {
  if (options.overrideDataDirectory) {
    return path.resolve(options.overrideDataDirectory);
  }

  if (!options.isPackaged) {
    return path.resolve(options.workingDirectory);
  }

  if (options.portableExecutableDirectory) {
    return path.resolve(options.portableExecutableDirectory);
  }

  if (options.configuredDataDirectory) {
    return path.resolve(options.configuredDataDirectory);
  }

  if (options.documentsDirectory) {
    return path.resolve(path.join(options.documentsDirectory, "MoriDiary"));
  }

  if (options.userDataDirectory) {
    return path.resolve(options.userDataDirectory);
  }

  return path.resolve(path.dirname(options.executablePath));
}

export function isPathInsideDirectory(
  candidatePath: string,
  containerDirectory: string,
): boolean {
  const normalizedCandidate = normalizeComparablePath(candidatePath);
  const normalizedContainer = normalizeComparablePath(containerDirectory);
  if (normalizedCandidate === normalizedContainer) {
    return true;
  }
  const prefix = normalizedContainer.endsWith(path.sep)
    ? normalizedContainer
    : `${normalizedContainer}${path.sep}`;
  return normalizedCandidate.startsWith(prefix);
}

function normalizeComparablePath(value: string): string {
  const resolved = path.resolve(value);
  return process.platform === "win32" ? resolved.toLocaleLowerCase() : resolved;
}

/**
 * Reads `DataDir=...` from the NSIS/desktop `storage.ini` file.
 * Handles UTF-16LE (with or without BOM, as produced by Win32 WritePrivateProfileStringW)
 * as well as UTF-8.
 */
export function readConfiguredDataRoot(iniFilePath: string): string | null {
  try {
    if (!fs.existsSync(iniFilePath)) {
      return null;
    }
    const raw = fs.readFileSync(iniFilePath);
    if (raw.length === 0) {
      return null;
    }

    let text: string;
    if (raw.length >= 2 && raw[0] === 0xff && raw[1] === 0xfe) {
      text = raw.subarray(2).toString("utf16le");
    } else if (raw.length >= 2 && raw[1] === 0x00) {
      text = raw.toString("utf16le");
    } else if (
      raw.length >= 3 &&
      raw[0] === 0xef &&
      raw[1] === 0xbb &&
      raw[2] === 0xbf
    ) {
      text = raw.subarray(3).toString("utf8");
    } else {
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(raw);
      } catch {
        // Fallback for legacy Win32 ANSI/GBK INI files created without a UTF-16LE BOM
        text = new TextDecoder("gb18030").decode(raw);
      }
    }

    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      const match = line.match(/^DataDir\s*=\s*(.+)$/i);
      if (match) {
        const value = match[1].trim().replace(/^"(.*)"$/, "$1");
        if (value) {
          return path.resolve(value);
        }
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function writeConfiguredDataRoot(
  iniFilePath: string,
  dataRootDirectory: string,
): void {
  const resolvedTarget = path.resolve(dataRootDirectory);
  fs.mkdirSync(path.dirname(iniFilePath), { recursive: true });
  const content = `[MoriDiary]\r\nDataDir=${resolvedTarget}\r\n`;
  // Write UTF-16LE with BOM so Win32 NSIS ReadINIStr reads Unicode (e.g. CJK) paths seamlessly
  const payload = Buffer.concat([
    Buffer.from([0xff, 0xfe]),
    Buffer.from(content, "utf16le"),
  ]);
  const tmpPath = `${iniFilePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, payload);
  fs.renameSync(tmpPath, iniFilePath);
}
