import {
  checkRequirements,
  getSyntheticCase,
  prepareSyntheticCase,
  submitPriorAuthorization,
  type DemoPresetId,
} from "./clinic-service.js";
import { publishClinicWorkspaceUpdate, requestClinicPageConfirmation } from "./clinic-page-events.js";

const emptyObjectSchema = {
  type: "object",
  properties: {},
  additionalProperties: false,
} as const;

export function registerClinicActions(actions: { register: (definition: Record<string, unknown>) => unknown }): void {
  let payerContactDeclined = false;

  actions.register({
    name: "check_requirements",
    description: "Ask the visitor before contacting the Payer to check the selected synthetic case's public requirements. Sends only its coded procedure_code; call before preparing a request.",
    effect: "read",
    inputSchema: emptyObjectSchema,
    execute: async () => {
      if (payerContactDeclined) {
        return { ok: false, cancelled: true, message: "Payer flow stopped after permission was declined; use the Clinic page controls or reload to start again." };
      }
      const selected = getSyntheticCase();
      if (!await requestClinicPageConfirmation({ kind: "requirements", procedure_code: selected.procedure_code })) {
        payerContactDeclined = true;
        return { ok: false, cancelled: true, message: "Payer not contacted because permission was not granted. The payer flow is stopped." };
      }
      try {
        const requirements = await checkRequirements(selected.procedure_code);
        publishClinicWorkspaceUpdate({ type: "requirements-checked", caseId: selected.id, requirements });
        return { ok: true, ...requirements };
      } catch (error) {
        return { ok: false, reason: error instanceof Error ? error.message : "Payer requirements could not be checked." };
      }
    },
  });

  actions.register({
    name: "prepare_prior_auth",
    description: "Filter the selected synthetic case to the named coded fields and place only those fields in private context. Patient name, synthetic ID, date of birth and notes stay in Clinic.",
    effect: "write",
    inputSchema: emptyObjectSchema,
    slyData: { writes: ["request_id", "procedure_code", "diagnosis_code", "plan_tier", "clinical_justification_code"] },
    execute: () => {
      if (payerContactDeclined) {
        return { ok: false, cancelled: true, message: "Payer flow stopped after requirements-contact permission was declined." };
      }
      const prepared = prepareSyntheticCase();
      const selected = getSyntheticCase();
      publishClinicWorkspaceUpdate({ type: "fields-prepared", caseId: selected.id, sharedFields: prepared.shared });
      return {
        ok: true,
        ...prepared.shared,
        prepared_fields: prepared.sharedFieldNames,
        sly_data: prepared.shared,
      };
    },
  });

  actions.register({
    name: "submit_prior_auth",
    description: "Submit the prepared synthetic coded request to the pinned payer after the browser obtains explicit visitor confirmation. Sends only request_id, procedure_code, diagnosis_code, plan_tier and optional clinical_justification_code; verifies the signed, expiring receipt before returning it.",
    effect: "irreversible",
    confirmsInWindow: true,
    inputSchema: emptyObjectSchema,
    slyData: { reads: ["request_id", "procedure_code", "diagnosis_code", "plan_tier", "clinical_justification_code"] },
    execute: async (_input: unknown, context?: { slyData?: Record<string, unknown> }) => {
      if (payerContactDeclined) {
        return { ok: false, cancelled: true, message: "Payer flow stopped after requirements-contact permission was declined." };
      }
      const selected = getSyntheticCase();
      const prepared = prepareSyntheticCase(selected.id as DemoPresetId);
      const contextFields = context?.slyData ?? {};
      const privateContext = Object.fromEntries(Object.entries(contextFields).filter(([field]) =>
        ["request_id", "procedure_code", "diagnosis_code", "plan_tier", "clinical_justification_code"].includes(field),
      ));
      const preparedFields = Object.keys(prepared.shared).sort();
      const contextFieldsSorted = Object.keys(privateContext).sort();
      if (JSON.stringify(contextFieldsSorted) !== JSON.stringify(preparedFields) ||
          preparedFields.some((field) => privateContext[field] !== prepared.shared[field])) {
        return { ok: false, reason: "Prepare the currently selected synthetic case before submitting." };
      }
      if (!await requestClinicPageConfirmation({ kind: "submit", shared_fields: prepared.shared as Record<string, string> })) {
        return { ok: false, cancelled: true, message: "Submission was cancelled in the Clinic page; no payer decision request was sent." };
      }
      const decision = await submitPriorAuthorization(selected, { confirmed: true });
      publishClinicWorkspaceUpdate({ type: "decision-received", caseId: selected.id, decision });
      const cap = decision.receipt.coverage_cap;
      return {
        ok: true,
        ...prepared.shared,
        decision: decision.receipt.decision,
        rule_id: decision.receipt.rule_id,
        coverage_cap_gbp: cap && typeof cap === "object" && cap.currency === "GBP" ? cap.amount : null,
        expires_at: decision.receipt.expires_at,
        kid: decision.receipt.kid,
        verified: decision.verification.valid,
        summary: decision.summary,
      };
    },
  });
}
