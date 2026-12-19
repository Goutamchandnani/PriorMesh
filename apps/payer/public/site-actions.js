export function registerActions(actions) {
  actions.register({
    name: "check_requirements",
    description: "Read the minimum coded fields required for prior authorisation of a procedure.",
    effect: "read",
    inputSchema: {
      type: "object",
      properties: {
        procedure_code: { type: "string", minLength: 1, maxLength: 40 },
      },
      required: ["procedure_code"],
      additionalProperties: false,
    },
    execute: async ({ procedure_code }) => {
      const url = new URL("/api/requirements", globalThis.location.origin);
      url.searchParams.set("procedure_code", procedure_code);
      const response = await fetch(url);
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error ?? "Requirements could not be checked.");
      }
      return result;
    },
  });

  actions.register({
    name: "evaluate_prior_auth",
    description: "After visitor confirmation, evaluate one synthetic coded prior-authorisation request and return its signed decision receipt.",
    effect: "irreversible",
    inputSchema: {
      type: "object",
      properties: {
        request_id: { type: "string", minLength: 1, maxLength: 80 },
        procedure_code: { type: "string", minLength: 1, maxLength: 40 },
        diagnosis_code: { type: "string", minLength: 1, maxLength: 12 },
        plan_tier: { type: "string", enum: ["GOLD", "SILVER", "BRONZE"] },
        clinical_justification_code: { type: "string", maxLength: 40 },
      },
      required: ["request_id", "procedure_code", "diagnosis_code", "plan_tier"],
      additionalProperties: false,
    },
    execute: async (input) => {
      const payload = {
        request_id: input.request_id,
        procedure_code: input.procedure_code,
        diagnosis_code: input.diagnosis_code,
        plan_tier: input.plan_tier,
        ...(input.clinical_justification_code === undefined
          ? {}
          : { clinical_justification_code: input.clinical_justification_code }),
      };
      const response = await fetch("/api/decide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error ?? "The synthetic decision could not be created.");
      }
      return result;
    },
  });
}