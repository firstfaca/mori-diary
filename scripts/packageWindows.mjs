import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const npmCli = process.env.npm_execpath;

if (!npmCli) {
  throw new Error("请通过 npm.cmd run package:windows 执行打包。");
}

run(process.execPath, [npmCli, "run", "build"]);
run(process.execPath, [
  path.join(root, "scripts", "prepareDesktopPackage.mjs"),
]);
run(process.execPath, [
  npmCli,
  "--prefix",
  path.join(root, ".desktop-build", "app"),
  "install",
  "--omit=dev",
]);
const builderEnv = { ...process.env };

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
    path.join(root, ".desktop-build", "app"),
    "--win",
    "portable",
    "--x64",
  ],
  builderEnv,
);

const packageJson = JSON.parse(
  fs.readFileSync(path.join(root, "package.json"), "utf8"),
);
const artifact = path.join(
  root,
  "release",
  `MoriDiary-${packageJson.version}-portable.exe`,
);
const destination = path.join(root, "MoriDiary.exe");

if (!fs.existsSync(artifact)) {
  throw new Error(`未生成打包文件：${artifact}`);
}

fs.copyFileSync(artifact, destination);
console.log(`Mori 便携版已生成：${destination}`);

if (process.env.MORI_CLEAN_RELEASE === "1") {
  fs.rmSync(path.join(root, "release"), { recursive: true, force: true });
  console.log("已清理中间输出目录 release/");
}

function run(command, args, environment = process.env) {
  const result = spawnSync(command, args, {
    cwd: root,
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
