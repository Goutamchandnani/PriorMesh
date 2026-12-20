import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const readPublic = (path: string) => readFileSync(new URL(`../public/${path}`, import.meta.url), "utf8");

describe("payer public agent files", () => {
  it("publishes a valid manifest, two agents, a grounded action, and links", () => {
    const manifest = JSON.parse(readPublic("agent-manifest.json"));
    const networkEntry = manifest.networks[0];
    const network = JSON.parse(readPublic(networkEntry.hocon.replace("./", "")));
    const links = JSON.parse(readPublic("links.json"));

    expect(networkEntry.name).toBe("priormesh_payer");
    expect(networkEntry.front_man).toBe("payer_authorisation_assistant");
    expect(networkEntry.hocon).toBe("./priormesh_payer.network.json");
    expect(network.tools.filter((tool: { function?: unknown }) => tool.function).length).toBeGreaterThanOrEqual(2);
    expect(network.tools.some((tool: { name: string }) => tool.name === networkEntry.front_man)).toBe(true);
    expect(network.tools.some((tool: { toolbox?: string }) => tool.toolbox === "website_check_requirements")).toBe(true);
    expect(network.tools.some((tool: { toolbox?: string }) => tool.toolbox === "website_evaluate_prior_auth")).toBe(true);
    expect(links.networks.priormesh_payer).toEqual({});
    expect(JSON.stringify({ manifest, network })).not.toContain("PAYER_SIGNING_KEY_JWK");
    expect(JSON.stringify({ manifest, network })).not.toMatch(/amount\s*[:=]\s*\d+/);

    const visit = (value: unknown) => {
      if (Array.isArray(value)) {
        value.forEach(visit);
      } else if (value && typeof value === "object") {
        for (const [key, nested] of Object.entries(value)) {
          if (key === "sly_data") {
            expect(Array.isArray(nested)).toBe(true);
            expect(nested).not.toContain("*");
            expect(nested).not.toBe(true);
            expect((nested as unknown[]).every((field) => typeof field === "string")).toBe(true);
          } else {
            visit(nested);
          }
        }
      }
    };
    visit(network);
  });

  it("publishes only the payer's Ed25519 public key and demo notice", () => {
    const key = JSON.parse(readPublic("payer-public-key.json"));

    expect(key).toMatchObject({
      kid: "priormesh-payer-prod-2026-12",
      issuer: "https://priormesh-payer.vercel.app",
      kty: "OKP",
      crv: "Ed25519",
      x: expect.any(String),
    });
    expect(key.note).toMatch(/not a production trust anchor/i);
    expect(key).not.toHaveProperty("d");
  });

  it("ships the upstream runtime entry unchanged", () => {
    const appRuntime = readPublic("runtime/index.js");
    const upstreamRuntime = readFileSync(new URL("../../../vendor/agentic-web/runtime/index.js", import.meta.url), "utf8");
    const hash = (value: string) => createHash("sha256").update(value).digest("hex");

    expect(hash(appRuntime)).toBe(hash(upstreamRuntime));
  });
});