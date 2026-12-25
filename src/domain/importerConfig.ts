export const IGNORED_IMPORT_DIRECTORIES = new Set([
  ".desktop-build",
  ".git",
  ".idea",
  ".vscode",
  "backups",
  "dist",
  "docs",
  "exports",
  "node_modules",
  "private-data",
  "release",
  "server-dist",
  "target",
]);

export const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024;
