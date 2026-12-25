import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createDiaryServer,
  resolveDefaultStaticDirectory,
} from "./http.js";
import { DatabaseManager } from "./databaseManager.js";
import { resolveStoragePaths } from "./paths.js";
import { AppUpdater } from "./updater.js";

function argumentValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function readPackageVersion(): string {
  try {
    const pkgPath = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../package.json",
    );
    const parsed = JSON.parse(fs.readFileSync(pkgPath, "utf8")) as {
      version?: string;
    };
    return parsed.version || "1.1.0";
  } catch {
    return "1.1.0";
  }
}

const host = "127.0.0.1";
const port = Number(argumentValue("--port") ?? 4173);
const staticArgument = argumentValue("--static");
const staticDirectory = staticArgument
  ? path.resolve(staticArgument || resolveDefaultStaticDirectory())
  : undefined;
const paths = resolveStoragePaths();
const databaseManager = new DatabaseManager(paths);
const updater = new AppUpdater({
  currentVersion: readPackageVersion(),
  edition: "web",
});
const server = createDiaryServer({
  database: databaseManager,
  host,
  port,
  staticDirectory,
  updater,
  allowedOrigins: [
    "http://127.0.0.1:4173",
    "http://localhost:4173",
    `http://127.0.0.1:${port}`,
    `http://localhost:${port}`,
  ],
});

server.listen(port, host, () => {
  const info = databaseManager.current.getStorageInfo();
  console.log(`Mori local service: http://${host}:${port}`);
  console.log(`SQLite database: ${info.databasePath}`);
  console.log(`Backup directory: ${info.backupDirectory}`);

  const settings = databaseManager.current.getSettings();
  if (settings.autoBackupEnabled) {
    void databaseManager.current
      .ensureDailyBackup(settings.autoBackupRetentionDays)
      .then(({ createdPath }) => {
        if (createdPath) {
          console.log(`Auto daily backup created: ${createdPath}`);
        }
      })
      .catch(() => {
        // never crash startup on background backup
      });
  }
});

function shutdown() {
  server.close(() => {
    databaseManager.close();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
