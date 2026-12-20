import { registerClinicActions } from "./site-actions.js";

export const registerActions = registerClinicActions;
export {
  checkRequirements,
  createDenialEvidencePack,
  getSyntheticCase,
  prepareSyntheticCase,
  selectSyntheticCase,
  submitPriorAuthorization,
} from "./clinic-service.js";