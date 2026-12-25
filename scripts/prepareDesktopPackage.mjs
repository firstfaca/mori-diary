import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const stagingRoot = path.join(root, ".desktop-build");
const appDirectory = path.join(stagingRoot, "app");

if (
  path.dirname(stagingRoot) !== root ||
  path.basename(stagingRoot) !== ".desktop-build"
) {
  throw new Error(`Refusing to prepare unexpected path: ${stagingRoot}`);
}

fs.rmSync(stagingRoot, { recursive: true, force: true });
fs.mkdirSync(appDirectory, { recursive: true });

const rootPackage = JSON.parse(
  fs.readFileSync(path.join(root, "package.json"), "utf8"),
);
const desktopElectronVersion = rootPackage.build?.electronVersion || "39.8.10";
// Pin better-sqlite3 to a version that ships prebuilt binaries for Electron 39 on Windows
const desktopSqliteVersion = "12.10.1";

const stagedPackage = {
  name: rootPackage.name,
  productName: rootPackage.productName,
  version: rootPackage.version,
  description: rootPackage.description,
  author: rootPackage.author,
  private: true,
  type: rootPackage.type,
  main: rootPackage.main,
  dependencies: {
    "better-sqlite3": desktopSqliteVersion,
    zod: rootPackage.dependencies.zod,
  },
  build: {
    ...rootPackage.build,
    electronVersion: desktopElectronVersion,
    directories: {
      ...rootPackage.build.directories,
      output: "../../release",
    },
  },
};

fs.cpSync(path.join(root, "dist"), path.join(appDirectory, "dist"), {
  recursive: true,
});
fs.cpSync(
  path.join(root, "server-dist"),
  path.join(appDirectory, "server-dist"),
  { recursive: true },
);
fs.writeFileSync(
  path.join(appDirectory, "package.json"),
  `${JSON.stringify(stagedPackage, null, 2)}\n`,
  "utf8",
);

console.log(`Desktop package staged at ${appDirectory}`);
