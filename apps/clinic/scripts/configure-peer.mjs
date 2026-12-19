import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";

const appRoot = fileURLToPath(new URL("../", import.meta.url));
const outputRoot = path.join(appRoot, "dist");
const localPayerOrigin = "http://[::1]:5174";
const env = loadEnv("production", appRoot, "VITE_");
const isVercelBuild = process.env.VERCEL === "1" || process.env.VERCEL_ENV !== undefined;
const configuredOrigin = process.env.VITE_PAYER_ORIGIN ?? env.VITE_PAYER_ORIGIN ?? (isVercelBuild ? "" : localPayerOrigin);

function exactOrigin(value) {
  try {
    const url = new URL(value);
    if ((url.protocol !== "https:" && url.protocol !== "http:") || url.origin !== value || url.username || url.password) {
      throw new Error();
    }
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.protocol !== "https:" && (!loopback || isVercelBuild)) {
      throw new Error();
    }
    return url.origin;
  } catch {
    throw new TypeError("VITE_PAYER_ORIGIN must be an HTTPS origin (HTTP is allowed only for loopback development).");
  }
}

const payerOrigin = exactOrigin(configuredOrigin);
const manifestPath = path.join(outputRoot, "agent-manifest.json");
const networkPath = path.join(outputRoot, "priormesh_clinic.network.json");
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
const network = JSON.parse(await readFile(networkPath, "utf8"));
const peerUrl = `${payerOrigin}/priormesh_payer`;

manifest.allowed_peers = [payerOrigin];
manifest.peer_policy = {
  ...manifest.peer_policy,
  mode: "closed",
};

for (const agent of network.tools) {
  if (!Array.isArray(agent.tools)) {
    continue;
  }
  agent.tools = agent.tools.map((tool) =>
    typeof tool === "string" && tool.endsWith("/priormesh_payer") ? peerUrl : tool,
  );
}

await Promise.all([
  writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`),
  writeFile(networkPath, `${JSON.stringify(network, null, 2)}\n`),
]);