import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createLocalPayerEnvironments } from "./local-payer-key.mjs";

const { buildEnvironment, serverEnvironment } = createLocalPayerEnvironments();

function run(command, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: "inherit", env });
    child.once("error", reject);
    child.once("close", (code, signal) => resolve({ code, signal }));
  });
}

const build = await run("npm", ["run", "build"], buildEnvironment);
if (build.code !== 0) {
  process.exitCode = build.code ?? 1;
} else {
  const serverPath = fileURLToPath(new URL("./serve_sites.mjs", import.meta.url));
  const server = spawn(process.execPath, ["--experimental-strip-types", serverPath], {
    stdio: "inherit",
    env: serverEnvironment,
  });
  const stop = () => server.kill("SIGTERM");
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  server.once("error", (error) => {
    console.error(`Local site server failed to start: ${error.message}`);
    process.exitCode = 1;
  });
  server.once("close", (code, signal) => {
    process.exitCode = code ?? (signal ? 1 : 0);
  });
}