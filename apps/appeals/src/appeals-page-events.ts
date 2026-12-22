import type { EvidenceVerification, SignedEvidencePack } from "./appeals-service.js";

export const APPEALS_ACTIVE_STATE_REQUEST_EVENT = "priormesh:appeals-active-state-request";
export const APPEALS_VERIFICATION_UPDATE_EVENT = "priormesh:appeals-verification-update";

export interface AppealsPageState {
  pack: SignedEvidencePack | null;
  verification: EvidenceVerification | null;
  decisionRecorded: boolean;
}

export interface AppealsVerificationUpdate {
  pack: SignedEvidencePack;
  verification: EvidenceVerification;
  alreadyVerified?: boolean;
}

interface AppealsActiveStateRequestDetail {
  respond: (state: AppealsPageState) => void;
}

export function requestActiveAppealsPageState(): Promise<AppealsPageState | null> {
  if (typeof window === "undefined") {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (state: AppealsPageState | null) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timeout);
      resolve(state);
    };
    const timeout = setTimeout(() => finish(null), 2_000);
    const event = new CustomEvent<AppealsActiveStateRequestDetail>(APPEALS_ACTIVE_STATE_REQUEST_EVENT, {
      cancelable: true,
      detail: { respond: finish },
    });
    if (window.dispatchEvent(event)) {
      finish(null);
    }
  });
}

export function publishAppealsVerificationUpdate(update: AppealsVerificationUpdate): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(APPEALS_VERIFICATION_UPDATE_EVENT, { detail: update }));
  }
}