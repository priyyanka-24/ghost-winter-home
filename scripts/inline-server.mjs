import http from "node:http";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

// Exercise the exact inline handler shipped to CloudFormation with synthetic local state.
const template = readFileSync("dist/GHOST.yaml", "utf8");
const block = template.split("InlineCode: |\n")[1].split("\n      Handler:")[0];
const source = block
  .split("\n")
  .map((line) => line.slice(8))
  .join("\n");
const mod = { exports: {} };
new Function("module", "require", "process", source)(
  mod,
  createRequire(import.meta.url),
  { env: {}, argv: [] },
);
http
  .createServer(async (req, res) => {
    try {
      let body = "";
      for await (const data of req) body += data;
      const result = await mod.exports.handler({
        requestContext: { http: { method: req.method } },
        rawPath: req.url,
        headers: req.headers,
        cookies: req.headers.cookie?.split("; "),
        body,
      });
      res.writeHead(result.statusCode, result.headers);
      res.end(result.body);
    } catch (error) {
      console.error(error);
      res.writeHead(500);
      res.end();
    }
  })
  .listen(8814, "127.0.0.1", () => console.log("Packaged handler ready"));
