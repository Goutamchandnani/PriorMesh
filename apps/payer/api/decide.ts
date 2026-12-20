import { createSignedReceipt } from "@priormesh/consent-receipt";
import { applyPayerCors, handlePreflight, type PayerApiRequest, type PayerApiResponse, setNoStore } from "./_http.ts";
import { getSigningConfiguration } from "./_keys.ts";
import { evaluatePolicy } from "./_policy.ts";

const acceptedFields = new Set([
  "request_id",
  "procedure_code",
  "diagnosis_code",
  "plan_tier",
  "clinical_justification_code",
]);
const codePattern = /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
const diagnosisPattern = /^[A-Z][0-9]{2}(?:\.[A-Z0-9]{1,2})?$/;
const receiptLifetimeMs = 14 * 24 * 60 * 60 * 1000;

interface ValidatedInput {
  request_id: string;
  procedure_code: string;
  diagnosis_code: string;
  plan_tier: string;
  clinical_justification_code?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseBody(body: unknown): unknown {
  if (typeof body !== "string") {
    return body;
  }
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
}

function validateInput(value: unknown): { input?: ValidatedInput; error?: string } {
  if (!isRecord(value)) {
    return { error: "Request body must be a JSON object." };
  }
  if (Object.keys(value).some((field) => !acceptedFields.has(field))) {
    return { error: "Unexpected fields are not accepted; send coded fields only." };
  }

  const required = ["request_id", "procedure_code", "diagnosis_code", "plan_tier"];
  if (required.some((field) => !Object.hasOwn(value, field))) {
    return { error: "Required coded fields are missing." };
  }

  const { request_id, procedure_code, diagnosis_code, plan_tier, clinical_justification_code } = value;
  if (typeof request_id !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(request_id) ||
      typeof procedure_code !== "string" || procedure_code.length > 40 || !codePattern.test(procedure_code) ||
      typeof diagnosis_code !== "string" || diagnosis_code.length > 12 || !diagnosisPattern.test(diagnosis_code) ||
      typeof plan_tier !== "string" || !["GOLD", "SILVER", "BRONZE"].includes(plan_tier)) {
    return { error: "One or more coded fields are invalid." };
  }
  let validatedClinicalJustificationCode: string | undefined;
  if (clinical_justification_code !== undefined &&
      (typeof clinical_justification_code !== "string" || clinical_justification_code.length > 40 ||
       !codePattern.test(clinical_justification_code))) {
    return { error: "The clinical justification code is invalid." };
  }
  if (typeof clinical_justification_code === "string") {
    validatedClinicalJustificationCode = clinical_justification_code;
  }

  return {
    input: {
      request_id,
      procedure_code,
      diagnosis_code,
      plan_tier,
      ...(validatedClinicalJustificationCode === undefined ? {} : {
        clinical_justification_code: validatedClinicalJustificationCode,
      }),
    },
  };
}

export default async function handler(request: PayerApiRequest, response: PayerApiResponse): Promise<void> {
  setNoStore(response);
  if (handlePreflight(request, response, "POST, OPTIONS")) {
    return;
  }
  if (!applyPayerCors(request, response)) {
    return;
  }
  if (request.method?.toUpperCase() !== "POST") {
    response.setHeader("Allow", "POST, OPTIONS");
    response.status(405).json({ error: "Method not allowed." });
    return;
  }

  const validated = validateInput(parseBody(request.body));
  if (!validated.input) {
    response.status(400).json({ error: validated.error });
    return;
  }

  const input = validated.input;
  const policyDecision = evaluatePolicy(input);
  try {
    const signing = getSigningConfiguration();
    const sharedFields = ["request_id", "procedure_code", "diagnosis_code", "plan_tier"];
    if (input.clinical_justification_code !== undefined) {
      sharedFields.push("clinical_justification_code");
    }
    const receipt = await createSignedReceipt({
      issuer: signing.issuer,
      kid: signing.kid,
      request_id: input.request_id,
      decision: policyDecision.decision,
      rule_id: policyDecision.rule_id,
      shared_fields: sharedFields,
      ...(policyDecision.coverage_cap ? { coverage_cap: policyDecision.coverage_cap } : {}),
    }, signing.privateKeyJwk, { expiresInMs: receiptLifetimeMs });

    response.status(200).json({
      receipt,
      summary: policyDecision.summary,
      ...(policyDecision.rationale ? { rationale: policyDecision.rationale } : {}),
      ...(policyDecision.missing_fields ? { missing_fields: policyDecision.missing_fields } : {}),
    });
  } catch {
    response.status(503).json({ error: "Decision signing is unavailable; no signed receipt was issued." });
  }
}