import fs from "node:fs";
import path from "node:path";

const workspace = path.resolve(process.cwd());
const target = path.resolve(workspace, "server-dist");

if (path.dirname(target) !== workspace || path.basename(target) !== "server-dist") {
  throw new Error(`Refusing to clean unexpected path: ${target}`);
}

fs.rmSync(target, { recursive: true, force: true });
