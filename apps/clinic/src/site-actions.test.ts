import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { checkRequirements, getSyntheticCase, submitPriorAuthorization } from "./clinic-service.js";
import { registerClinicActions } from "./site-actions.js";
import {
  CLINIC_CONFIRMATION_REQUEST_EVENT,
  CLINIC_WORKSPACE_UPDATE_EVENT,
  type ClinicPageConfirmationDetail,
} from "./clinic-page-events.js";
import { clinicWorkspaceReducer, createClinicWorkspaceState, type ClinicWorkspaceUpdate } from "./clinic-workspace.js";

vi.mock("./clinic-service.js", () => ({
  checkRequirements: vi.fn(async (procedureCode: string) => ({
    procedure_code: procedureCode,
    requires_prior_authorisation: true,
    required_fields: ["request_id", "procedure_code", "diagnosis_code", "plan_tier"],
    optional_fields: [],
    payer_kid: "payer-demo-key",
  })),
  getSyntheticCase: vi.fn(() => ({
    id: "approved",
    request_id: "demo-mri-lumbar-001",
    procedure_code: "MRI-LUMBAR",
    diagnosis_code: "M54.5",
    plan_tier: "GOLD",
    patient_name: "Avery Rowan",
    synthetic_patient_id: "SYNTH-CL-1042",
    date_of_birth: "1984-05-22",
    clinical_notes: "Synthetic private notes",
  })),
  prepareSyntheticCase: vi.fn(() => ({
    shared: {
      request_id: "demo-mri-lumbar-001",
      procedure_code: "MRI-LUMBAR",
      diagnosis_code: "M54.5",
      plan_tier: "GOLD",
    },
    withheld: { patient_name: "Avery Rowan", synthetic_patient_id: "SYNTH-CL-1042", clinical_notes: "Synthetic private notes" },
    sharedFieldNames: ["request_id", "procedure_code", "diagnosis_code", "plan_tier"],
    withheldFieldNames: ["patient_name", "synthetic_patient_id", "clinical_notes"],
  })),
  submitPriorAuthorization: vi.fn(async () => ({
    receipt: {
      decision: "approved",
      rule_id: "PM-RULE-MRI-01",
      coverage_cap: { amount: 650, currency: "GBP" },
      expires_at: "2027-01-05T12:00:00.000Z",
      kid: "payer-demo-key",
    },
    summary: "Approved within the synthetic tariff.",
    verification: { valid: true },
  })),
}));

interface ClinicAction {
  name: string;
  execute: (input?: unknown, context?: { slyData?: Record<string, unknown> }) => Promise<unknown>;
}

function registeredActions(): ClinicAction[] {
  const actions: ClinicAction[] = [];
  registerClinicActions({
    register: (definition) => {
      actions.push(definition as unknown as ClinicAction);
    },
  });
  return actions;
}

let workspaceState = createClinicWorkspaceState("approved");
let workspaceUpdates: ClinicWorkspaceUpdate[] = [];

function connectPage(confirmed: boolean): void {
  const page = new EventTarget();
  vi.stubGlobal("window", page);
  workspaceState = createClinicWorkspaceState("approved");
  workspaceUpdates = [];
  page.addEventListener(CLINIC_CONFIRMATION_REQUEST_EVENT, (event) => {
    event.preventDefault();
    const detail = (event as CustomEvent<ClinicPageConfirmationDetail>).detail;
    detail.resolve(confirmed);
  });
  page.addEventListener(CLINIC_WORKSPACE_UPDATE_EVENT, (event) => {
    const update = (event as CustomEvent<ClinicWorkspaceUpdate>).detail;
    workspaceUpdates.push(update);
    workspaceState = clinicWorkspaceReducer(workspaceState, update);
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("page confirmation dialogs", () => {
  it("does not use native window.confirm or window.alert in app source", () => {
    const sourceRoots = [
      new URL("./", import.meta.url),
      new URL("../../payer/src/", import.meta.url),
      new URL("../../appeals/src/", import.meta.url),
    ];
    const files: string[] = [];
    const visit = (directory: URL | string) => {
      const directoryPath = directory instanceof URL ? fileURLToPath(directory) : directory;
      for (const entry of readdirSync(directoryPath, { withFileTypes: true })) {
        const path = join(directoryPath, entry.name);
        if (entry.isDirectory()) {
          visit(path);
        } else if (/\.(?:[cm]?[jt]sx?)$/i.test(entry.name) && !/\.(?:test|spec)\./i.test(entry.name)) {
          files.push(path);
        }
      }
    };
    sourceRoots.forEach(visit);
    const nativeDialogs = files.flatMap((file) => {
      const source = readFileSync(file, "utf8");
      return /\b(?:window|globalThis)\s*\.\s*(?:confirm|alert)\s*\(/.test(source) ? [file] : [];
    });

    expect(nativeDialogs).toEqual([]);
  });
});

describe("Clinic website action workspace sync", () => {
  it("updates the same workspace state as page steps and returns only real coded fields", async () => {
    connectPage(true);
    const actions = registeredActions();
    const requirementsAction = actions.find(({ name }) => name === "check_requirements");
    const prepareAction = actions.find(({ name }) => name === "prepare_prior_auth");
    const submitAction = actions.find(({ name }) => name === "submit_prior_auth");
    const selected = getSyntheticCase();

    expect(requirementsAction && prepareAction && submitAction).toBeDefined();
    const requirements = await requirementsAction!.execute();
    expect(requirements).toMatchObject({ ok: true, procedure_code: "MRI-LUMBAR", payer_kid: "payer-demo-key" });
    expect(workspaceState.requirements?.payer_kid).toBe("payer-demo-key");

    const prepared = await prepareAction!.execute();
    expect(prepared).toMatchObject({
      ok: true,
      request_id: "demo-mri-lumbar-001",
      procedure_code: "MRI-LUMBAR",
      diagnosis_code: "M54.5",
      plan_tier: "GOLD",
      prepared_fields: ["request_id", "procedure_code", "diagnosis_code", "plan_tier"],
    });
    expect(workspaceState.prepared?.shared).toMatchObject({
      request_id: "demo-mri-lumbar-001",
      procedure_code: "MRI-LUMBAR",
      diagnosis_code: "M54.5",
      plan_tier: "GOLD",
    });
    expect(JSON.stringify(prepared)).not.toContain(selected.patient_name);
    expect(JSON.stringify(prepared)).not.toContain(selected.synthetic_patient_id);
    expect(JSON.stringify(prepared)).not.toContain(selected.date_of_birth);
    expect(JSON.stringify(prepared)).not.toContain(selected.clinical_notes);

    const submitted = await submitAction!.execute({}, { slyData: workspaceState.prepared?.shared });
    expect(submitted).toMatchObject({
      ok: true,
      request_id: "demo-mri-lumbar-001",
      procedure_code: "MRI-LUMBAR",
      diagnosis_code: "M54.5",
      plan_tier: "GOLD",
      decision: "approved",
      rule_id: "PM-RULE-MRI-01",
      coverage_cap_gbp: 650,
      kid: "payer-demo-key",
      verified: true,
    });
    expect(workspaceState.decision?.verification.valid).toBe(true);
    expect(workspaceUpdates.map(({ type }) => type)).toEqual([
      "requirements-checked",
      "fields-prepared",
      "decision-received",
    ]);
    expect(JSON.stringify(submitted)).not.toContain(selected.patient_name);
    expect(JSON.stringify(submitted)).not.toContain(selected.synthetic_patient_id);
    expect(JSON.stringify(submitted)).not.toContain(selected.date_of_birth);
    expect(JSON.stringify(submitted)).not.toContain(selected.clinical_notes);
    expect(checkRequirements).toHaveBeenCalledWith("MRI-LUMBAR");
    expect(submitPriorAuthorization).toHaveBeenCalledWith(selected, { confirmed: true });
  });

  it("stops the requirements action when the page confirmation is declined or unavailable", async () => {
    connectPage(false);
    const action = registeredActions().find(({ name }) => name === "check_requirements");
    await expect(action!.execute()).resolves.toMatchObject({ ok: false, cancelled: true });
    await expect(action!.execute()).resolves.toMatchObject({ ok: false, cancelled: true });
    expect(checkRequirements).not.toHaveBeenCalled();

    vi.unstubAllGlobals();
    await expect(action!.execute()).resolves.toMatchObject({ ok: false, cancelled: true });
    expect(checkRequirements).not.toHaveBeenCalled();
  });
});