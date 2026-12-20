import { afterEach, describe, expect, it, vi } from "vitest";
import { checkRequirements, prepareSyntheticCase, submitPriorAuthorization } from "./clinic-service.js";
import { registerClinicActions } from "./site-actions.js";

vi.mock("./clinic-service.js", () => ({
  checkRequirements: vi.fn(async (procedureCode: string) => ({
    procedure_code: procedureCode,
    requires_prior_authorisation: true,
    required_fields: ["request_id", "procedure_code", "diagnosis_code", "plan_tier"],
    optional_fields: [],
  })),
  getSyntheticCase: vi.fn(() => ({ procedure_code: "MRI-LUMBAR" })),
  prepareSyntheticCase: vi.fn(),
  submitPriorAuthorization: vi.fn(),
}));

interface ClinicAction {
  name: string;
  execute: () => Promise<unknown>;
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

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("Clinic requirements consent", () => {
  it("asks before contacting the payer and sends no request when declined", async () => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal("confirm", confirm);
    const fetch = vi.spyOn(globalThis, "fetch");
    const actions = registeredActions();
    const action = actions.find(({ name }) => name === "check_requirements");
    const prepare = actions.find(({ name }) => name === "prepare_prior_auth");
    const submit = actions.find(({ name }) => name === "submit_prior_auth");

    expect(action && prepare && submit).toBeDefined();
    const result = await action!.execute();
    const retry = await action!.execute();
    const prepared = await prepare!.execute();
    const submitted = await submit!.execute();

    expect(confirm).toHaveBeenCalledOnce();
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Only the coded procedure_code will be sent"));
    expect(fetch).not.toHaveBeenCalled();
    expect(checkRequirements).not.toHaveBeenCalled();
    expect(result).toMatchObject({ ok: false, cancelled: true });
    expect(retry).toMatchObject({ ok: false, cancelled: true });
    expect(prepared).toMatchObject({ ok: false, cancelled: true });
    expect(submitted).toMatchObject({ ok: false, cancelled: true });
    expect(prepareSyntheticCase).not.toHaveBeenCalled();
    expect(submitPriorAuthorization).not.toHaveBeenCalled();
  });

  it("performs the coded lookup only after the visitor approves", async () => {
    const confirm = vi.fn(() => true);
    vi.stubGlobal("confirm", confirm);
    const action = registeredActions().find(({ name }) => name === "check_requirements");

    expect(action).toBeDefined();
    await expect(action!.execute()).resolves.toMatchObject({ procedure_code: "MRI-LUMBAR" });

    expect(confirm).toHaveBeenCalledOnce();
    expect(checkRequirements).toHaveBeenCalledWith("MRI-LUMBAR");
  });

  it("fails closed when the browser cannot show a consent prompt", async () => {
    vi.stubGlobal("confirm", undefined);
    const fetch = vi.spyOn(globalThis, "fetch");
    const action = registeredActions().find(({ name }) => name === "check_requirements");

    expect(action).toBeDefined();
    await expect(action!.execute()).resolves.toMatchObject({ ok: false, cancelled: true });
    await expect(action!.execute()).resolves.toMatchObject({ ok: false, cancelled: true });
    expect(fetch).not.toHaveBeenCalled();
    expect(checkRequirements).not.toHaveBeenCalled();
  });
});