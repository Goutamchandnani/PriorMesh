export const PRIORMESH_CONSENT_RECEIPT_VERSION = "0.0.0";

export { canonicalJson } from "./canonicalJson.js";
export {
  hashArtifact,
  verifyArtifactPin,
  verifyPeerArtifactBundle,
} from "./artifactPin.js";
export type {
  ArtifactPinResult,
  PeerArtifactPins,
  PeerArtifactVerification,
} from "./artifactPin.js";
export {
  generateSigningKeyPair,
  signCanonicalPayload,
  verifyCanonicalPayload,
} from "./crypto.js";
export type { SigningKeyPair } from "./crypto.js";
export {
  createSignedReceipt,
  InMemoryNonceStore,
  verifyReceipt,
} from "./receipt.js";
export type {
  CreateReceiptInput,
  NonceStore,
  ReceiptCoverageCap,
  ReceiptDecision,
  ReceiptVerificationOptions,
  ReceiptVerificationResult,
  SignedReceipt,
} from "./receipt.js";
export {
  assertNoWithheldValuesInText,
  filterAllowedFields,
  validateAllowedFields,
} from "./allowlist.js";
export type { FilteredFields } from "./allowlist.js";
export { inspectPeerText } from "./peerGuard.js";
export type { PeerTextInspection } from "./peerGuard.js";