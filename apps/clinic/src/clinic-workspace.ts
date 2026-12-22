import {
  getActiveSyntheticCaseId,
  prepareSyntheticCase,
  type DecisionResponse,
  type DemoPresetId,
  type RequirementsResponse,
} from "./clinic-service.js";

export interface ClinicWorkspaceState {
  caseId: DemoPresetId;
  requirements: RequirementsResponse | null;
  prepared: ReturnType<typeof prepareSyntheticCase> | null;
  decision: DecisionResponse | null;
  tamperResult: {
    blocked: boolean;
    status: string;
    artifactMismatch: boolean;
    injectionFlags: string[];
  } | null;
}

export type ClinicWorkspaceUpdate =
  | { type: "requirements-checked"; caseId: DemoPresetId; requirements: RequirementsResponse }
  | { type: "fields-prepared"; caseId: DemoPresetId; sharedFields: Record<string, unknown> }
  | { type: "decision-received"; caseId: DemoPresetId; decision: DecisionResponse };

export type ClinicWorkspaceAction = ClinicWorkspaceUpdate
  | { type: "case-selected"; caseId: DemoPresetId }
  | { type: "tamper-demo-finished"; caseId: DemoPresetId; result: NonNullable<ClinicWorkspaceState["tamperResult"]> };

export function createClinicWorkspaceState(caseId: DemoPresetId = getActiveSyntheticCaseId()): ClinicWorkspaceState {
  return { caseId, requirements: null, prepared: null, decision: null, tamperResult: null };
}

function fieldsMatch(expected: Record<string, unknown>, actual: Record<string, unknown>): boolean {
  const expectedNames = Object.keys(expected).sort();
  const actualNames = Object.keys(actual).sort();
  return expectedNames.length === actualNames.length &&
    expectedNames.every((field, index) => field === actualNames[index] && expected[field] === actual[field]);
}

export function clinicWorkspaceReducer(state: ClinicWorkspaceState, action: ClinicWorkspaceAction): ClinicWorkspaceState {
  if (action.type === "case-selected") {
    return createClinicWorkspaceState(action.caseId);
  }
  if (action.caseId !== state.caseId) {
    return state;
  }
  switch (action.type) {
    case "requirements-checked":
      return { ...state, requirements: action.requirements, decision: null };
    case "fields-prepared": {
      const prepared = prepareSyntheticCase(action.caseId);
      if (!fieldsMatch(prepared.shared, action.sharedFields)) {
        return state;
      }
      return { ...state, prepared, decision: null };
    }
    case "decision-received":
      return { ...state, decision: action.decision };
    case "tamper-demo-finished":
      return { ...state, tamperResult: action.result };
  }
}