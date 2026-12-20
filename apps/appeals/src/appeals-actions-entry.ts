import { registerAppealsActions } from "./site-actions.js";

export const registerActions = registerAppealsActions;
export {
  APPEALS_PAYER_ORIGIN,
  createDemoEvidencePack,
  recordAppealDecision,
  verifyEvidencePack,
} from "./appeals-service.js";
export type { SignedEvidencePack } from "./appeals-service.js";