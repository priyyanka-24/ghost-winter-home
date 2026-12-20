import { spawn } from "node:child_process";
import { once } from "node:events";
import { execFileSync } from "node:child_process";
const app = spawn(process.execPath, ["scripts/inline-server.mjs"], {
  env: { ...process.env, PORT: "8814", TABLE: "" },
  stdio: ["ignore", "pipe", "inherit"],
});
try {
  await Promise.race([
    once(app.stdout, "data"),
    once(app, "exit").then(() => {
      throw Error("Could not start test server");
    }),
  ]);
  for (const f of ["browser", "voice"])
    execFileSync(process.execPath, ["tests/" + f + ".cjs"], {
      stdio: "inherit",
    });
} finally {
  app.kill();
}
