import { describe, expect, it } from "vitest";
import { PRIORMESH_CONSENT_RECEIPT_VERSION } from "./index.js";

describe("consent-receipt package stub", () => {
  it("exports its version as a string", () => {
    expect(typeof PRIORMESH_CONSENT_RECEIPT_VERSION).toBe("string");
  });
});