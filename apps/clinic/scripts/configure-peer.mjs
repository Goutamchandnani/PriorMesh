import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";

const appRoot = fileURLToPath(new URL("../", import.meta.url));
const outputRoot = path.join(appRoot, "dist");
const localPayerOrigin = "http://[::1]:5174";
const localAppealsOrigin = "http://[::1]:5175";
const env = loadEnv("production", appRoot, "VITE_");
const isVercelBuild = process.env.VERCEL === "1" || process.env.VERCEL_ENV !== undefined;
const configuredOrigin = process.env.VITE_PAYER_ORIGIN ?? env.VITE_PAYER_ORIGIN ?? (isVercelBuild ? "" : localPayerOrigin);
const configuredAppealsOrigin = process.env.VITE_APPEALS_ORIGIN ?? env.VITE_APPEALS_ORIGIN ?? (isVercelBuild ? "" : localAppealsOrigin);
const peerPins = {
  manifest: process.env.VITE_PAYER_MANIFEST_PIN ?? env.VITE_PAYER_MANIFEST_PIN,
  network: process.env.VITE_PAYER_NETWORK_PIN ?? env.VITE_PAYER_NETWORK_PIN,
  publicKey: process.env.VITE_PAYER_PUBLIC_KEY_PIN ?? env.VITE_PAYER_PUBLIC_KEY_PIN,
};

function exactOrigin(value, variableName) {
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
    throw new TypeError(`${variableName} must be an HTTPS origin (HTTP is allowed only for loopback development).`);
  }
}

const payerOrigin = exactOrigin(configuredOrigin, "VITE_PAYER_ORIGIN");
exactOrigin(configuredAppealsOrigin, "VITE_APPEALS_ORIGIN");
if (isVercelBuild) {
  const payerPublicRoot = path.resolve(appRoot, "../payer/public");
  const peerArtifacts = {
    manifest: path.join(payerPublicRoot, "agent-manifest.json"),
    network: path.join(payerPublicRoot, "priormesh_payer.network.json"),
    publicKey: path.join(payerPublicRoot, "payer-public-key.json"),
  };
  for (const [name, artifactPath] of Object.entries(peerArtifacts)) {
    const pin = peerPins[name];
    if (typeof pin !== "string" || !/^sha256:[a-f0-9]{64}$/.test(pin)) {
      throw new TypeError(`VITE_PAYER_${name.replace(/[A-Z]/g, (letter) => `_${letter}`).toUpperCase()}_PIN must be a SHA-256 pin for Vercel builds.`);
    }
    const actualPin = `sha256:${createHash("sha256").update(await readFile(artifactPath)).digest("hex")}`;
    if (pin !== actualPin) {
      throw new Error(`VITE_PAYER pin for ${name} does not match the published Payer artifact.`);
    }
  }
}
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