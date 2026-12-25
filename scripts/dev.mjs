import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import net from "node:net";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const node = process.execPath;
const host = "127.0.0.1";
const applicationPort = 4173;
const apiPort = 4174;
const tsc = path.join(
  root,
  "node_modules",
  "typescript",
  "bin",
  "tsc",
);
const viteArguments = [
  path.join(root, "node_modules", "vite", "bin", "vite.js"),
];

if (process.env.MORI_NO_OPEN !== "1") {
  viteArguments.push("--open", `http://${host}:${applicationPort}/`);
}

const unavailablePorts = (
  await Promise.all(
    [applicationPort, apiPort].map(async (port) => ({
      port,
      available: await isPortAvailable(host, port),
    })),
  )
)
  .filter(({ available }) => !available)
  .map(({ port }) => port);

if (unavailablePorts.length > 0) {
  if (
    unavailablePorts.includes(applicationPort) &&
    unavailablePorts.includes(apiPort) &&
    (await isMoriRunning())
  ) {
    console.log(`Mori 已经在运行：http://${host}:${applicationPort}/`);
    process.exit(0);
  }

  console.error(
    `无法启动 Mori：端口 ${unavailablePorts.join(", ")} 已被占用。`,
  );
  console.error(
    unavailablePorts.length === 1
      ? "检测到不完整的旧开发进程，或该端口正被其他程序使用。"
      : "端口上的服务不是可识别的完整 Mori 实例。",
  );
  console.error("如需重新启动，请在旧终端按 Ctrl+C 后再次运行本命令。");
  process.exit(1);
}

const initialBuild = spawnSync(
  node,
  [tsc, "-p", "tsconfig.server.build.json"],
  { cwd: root, stdio: "inherit" },
);
if (initialBuild.status !== 0) {
  process.exit(initialBuild.status ?? 1);
}

const children = [];
children.push(
  spawn(
    node,
    [
      "--watch",
      "server-dist/server/index.js",
      "--port",
      String(apiPort),
    ],
    { cwd: root, stdio: "inherit" },
  ),
);
children.push(
  spawn(
    node,
    [
      tsc,
      "-p",
      "tsconfig.server.build.json",
      "--watch",
      "--preserveWatchOutput",
    ],
    { cwd: root, stdio: "inherit" },
  ),
);

console.log(`Mori application page: http://${host}:${applicationPort}/`);
console.log(`Mori SQLite API:       http://${host}:${apiPort}/`);

let stopping = false;

function stop(exitCode = 0) {
  if (stopping) {
    return;
  }
  stopping = true;
  for (const child of children) {
    child.kill();
  }
  process.exitCode = exitCode;
}

for (const child of children) {
  monitorChild(child);
}

process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());

await waitForApiReady();
const vite = spawn(node, viteArguments, { cwd: root, stdio: "inherit" });
children.push(vite);
monitorChild(vite);

function isPortAvailable(bindHost, port) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.once("error", (error) => {
      if (error.code === "EADDRINUSE" || error.code === "EACCES") {
        resolve(false);
        return;
      }
      reject(error);
    });
    server.listen({ host: bindHost, port }, () => {
      server.close((error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(true);
      });
    });
  });
}

async function isMoriRunning() {
  try {
    const [pageResponse, healthResponse] = await Promise.all([
      fetch(`http://${host}:${applicationPort}/`),
      fetch(`http://${host}:${apiPort}/api/health`),
    ]);
    if (!pageResponse.ok || !healthResponse.ok) {
      return false;
    }
    const [page, health] = await Promise.all([
      pageResponse.text(),
      healthResponse.json(),
    ]);
    return page.includes("<title>Mori 日记</title>") && health.status === "ok";
  } catch {
    return false;
  }
}

function monitorChild(child) {
  child.on("exit", (code, signal) => {
    if (!stopping) {
      console.error(
        `开发子进程意外退出（code=${code ?? "null"}, signal=${signal ?? "none"}），正在停止其余进程。`,
      );
      stop(code && code !== 0 ? code : 1);
    }
  });
}

async function waitForApiReady() {
  let consecutiveSuccesses = 0;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (stopping) {
      throw new Error("Mori startup cancelled");
    }
    try {
      const response = await fetch(`http://${host}:${apiPort}/api/health`);
      const body = await response.json();
      consecutiveSuccesses =
        response.ok && body.status === "ok" ? consecutiveSuccesses + 1 : 0;
      if (consecutiveSuccesses >= 6) {
        return;
      }
    } catch {
      consecutiveSuccesses = 0;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  stop(1);
  throw new Error("SQLite API 未能在 15 秒内稳定启动");
}
