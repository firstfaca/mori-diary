import path from "node:path";

interface DesktopPathOptions {
  isPackaged: boolean;
  executablePath: string;
  workingDirectory: string;
  portableExecutableDirectory?: string;
}

export function resolveDesktopRoot(options: DesktopPathOptions): string {
  if (!options.isPackaged) {
    return path.resolve(options.workingDirectory);
  }

  return path.resolve(
    options.portableExecutableDirectory ||
      path.dirname(options.executablePath),
  );
}
