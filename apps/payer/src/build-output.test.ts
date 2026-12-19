import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEV_DEMO_PRIVATE_KEY_JWK } from "../api/_dev-key.ts";

function readFiles(directory: string): string[] {
  if (!existsSync(directory)) {
    return [];
  }
  return readdirSync(directory).flatMap((name) => {
    const path = `${directory}/${name}`;
    return statSync(path).isDirectory() ? readFiles(path) : [readFileSync(path, "utf8")];
  });
}

describe("payer public and built output", () => {
  it("keeps private policy internals and private signing material out of public assets and dist", () => {
    const dist = new URL("../dist/", import.meta.url).pathname;
    const publicAssets = new URL("../public/", import.meta.url).pathname;
    const policySource = readFileSync(new URL("../api/_policy.ts", import.meta.url), "utf8");
    const output = [...readFiles(dist), ...readFiles(publicAssets)].join("\n");
    const privatePolicyFragments = [
      "PM_PRIVATE_POLICY_INTERNAL_ONLY",
      "privatePolicyCatalog",
      "PM-RULE-MRI-01",
      "PM-RULE-CT-02",
      "PM-RULE-CT-03",
      "CLINICAL-NECESSITY-01",
      "amount: 650, currency: \"GBP\"",
      "amount: 920, currency: \"GBP\"",
      "amount: 480, currency: \"GBP\"",
    ];

    expect(readFiles(dist).length).toBeGreaterThan(0);
    for (const fragment of privatePolicyFragments) {
      expect(policySource).toContain(fragment);
      expect(output).not.toContain(fragment);
    }
    expect(output).not.toMatch(/amount\s*:\s*(?:650|920|480)\s*,\s*currency\s*:\s*["']GBP["']/);
    expect(output).not.toMatch(/"d"\s*:/);
    expect(output).not.toContain(DEV_DEMO_PRIVATE_KEY_JWK.d);
    expect(output).not.toContain("PAYER_SIGNING_KEY_JWK");
  });
});