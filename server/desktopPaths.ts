import path from "node:path";

interface DesktopPathOptions {
  isPackaged: boolean;
  executablePath: string;
  workingDirectory: string;
  portableExecutableDirectory?: string;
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

  if (options.userDataDirectory) {
    return path.resolve(options.userDataDirectory);
  }

  return path.resolve(path.dirname(options.executablePath));
}
