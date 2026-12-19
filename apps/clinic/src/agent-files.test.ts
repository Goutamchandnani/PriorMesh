import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const readPublic = (path: string) => readFileSync(new URL(`../public/${path}`, import.meta.url), "utf8");

describe("clinic public agent files", () => {
  it("publishes a valid manifest, two agents, a grounded action, and links", () => {
    const manifest = JSON.parse(readPublic("agent-manifest.json"));
    const networkEntry = manifest.networks[0];
    const network = JSON.parse(readPublic(networkEntry.hocon.replace("./", "")));
    const links = JSON.parse(readPublic("links.json"));

    expect(networkEntry.name).toBe("priormesh_clinic");
    expect(networkEntry.front_man).toBe("clinic_referral_assistant");
    expect(networkEntry.hocon).toBe("./priormesh_clinic.network.json");
    expect(network.tools.filter((tool: { function?: unknown }) => tool.function).length).toBeGreaterThanOrEqual(2);
    expect(network.tools.some((tool: { name: string }) => tool.name === networkEntry.front_man)).toBe(true);
    expect(network.tools.some((tool: { toolbox?: string }) => tool.toolbox === "website_get_site_status")).toBe(true);
    expect(links.networks.priormesh_clinic).toEqual({});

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

  it("ships the upstream runtime entry unchanged", () => {
    const appRuntime = readPublic("runtime/index.js");
    const upstreamRuntime = readFileSync(new URL("../../../vendor/agentic-web/runtime/index.js", import.meta.url), "utf8");
    const hash = (value: string) => createHash("sha256").update(value).digest("hex");

    expect(hash(appRuntime)).toBe(hash(upstreamRuntime));
  });

  it("ignores local environment files and installed dependencies", () => {
    const ignore = readFileSync(new URL("../../../.gitignore", import.meta.url), "utf8");

    expect(ignore).toContain(".env");
    expect(ignore).toContain("node_modules/");
  });
});