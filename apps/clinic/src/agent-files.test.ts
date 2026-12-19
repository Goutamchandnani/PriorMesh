import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const readPublic = (path: string) => readFileSync(new URL(`../public/${path}`, import.meta.url), "utf8");

describe("clinic public agent files", () => {
  it("publishes a linked clinic network, two grounded agents, and exact private-context rules", () => {
    const manifest = JSON.parse(readPublic("agent-manifest.json"));
    const networkEntry = manifest.networks[0];
    const network = JSON.parse(readPublic(networkEntry.hocon.replace("./", "")));
    const links = JSON.parse(readPublic("links.json"));

    expect(networkEntry.name).toBe("priormesh_clinic");
    expect(networkEntry.front_man).toBe("clinic_referral_assistant");
    expect(networkEntry.hocon).toBe("./priormesh_clinic.network.json");
    expect(manifest.allowed_peers).toEqual(["http://[::1]:5174"]);
    expect(manifest.peer_policy.mode).toBe("closed");
    expect(network.tools.filter((tool: { function?: unknown }) => tool.function).length).toBeGreaterThanOrEqual(2);
    expect(network.tools.some((tool: { name: string }) => tool.name === networkEntry.front_man)).toBe(true);
    expect(network.tools.some((tool: { name: string }) => tool.name === "clinic_minimisation_specialist")).toBe(true);
    expect(network.tools.some((tool: { toolbox?: string }) => tool.toolbox === "website_check_requirements")).toBe(true);
    expect(network.tools.some((tool: { toolbox?: string }) => tool.toolbox === "website_prepare_prior_auth")).toBe(true);
    expect(network.tools.some((tool: { toolbox?: string }) => tool.toolbox === "website_submit_prior_auth")).toBe(true);
    expect(links.networks.priormesh_clinic).toEqual({});

    const frontAgent = network.tools.find((tool: { name: string }) => tool.name === networkEntry.front_man);
    const minimisationAgent = network.tools.find((tool: { name: string }) => tool.name === "clinic_minimisation_specialist");
    expect(frontAgent.tools).not.toContain("http://[::1]:5174/priormesh_payer");
    expect(frontAgent.tools).toContain("clinic_minimisation_specialist");
    expect(minimisationAgent.tools).toContain("http://[::1]:5174/priormesh_payer");
    expect(frontAgent.allow.to_downstream.sly_data).toEqual([
      "request_id", "procedure_code", "diagnosis_code", "plan_tier", "clinical_justification_code",
    ]);
    expect(frontAgent.allow.from_downstream.sly_data).toEqual([
      "decision", "rule_id", "coverage_cap", "shared_fields", "request_id",
    ]);
    expect(manifest.actions.agentTools).toContain("submit_prior_auth");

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