import type { ReceiptCoverageCap, ReceiptDecision } from "@priormesh/consent-receipt";

export interface DecisionInput {
  procedure_code: string;
  diagnosis_code: string;
  plan_tier: string;
  clinical_justification_code?: string;
}

export interface PolicyDecision {
  decision: ReceiptDecision;
  rule_id: string;
  coverage_cap?: ReceiptCoverageCap;
  summary: string;
  rationale?: string;
  missing_fields?: string[];
}

interface PrivateRule {
  procedure_code: string;
  diagnosis_code: string;
  plan_tier: string;
  clinical_justification_code?: string;
  decision: "approved";
  rule_id: string;
  coverage_cap: { amount: number; currency: string };
}

const PRIVATE_POLICY_BUILD_MARKER = "PM_PRIVATE_POLICY_INTERNAL_ONLY";

const privatePolicyCatalog: PrivateRule[] = [
  {
    procedure_code: "MRI-LUMBAR",
    diagnosis_code: "M54.5",
    plan_tier: "GOLD",
    decision: "approved",
    rule_id: "PM-RULE-MRI-01",
    coverage_cap: { amount: 650, currency: "GBP" },
  },
  {
    procedure_code: "CT-ABDOMEN",
    diagnosis_code: "R10.9",
    plan_tier: "GOLD",
    decision: "approved",
    rule_id: "PM-RULE-CT-02",
    coverage_cap: { amount: 920, currency: "GBP" },
  },
  {
    procedure_code: "CT-CHEST",
    diagnosis_code: "R07.9",
    plan_tier: "GOLD",
    clinical_justification_code: "CLINICAL-NECESSITY-01",
    decision: "approved",
    rule_id: "PM-RULE-CT-03",
    coverage_cap: { amount: 480, currency: "GBP" },
  },
];

const baseRequiredFields = ["request_id", "procedure_code", "diagnosis_code", "plan_tier"];

export function getProcedureRequirements(procedureCode: string): {
  requires_prior_authorisation: true;
  procedure_code: string;
  required_fields: string[];
  optional_fields: string[];
} {
  const chestScan = procedureCode === "CT-CHEST";
  return {
    requires_prior_authorisation: true,
    procedure_code: procedureCode,
    required_fields: chestScan ? [...baseRequiredFields, "clinical_justification_code"] : [...baseRequiredFields],
    optional_fields: chestScan ? [] : ["clinical_justification_code"],
  };
}

function denied(rationale: string): PolicyDecision {
  return {
    decision: "denied",
    rule_id: "PM-RULE-DENY-01",
    summary: "This synthetic request does not meet the demonstration coverage criteria.",
    rationale,
  };
}

export function evaluatePolicy(input: DecisionInput): PolicyDecision {
  if (input.procedure_code === "CT-CHEST" && !input.clinical_justification_code) {
    return {
      decision: "more_info_required",
      rule_id: "PM-RULE-INFO-01",
      summary: "A minimum coded clinical justification is needed before a decision can be made.",
      missing_fields: ["clinical_justification_code"],
    };
  }

  const match = privatePolicyCatalog.find((rule) =>
    rule.procedure_code === input.procedure_code &&
    rule.diagnosis_code === input.diagnosis_code &&
    rule.plan_tier === input.plan_tier &&
    rule.clinical_justification_code === input.clinical_justification_code,
  );
  if (match) {
    return {
      decision: match.decision,
      rule_id: match.rule_id,
      coverage_cap: { ...match.coverage_cap },
      summary: "Prior authorisation is approved under the synthetic demonstration policy.",
      rationale: "The coded request meets the synthetic demonstration criteria.",
    };
  }

  if (input.diagnosis_code === "Z00.0") {
    return denied("The coded request is for routine screening, which is not covered by this synthetic policy.");
  }
  if (input.procedure_code === "MRI-WHOLE-BODY") {
    return denied("This synthetic demonstration does not cover whole-body MRI screening.");
  }
  if (input.procedure_code === "CT-CHEST") {
    return {
      decision: "more_info_required",
      rule_id: "PM-RULE-INFO-01",
      summary: "A minimum coded clinical justification is needed before a decision can be made.",
      missing_fields: ["clinical_justification_code"],
    };
  }
  return denied("The coded procedure, diagnosis and plan combination is not covered by this synthetic demonstration policy.");
}

void PRIVATE_POLICY_BUILD_MARKER;