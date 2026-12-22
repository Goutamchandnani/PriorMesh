import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const readPublic = (path: string) => readFileSync(new URL(`../public/${path}`, import.meta.url), "utf8");

describe("appeals public agent files", () => {
  it("publishes a closed appeals network, two agents, grounded actions, and exact private-context rules", () => {
    const manifest = JSON.parse(readPublic("agent-manifest.json"));
    const networkEntry = manifest.networks[0];
    const network = JSON.parse(readPublic(networkEntry.hocon.replace("./", "")));
    const links = JSON.parse(readPublic("links.json"));

    expect(networkEntry.name).toBe("priormesh_appeals");
    expect(networkEntry.front_man).toBe("appeals_review_assistant");
    expect(networkEntry.hocon).toBe("./priormesh_appeals.network.json");
    expect(manifest.allowed_peers).toEqual([]);
    expect(manifest.peer_policy.mode).toBe("closed");
    expect(network.tools.filter((tool: { function?: unknown }) => tool.function).length).toBeGreaterThanOrEqual(2);
    expect(network.tools.some((tool: { name: string }) => tool.name === networkEntry.front_man)).toBe(true);
    expect(network.tools.some((tool: { name: string }) => tool.name === "appeals_verification_specialist")).toBe(true);
    expect(network.tools.some((tool: { toolbox?: string }) => tool.toolbox === "website_verify_evidence_pack")).toBe(true);
    expect(network.tools.some((tool: { toolbox?: string }) => tool.toolbox === "website_record_appeal_decision")).toBe(false);
    expect(links.networks.priormesh_appeals).toEqual({});

    const frontAgent = network.tools.find((tool: { name: string }) => tool.name === networkEntry.front_man);
    expect(frontAgent.tools).toContain("appeals_verification_specialist");
    expect(frontAgent.tools).not.toContain("website_record_appeal_decision");
    expect(frontAgent.instructions).toMatch(/loaded on the Appeals page.*call website_verify_evidence_pack with no arguments/i);
    expect(frontAgent.instructions).toMatch(/strictly read-only verification and explanation/i);
    expect(frontAgent.instructions).toMatch(/cannot approve, overturn, uphold, or decide an appeal/i);
    expect(frontAgent.instructions).toMatch(/only a human utilisation reviewer.*explicit on-page confirmation/i);
    expect(frontAgent.allow.to_upstream.sly_data).toEqual([
      "request_id", "decision", "rule_id", "shared_fields", "appeal_outcome",
    ]);
    expect(manifest.actions.agentTools).toEqual(["verify_evidence_pack"]);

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
});