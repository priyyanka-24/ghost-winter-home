import fs from "node:fs";
import { buildSync, transformSync } from "esbuild";
import { gzipSync } from "node:zlib";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const read = (name) => fs.readFileSync("dist/" + name, "utf8");
const assets = {
  "/": read("index.html"),
  "/ui.js": transformSync(read("ui.js"), { minify: true, target: "es2022" })
    .code,
  "/style.css": transformSync(read("style.css"), {
    loader: "css",
    minify: true,
  }).code,
};
const packed = gzipSync(JSON.stringify(assets)).toString("base64");
const source = read("server.mjs")
  .replace(/import\s*\{\s*readFileSync\s*\}\s*from\s*['"]node:fs['"];?/, "")
  .replace(
    /readFileSync\(\s*new URL\([\s\S]*?import\.meta\.url,?\s*\),\s*['"]utf8['"],?\s*\)/,
    "assets[path]",
  );
assert(!source.includes("readFileSync"));
const entry =
  "const assets=JSON.parse(require('node:zlib').gunzipSync(Buffer.from('" +
  packed +
  "','base64')));\n" +
  source;
const compiled = buildSync({
  stdin: { contents: entry, resolveDir: process.cwd() + "/dist" },
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  external: ["@aws-sdk/*"],
  minify: true,
  charset: "ascii",
  write: false,
}).outputFiles[0].text;
const template = fs
  .readFileSync("template.yaml", "utf8")
  .replace("Handler: server.handler", "Handler: index.handler")
  .replace(
    "CodeUri: dist/",
    () =>
      "InlineCode: |\n" +
      compiled
        .split(/\r?\n/)
        .map((x) => "        " + x)
        .join("\n"),
  );
assert(
  template.includes("InlineCode: |") && Buffer.byteLength(template) < 1000000,
);
const mod = { exports: {} };
new Function("module", "require", "process", compiled)(
  mod,
  createRequire(import.meta.url),
  { env: {}, argv: [] },
);
for (const path of Object.keys(assets))
  assert.equal(
    (
      await mod.exports.handler({
        requestContext: { http: { method: "GET" } },
        rawPath: path,
      })
    ).body,
    assets[path],
  );
const call = (args, cookies) =>
  mod.exports.handler({
    requestContext: { http: { method: "POST" } },
    headers: { "content-type": "application/json" },
    rawPath: "/demo",
    cookies,
    body: JSON.stringify({ id: crypto.randomUUID(), args }),
  });
let session = await call(["join"]);
assert.equal(
  JSON.parse(
    (await call(["warm", 1, 24], [session.headers["set-cookie"]])).body,
  ).rooms[1].on,
  true,
);
fs.writeFileSync("dist/GHOST.yaml", template);
console.log(
  "Inline Lambda smoke tests passed",
  Buffer.byteLength(template),
  "bytes",
);
