import { generateSigningKeyPair, InMemoryNonceStore, verifyReceipt, type SignedReceipt } from "@priormesh/consent-receipt";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import decideHandler from "./decide.ts";
import requirementsHandler from "./requirements.ts";
import type { PayerApiRequest, PayerApiResponse } from "./_http.ts";

interface ApiResult {
  statusCode: number;
  headers: Record<string, string>;
  body: unknown;
}

interface DecisionBody {
  receipt: SignedReceipt;
  summary: string;
  rationale?: string;
  missing_fields?: string[];
}

interface RequirementsBody {
  requires_prior_authorisation: boolean;
  required_fields: string[];
  coverage_cap?: unknown;
  rule_id?: unknown;
}

const signingEnvironmentNames = ["PAYER_SIGNING_KEY_JWK", "PAYER_SIGNING_KEY_ID", "PAYER_ISSUER_ORIGIN"] as const;
const previousSigningEnvironment = Object.fromEntries(
  signingEnvironmentNames.map((name) => [name, process.env[name]]),
);
let publicKeyDocument: { kid: string; issuer: string; kty: "OKP"; crv: "Ed25519"; x: string; note: string };
let publicKeyJwk: JsonWebKey;
const localHeaders = {
  host: "localhost:5174",
  origin: "http://localhost:5173",
};

async function callApi(
  handler: (request: PayerApiRequest, response: PayerApiResponse) => unknown,
  request: PayerApiRequest,
): Promise<ApiResult> {
  const result: ApiResult = { statusCode: 200, headers: {}, body: undefined };
  const response: PayerApiResponse = {
    setHeader(name, value) {
      result.headers[name.toLowerCase()] = value;
    },
    status(code) {
      result.statusCode = code;
      return this;
    },
    json(body) {
      result.body = body;
    },
  };
  await handler(request, response);
  return result;
}

function decide(body: unknown) {
  return callApi(decideHandler, { method: "POST", headers: localHeaders, body });
}

describe("payer decision API", () => {
  beforeAll(async () => {
    const keyPair = await generateSigningKeyPair();
    const kid = "priormesh-payer-test";
    const issuer = "https://payer.priormesh.example";
    process.env.PAYER_SIGNING_KEY_JWK = JSON.stringify(keyPair.privateKeyJwk);
    process.env.PAYER_SIGNING_KEY_ID = kid;
    process.env.PAYER_ISSUER_ORIGIN = issuer;
    publicKeyDocument = {
      kid,
      issuer,
      kty: "OKP",
      crv: "Ed25519",
      x: keyPair.publicKeyJwk.x ?? "",
      note: "Ephemeral test key.",
    };
    publicKeyJwk = { ...keyPair.publicKeyJwk, alg: "EdDSA", ext: true, key_ops: ["verify"] };
  });

  afterAll(() => {
    for (const name of signingEnvironmentNames) {
      const value = previousSigningEnvironment[name];
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
    }
  });
  it("approves a synthetic MRI request with an expiring cap receipt", async () => {
    const result = await decide({
      request_id: "case-approved-1",
      procedure_code: "MRI-LUMBAR",
      diagnosis_code: "M54.5",
      plan_tier: "GOLD",
    });
    const body = result.body as DecisionBody;

    expect(result.statusCode).toBe(200);
    expect(body.receipt.decision).toBe("approved");
    expect(body.receipt.rule_id).toBe("PM-RULE-MRI-01");
    expect(body.receipt.coverage_cap).toEqual({ amount: 650, currency: "GBP" });
    expect(Date.parse(body.receipt.expires_at)).toBeGreaterThan(Date.parse(body.receipt.issued_at));
    expect(Date.parse(body.receipt.expires_at) - Date.parse(body.receipt.issued_at)).toBeGreaterThanOrEqual(13 * 24 * 60 * 60 * 1000);
    expect(result.headers["access-control-allow-origin"]).toBe("http://localhost:5173");
    expect(result.headers["access-control-allow-origin"]).not.toBe("*");
  });

  it("approves another synthetic procedure without publishing its private rule table", async () => {
    const result = await decide({
      request_id: "case-ct-abdomen-1",
      procedure_code: "CT-ABDOMEN",
      diagnosis_code: "R10.9",
      plan_tier: "GOLD",
    });
    const body = result.body as DecisionBody;

    expect(result.statusCode).toBe(200);
    expect(body.receipt.decision).toBe("approved");
    expect(body.receipt.rule_id).toBe("PM-RULE-CT-02");
  });

  it("denies routine screening with a non-identifying rationale", async () => {
    const result = await decide({
      request_id: "case-denied-1",
      procedure_code: "MRI-LUMBAR",
      diagnosis_code: "Z00.0",
      plan_tier: "GOLD",
    });
    const body = result.body as DecisionBody;

    expect(result.statusCode).toBe(200);
    expect(body.receipt.decision).toBe("denied");
    expect(body.receipt.rule_id).toBe("PM-RULE-DENY-01");
    expect(body.rationale).toMatch(/routine screening/i);
    expect(body.receipt).not.toHaveProperty("coverage_cap");
  });

  it("requests only the missing coded field for a chest CT", async () => {
    const result = await decide({
      request_id: "case-info-1",
      procedure_code: "CT-CHEST",
      diagnosis_code: "R07.9",
      plan_tier: "GOLD",
    });
    const body = result.body as DecisionBody;

    expect(result.statusCode).toBe(200);
    expect(body.receipt.decision).toBe("more_info_required");
    expect(body.receipt.rule_id).toBe("PM-RULE-INFO-01");
    expect(body.missing_fields).toEqual(["clinical_justification_code"]);
  });

  it("accepts a coded clinical justification and includes it in the signed fields", async () => {
    const result = await decide({
      request_id: "case-ct-chest-approved-1",
      procedure_code: "CT-CHEST",
      diagnosis_code: "R07.9",
      plan_tier: "GOLD",
      clinical_justification_code: "CLINICAL-NECESSITY-01",
    });
    const body = result.body as DecisionBody;

    expect(result.statusCode).toBe(200);
    expect(body.receipt.decision).toBe("approved");
    expect(body.receipt.shared_fields).toContain("clinical_justification_code");
  });

  it("rejects missing required fields with 400", async () => {
    const result = await decide({ request_id: "case-missing-1", procedure_code: "MRI-LUMBAR" });

    expect(result.statusCode).toBe(400);
    expect((result.body as { error?: string }).error).toMatch(/required coded fields/i);
  });

  it("rejects malformed coded input with 400", async () => {
    const result = await decide({
      request_id: "case-invalid-1",
      procedure_code: "mri lumbar",
      diagnosis_code: "M54.5",
      plan_tier: "GOLD",
    });

    expect(result.statusCode).toBe(400);
  });

  it("fails closed when no signing key is configured", async () => {
    const configuredKey = process.env.PAYER_SIGNING_KEY_JWK;
    delete process.env.PAYER_SIGNING_KEY_JWK;
    try {
      const result = await decide({
        request_id: "case-no-key-1",
        procedure_code: "MRI-LUMBAR",
        diagnosis_code: "M54.5",
        plan_tier: "GOLD",
      });
      expect(result.statusCode).toBe(503);
      expect(result.body).toEqual({ error: "Decision signing is unavailable; no signed receipt was issued." });
    } finally {
      if (configuredKey === undefined) {
        delete process.env.PAYER_SIGNING_KEY_JWK;
      } else {
        process.env.PAYER_SIGNING_KEY_JWK = configuredKey;
      }
    }
  });

  it.each(["patient_name", "nhs_number", "ssn", "clinical_notes"])("rejects unexpected %s without echoing its value", async (field) => {
    const privateValue = "Synthetic Person 999";
    const result = await decide({
      request_id: "case-phi-1",
      procedure_code: "MRI-LUMBAR",
      diagnosis_code: "M54.5",
      plan_tier: "GOLD",
      [field]: privateValue,
    });

    expect(result.statusCode).toBe(400);
    expect(JSON.stringify(result.body)).not.toContain(privateValue);
  });

  it("verifies the API receipt with the published public key and rejects tampering", async () => {
    const result = await decide({
      request_id: "case-verify-1",
      procedure_code: "MRI-LUMBAR",
      diagnosis_code: "M54.5",
      plan_tier: "GOLD",
    });
    const body = result.body as DecisionBody;
    const receipt = body.receipt;
    const verified = await verifyReceipt(receipt, publicKeyJwk, {
      expectedIssuer: publicKeyDocument.issuer,
      nonceStore: new InMemoryNonceStore(),
    });
    const tampered = await verifyReceipt({ ...receipt, request_id: "case-changed" }, publicKeyJwk, {
      expectedIssuer: publicKeyDocument.issuer,
      nonceStore: new InMemoryNonceStore(),
    });

    expect(verified.valid).toBe(true);
    expect(tampered.valid).toBe(false);
  });

  it("serves minimum requirements without tariff or decision details", async () => {
    const result = await callApi(requirementsHandler, {
      method: "GET",
      headers: localHeaders,
      query: { procedure_code: "CT-CHEST" },
    });
    const body = result.body as RequirementsBody;

    expect(result.statusCode).toBe(200);
    expect(body.requires_prior_authorisation).toBe(true);
    expect(body.required_fields).toContain("clinical_justification_code");
    expect(body).not.toHaveProperty("coverage_cap");
    expect(body).not.toHaveProperty("rule_id");
  });

  it("rejects malformed requirements queries with 400", async () => {
    const result = await callApi(requirementsHandler, {
      method: "GET",
      headers: localHeaders,
      query: { procedure_code: "not a code" },
    });

    expect(result.statusCode).toBe(400);
  });

  it("does not grant CORS access to an unconfigured origin", async () => {
    const result = await callApi(requirementsHandler, {
      method: "GET",
      headers: { host: "localhost:5174", origin: "https://untrusted.example" },
      query: { procedure_code: "MRI-LUMBAR" },
    });

    expect(result.statusCode).toBe(403);
    expect(result.headers["access-control-allow-origin"]).toBeUndefined();
  });
});