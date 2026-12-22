import type { ClinicWorkspaceUpdate } from "./clinic-workspace.js";

export const CLINIC_WORKSPACE_UPDATE_EVENT = "priormesh:clinic-workspace-update";
export const CLINIC_CONFIRMATION_REQUEST_EVENT = "priormesh:clinic-confirmation-request";

export type ClinicPageConfirmationRequest =
  | { kind: "requirements"; procedure_code: string }
  | { kind: "submit"; shared_fields: Record<string, string> };

export interface ClinicPageConfirmationDetail {
  request: ClinicPageConfirmationRequest;
  resolve: (confirmed: boolean) => void;
}

export function publishClinicWorkspaceUpdate(update: ClinicWorkspaceUpdate): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(CLINIC_WORKSPACE_UPDATE_EVENT, { detail: update }));
  }
}

export function requestClinicPageConfirmation(request: ClinicPageConfirmationRequest): Promise<boolean> {
  if (typeof window === "undefined") {
    return Promise.resolve(false);
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (confirmed: boolean) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timeout);
      resolve(confirmed);
    };
    const timeout = setTimeout(() => finish(false), 120_000);
    const event = new CustomEvent<ClinicPageConfirmationDetail>(CLINIC_CONFIRMATION_REQUEST_EVENT, {
      cancelable: true,
      detail: { request, resolve: finish },
    });
    if (window.dispatchEvent(event)) {
      finish(false);
    }
  });
}