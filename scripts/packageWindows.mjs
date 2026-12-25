import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { prepareDesktopPackage } from "./prepareDesktopPackage.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const npmCli = process.env.npm_execpath;

if (!npmCli) {
  throw new Error("请通过 npm run package:windows 执行打包。");
}

const cliArgs = new Set(process.argv.slice(2));
const portableOnly = cliArgs.has("--portable-only");
const installerOnly = cliArgs.has("--installer-only");
const targets = portableOnly
  ? ["portable"]
  : installerOnly
    ? ["nsis"]
    : ["nsis", "portable"];

run(process.execPath, [npmCli, "run", "build"]);

// Stage outside the repository tree so @electron/rebuild never walks up into root node_modules
const stagingRoot = fs.mkdtempSync(path.join(os.tmpdir(), "mori-diary-build-"));

try {
  const { appDirectory } = prepareDesktopPackage(stagingRoot);

  run(
    process.execPath,
    [npmCli, "install", "--omit=dev"],
    process.env,
    appDirectory,
  );

  run(
    process.execPath,
    [
      path.join(
        root,
        "node_modules",
        "electron-builder",
        "out",
        "cli",
        "cli.js",
      ),
      "--projectDir",
      appDirectory,
      "--win",
      ...targets,
      "--x64",
      "--publish",
      "never",
    ],
    process.env,
    appDirectory,
  );

  const packageJson = JSON.parse(
    fs.readFileSync(path.join(root, "package.json"), "utf8"),
  );

  if (targets.includes("portable")) {
    const portableArtifact = path.join(
      root,
      "release",
      `MoriDiary-${packageJson.version}-portable.exe`,
    );
    const destination = path.join(root, "MoriDiary.exe");

    if (!fs.existsSync(portableArtifact)) {
      throw new Error(`未生成便携版文件：${portableArtifact}`);
    }

    fs.copyFileSync(portableArtifact, destination);
    console.log(`Mori 便携版已生成：${destination}`);
  }

  if (targets.includes("nsis")) {
    const installerArtifact = path.join(
      root,
      "release",
      `MoriDiary-${packageJson.version}-setup.exe`,
    );
    if (!fs.existsSync(installerArtifact)) {
      throw new Error(`未生成安装程序文件：${installerArtifact}`);
    }
    console.log(`Mori 安装程序已生成：${installerArtifact}`);
  }

  if (process.env.MORI_CLEAN_RELEASE === "1") {
    fs.rmSync(path.join(root, "release"), { recursive: true, force: true });
    console.log("已清理中间输出目录 release/");
  }
} finally {
  if (process.env.MORI_KEEP_STAGING !== "1") {
    try {
      fs.rmSync(stagingRoot, { recursive: true, force: true });
    } catch {
      // ignore temp cleanup failure
    }
  }
}

function run(command, args, environment = process.env, cwd = root) {
  const result = spawnSync(command, args, {
    cwd,
    env: environment,
    stdio: "inherit",
  });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}
