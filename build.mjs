import fs from "node:fs";
import { execFileSync } from "node:child_process";
fs.mkdirSync("dist", { recursive: true });
for (let f of [
  "ui.js",
  "index.html",
  "style.css",
  "engine.mjs",
  "server.mjs",
]) {
  if (f.endsWith("js")) execFileSync(process.execPath, ["--check", f]);
  fs.copyFileSync(f, "dist/" + f);
}
