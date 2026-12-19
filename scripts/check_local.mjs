import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { InMemoryNonceStore, verifyReceipt } from "@priormesh/consent-receipt";

const sites = [
  { name: "clinic", network: "priormesh_clinic", url: "http://[::1]:5173/" },
  { name: "payer", network: "priormesh_payer", url: "http://[::1]:5174/" },
  { name: "appeals", network: "priormesh_appeals", url: "http://[::1]:5175/" },
];
const serverPath = fileURLToPath(new URL("./serve_sites.mjs", import.meta.url));
const checkerPath = fileURLToPath(new URL("../vendor/agentic-web/conformance/check_site.mjs", import.meta.url));

function waitForExit(child) {
  return new Promise((resolve) => {
    child.once("exit", (code, signal) => resolve({ code, signal }));
  });
}

async function waitUntilReady(server) {
  const deadline = Date.now() + 15000;
  let lastState = "No manifest response yet.";
  while (Date.now() < deadline) {
    if (server.exitCode !== null) {
      throw new Error(`Local site server exited with code ${server.exitCode}.`);
    }
    try {
      const manifests = await Promise.all(sites.map(async (site) => {
        try {
          const response = await fetch(new URL("agent-manifest.json", site.url), {
            signal: AbortSignal.timeout(1000),
          });
          if (!response.ok) {
            return { actual: `HTTP ${response.status}`, ready: false };
          }
          const text = await response.text();
          let manifest;
          try {
            manifest = JSON.parse(text);
          } catch {
            return { actual: `invalid JSON: ${text.slice(0, 40)}`, ready: false };
          }
          const names = manifest.networks?.map((network) => network.name).join(", ") ?? "none";
          return {
            actual: names,
            ready: manifest.networks?.some((network) => network.name === site.network) ?? false,
          };
        } catch (error) {
          return {
            actual: error instanceof Error ? error.message : String(error),
            ready: false,
          };
        }
      }));
      if (manifests.every((manifest) => manifest.ready)) {
        return;
      }
      lastState = sites.map((site, index) => `${site.name}: ${manifests[index].actual}`).join("; ");
    } catch (error) {
      lastState = error instanceof Error ? error.message : String(error);
    }
    await delay(200);
  }
  throw new Error(`Local site servers did not become ready within 15 seconds. ${lastState}`);
}

async function checkPayerApi() {
  const payerOrigin = "http://[::1]:5174";
  const clinicOrigin = "http://[::1]:5173";
  const requirementsResponse = await fetch(`${payerOrigin}/api/requirements?procedure_code=MRI-LUMBAR`, {
    headers: { Origin: clinicOrigin },
  });
  if (!requirementsResponse.ok || requirementsResponse.headers.get("access-control-allow-origin") !== clinicOrigin) {
    throw new Error(`Payer requirements route failed its local CORS check (HTTP ${requirementsResponse.status}).`);
  }
  const requirements = await requirementsResponse.json();
  if (!requirements.requires_prior_authorisation || !requirements.required_fields.includes("procedure_code")) {
    throw new Error("Payer requirements route returned an invalid response.");
  }

  const decisionResponse = await fetch(`${payerOrigin}/api/decide`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: clinicOrigin },
    body: JSON.stringify({
      request_id: "local-conformance-mri-001",
      procedure_code: "MRI-LUMBAR",
      diagnosis_code: "M54.5",
      plan_tier: "GOLD",
    }),
  });
  if (!decisionResponse.ok || decisionResponse.headers.get("access-control-allow-origin") !== clinicOrigin) {
    throw new Error(`Payer decision route failed its local CORS check (HTTP ${decisionResponse.status}).`);
  }
  const result = await decisionResponse.json();
  const publicKeyDocument = JSON.parse(readFileSync(new URL("../apps/payer/public/payer-public-key.json", import.meta.url), "utf8"));
  const publicKey = {
    kty: publicKeyDocument.kty,
    crv: publicKeyDocument.crv,
    x: publicKeyDocument.x,
    alg: "EdDSA",
    ext: true,
    key_ops: ["verify"],
  };
  const verification = await verifyReceipt(result.receipt, publicKey, {
    expectedIssuer: publicKeyDocument.issuer,
    nonceStore: new InMemoryNonceStore(),
  });
  if (!verification.valid) {
    throw new Error(`Payer API receipt did not verify locally: ${verification.reason ?? "invalid receipt"}`);
  }
  console.log("Payer local API smoke: requirements and decision routes passed; signed receipt verified with payer-public-key.json.");
}

function runCheck(site) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [checkerPath, site.url, "--local-site"], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    child.stdout.on("data", (chunk) => {
      const text = chunk.toString();
      output += text;
      process.stdout.write(text);
    });
    child.stderr.on("data", (chunk) => {
      const text = chunk.toString();
      output += text;
      process.stderr.write(text);
    });
    child.once("error", (error) => {
      output += error.message;
      process.stderr.write(`${error.message}\n`);
    });
    child.once("close", (code) => {
      const resultLines = output.match(/^Result:\s*.+$/gm) ?? [];
      const lastResult = resultLines.at(-1) ?? "Result: missing";
      resolve({ code, lastResult });
    });
  });
}

const server = spawn(process.execPath, ["--experimental-strip-types", serverPath], { stdio: ["ignore", "pipe", "pipe"] });
const serverExit = waitForExit(server);
server.stdout.pipe(process.stdout);
server.stderr.pipe(process.stderr);

let failures = 0;
try {
  await waitUntilReady(server);
  for (const site of sites) {
    console.log(`\n=== Stage 1 conformance: ${site.name} (${site.url}) ===`);
    const result = await runCheck(site);
    if (result.code !== 0 || !result.lastResult.startsWith("Result: PASS")) {
      failures += 1;
      console.error(`${site.name} did not pass: ${result.lastResult} (exit ${result.code})`);
    }
  }
  await checkPayerApi();
} catch (error) {
  failures += 1;
  console.error(error instanceof Error ? error.message : String(error));
} finally {
  if (server.exitCode === null) {
    server.kill("SIGTERM");
    await Promise.race([serverExit, delay(5000)]);
  }
}

if (failures > 0) {
  console.error(`Local conformance failed for ${failures} site(s).`);
  process.exitCode = 1;
} else {
  console.log("All three local sites returned Result: PASS.");
}