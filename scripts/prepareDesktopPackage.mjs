import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function prepareDesktopPackage(
  stagingRoot = path.join(os.tmpdir(), "mori-diary-desktop-build"),
) {
  const resolvedStagingRoot = path.resolve(stagingRoot);
  const appDirectory = path.join(resolvedStagingRoot, "app");

  // Guard against accidental deletion of project root or unexpected locations
  if (
    resolvedStagingRoot === root ||
    resolvedStagingRoot === path.parse(resolvedStagingRoot).root
  ) {
    throw new Error(`Refusing to prepare unexpected path: ${resolvedStagingRoot}`);
  }

  fs.rmSync(resolvedStagingRoot, { recursive: true, force: true });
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
    license: rootPackage.license,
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
        output: path.join(root, "release"),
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
  const buildResourcesDir = path.join(root, "build");
  if (fs.existsSync(buildResourcesDir)) {
    fs.cpSync(buildResourcesDir, path.join(appDirectory, "build"), {
      recursive: true,
    });
  }
  fs.writeFileSync(
    path.join(appDirectory, "package.json"),
    `${JSON.stringify(stagedPackage, null, 2)}\n`,
    "utf8",
  );

  console.log(`Desktop package staged at ${appDirectory}`);
  return { stagingRoot: resolvedStagingRoot, appDirectory };
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  prepareDesktopPackage(process.argv[2]);
}
