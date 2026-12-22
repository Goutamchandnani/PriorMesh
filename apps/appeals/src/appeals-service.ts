import {
  canonicalJson,
  InMemoryNonceStore,
  inspectPeerText,
  verifyCanonicalPayload,
  verifyReceipt,
  type NonceStore,
  type SignedReceipt,
} from "@priormesh/consent-receipt";

export const APPEAL_SHARED_FIELDS = [
  "request_id",
  "procedure_code",
  "diagnosis_code",
  "plan_tier",
  "clinical_justification_code",
] as const;

const requiredSharedFields = ["request_id", "procedure_code", "diagnosis_code", "plan_tier"] as const;
const keyDocumentFields = new Set(["kid", "issuer", "kty", "crv", "x", "note"]);
const defaultNonceStore = new InMemoryNonceStore();
const verifiedPacks = new WeakMap<object, string>();
const decidedPacks = new WeakSet<object>();

export const APPEALS_PAYER_ORIGIN = import.meta.env.VITE_PAYER_ORIGIN?.trim() || "http://[::1]:5174";
export const ACTIVE_EVIDENCE_PACK_SESSION_KEY = "priormesh-appeals-active-pack-v1";
const receiptClockSkewMs = 2_000;

export interface SignedEvidencePack {
  request_id: string;
  shared_fields: Record<string, string>;
  receipt: SignedReceipt;
}

export interface PayerPublicKeyDocument {
  kid: string;
  issuer: string;
  kty: "OKP";
  crv: "Ed25519";
  x: string;
  note?: string;
}

export interface VerificationCheck {
  valid: boolean | null;
  detail: string;
}

export interface EvidenceVerification {
  valid: boolean;
  reason?: string;
  checks: {
    signature: VerificationCheck;
    issuerAndKid: VerificationCheck;
    expiry: VerificationCheck;
    replay: VerificationCheck;
    sharedFields: VerificationCheck;
    decision: VerificationCheck;
    untrustedText: VerificationCheck;
  };
  pack?: SignedEvidencePack;
}

export interface EvidenceVerificationOptions {
  fetcher?: typeof fetch;
  payerOrigin?: string;
  nonceStore?: NonceStore;
  now?: Date | number;
}

export type ReviewerAction = "approve_override" | "uphold_denial";
export type AppealOutcome = "overturned_approved" | "denial_upheld";

export interface AppealDecision {
  outcome: AppealOutcome;
  request_id: string;
  rule_id: string;
  recorded_at: string;
  reason_code?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function exactKeys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  return Object.keys(value).length === expected.length && expected.every((key) => Object.hasOwn(value, key));
}

function validOrigin(value: unknown): value is string {
  if (typeof value !== "string") {
    return false;
  }
  try {
    const url = new URL(value);
    return url.origin === value && (url.protocol === "http:" || url.protocol === "https:") && !url.username && !url.password;
  } catch {
    return false;
  }
}

function validKeyDocument(value: unknown): value is PayerPublicKeyDocument {
  if (!isRecord(value) || Object.keys(value).some((key) => !keyDocumentFields.has(key))) {
    return false;
  }
  return typeof value.kid === "string" && value.kid.trim().length > 0 && validOrigin(value.issuer) &&
    value.kty === "OKP" && value.crv === "Ed25519" &&
    typeof value.x === "string" && /^[A-Za-z0-9_-]{43}$/.test(value.x) &&
    (value.note === undefined || typeof value.note === "string");
}

function publicJwk(document: PayerPublicKeyDocument): JsonWebKey {
  return {
    kty: document.kty,
    crv: document.crv,
    x: document.x,
    alg: "EdDSA",
    ext: true,
    key_ops: ["verify"],
  };
}

function collectText(value: unknown, output: string[], ancestors = new Set<object>()): boolean {
  if (typeof value === "string") {
    output.push(value);
    return true;
  }
  if (value === null || typeof value === "number" || typeof value === "boolean") {
    return true;
  }
  if (typeof value !== "object" || ancestors.has(value)) {
    return false;
  }
  if (!Array.isArray(value) && !isRecord(value)) {
    return false;
  }
  if (Object.getOwnPropertySymbols(value).length > 0) {
    return false;
  }
  ancestors.add(value);
  for (const key of Object.keys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !("value" in descriptor)) {
      ancestors.delete(value);
      return false;
    }
    if (!collectText(descriptor.value, output, ancestors)) {
      ancestors.delete(value);
      return false;
    }
  }
  ancestors.delete(value);
  return true;
}

function containsOnlySafeCodedFields(value: unknown): value is Record<string, string> {
  if (!isRecord(value) || Object.getOwnPropertySymbols(value).length > 0) {
    return false;
  }
  const names = Object.keys(value);
  if (names.some((field) => !APPEAL_SHARED_FIELDS.includes(field as typeof APPEAL_SHARED_FIELDS[number])) ||
      !requiredSharedFields.every((field) => Object.hasOwn(value, field))) {
    return false;
  }
  return names.every((field) => {
    const descriptor = Object.getOwnPropertyDescriptor(value, field);
    if (!descriptor || !("value" in descriptor) || typeof descriptor.value !== "string") {
      return false;
    }
    if (field === "request_id") {
      return /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(descriptor.value);
    }
    if (field === "procedure_code" || field === "clinical_justification_code") {
      return /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/.test(descriptor.value);
    }
    if (field === "diagnosis_code") {
      return /^[A-Z][0-9]{2}(?:\.[A-Z0-9]{1,2})?$/.test(descriptor.value);
    }
    return ["GOLD", "SILVER", "BRONZE"].includes(descriptor.value);
  });
}

function notChecked(detail: string): VerificationCheck {
  return { valid: null, detail };
}

function failedChecks(detail: string, textSafe: boolean | null = null): EvidenceVerification["checks"] {
  return {
    signature: notChecked(detail),
    issuerAndKid: notChecked(detail),
    expiry: notChecked(detail),
    replay: notChecked(detail),
    sharedFields: notChecked(detail),
    decision: notChecked(detail),
    untrustedText: { valid: textSafe, detail },
  };
}

function failure(reason: string, checks: EvidenceVerification["checks"], pack?: SignedEvidencePack): EvidenceVerification {
  return { valid: false, reason, checks, ...(pack ? { pack } : {}) };
}

function timestampCheck(receipt: Record<string, unknown>, now: number, clockSkewMs: number): VerificationCheck {
  if (typeof receipt.issued_at !== "string" || typeof receipt.expires_at !== "string" ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(receipt.issued_at) ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(receipt.expires_at)) {
    return { valid: false, detail: "Receipt timestamps are malformed." };
  }
  const issued = Date.parse(receipt.issued_at);
  const expires = Date.parse(receipt.expires_at);
  if (!Number.isFinite(issued) || !Number.isFinite(expires) || expires <= issued) {
    return { valid: false, detail: "Receipt timestamps are invalid." };
  }
  if (issued > now + clockSkewMs) {
    return { valid: false, detail: "Receipt was issued in the future." };
  }
  if (now >= expires) {
    return { valid: false, detail: "Receipt has expired." };
  }
  return { valid: true, detail: "Receipt is currently within its signed validity window." };
}

async function loadPayerKey(fetcher: typeof fetch, payerOrigin: string): Promise<PayerPublicKeyDocument> {
  if (!validOrigin(payerOrigin)) {
    throw new TypeError("Payer origin must be an exact HTTP(S) origin.");
  }
  const response = await fetcher(new URL("/payer-public-key.json", payerOrigin), {
    credentials: "omit",
    cache: "no-store",
    mode: "cors",
  });
  if (!response.ok) {
    throw new Error("Payer public verification key could not be fetched.");
  }
  const text = await response.text();
  if (text.length > 16_384) {
    throw new Error("Payer public verification key is too large.");
  }
  let document: unknown;
  try {
    document = JSON.parse(text) as unknown;
  } catch {
    throw new Error("Payer public verification key is not valid JSON.");
  }
  if (!validKeyDocument(document)) {
    throw new Error("Payer public verification key has an invalid public-key schema.");
  }
  return document;
}

export async function verifyEvidencePack(
  input: unknown,
  options: EvidenceVerificationOptions = {},
): Promise<EvidenceVerification> {
  const textValues: string[] = [];
  if (!collectText(input, textValues)) {
    const checks = failedChecks("Evidence pack contains unsupported object data.", false);
    return failure("Evidence pack must contain plain JSON data only.", checks);
  }
  try {
    canonicalJson(input);
  } catch {
    const checks = failedChecks("Evidence pack is not canonicalizable JSON data.", false);
    return failure("Evidence pack must contain finite, defined JSON values only.", checks);
  }
  const textInspection = inspectPeerText(textValues.join(" "));
  const checks = failedChecks("Verification was not completed.", textInspection.safe);
  if (!textInspection.safe) {
    checks.untrustedText = { valid: false, detail: `Blocked instruction-like content: ${textInspection.flags.join(", ")}.` };
    return failure("Evidence pack contains untrusted instruction-like text.", checks);
  }
  if (!isRecord(input) || !exactKeys(input, ["request_id", "shared_fields", "receipt"]) ||
      typeof input.request_id !== "string" || !isRecord(input.receipt)) {
    return failure("Evidence pack does not match the minimal signed-pack schema.", checks);
  }
  const pack = input as unknown as SignedEvidencePack;
  const sharedFieldsValid = containsOnlySafeCodedFields(input.shared_fields);
  if (!sharedFieldsValid) {
    checks.sharedFields = { valid: false, detail: "Shared fields include missing, malformed, or non-allowlisted data." };
    return failure("Evidence pack contains fields outside the named coded-field allowlist.", checks, pack);
  }
  const receipt = input.receipt as unknown as Record<string, unknown>;
  const names = Object.keys(input.shared_fields as Record<string, string>);
  const receiptNames = receipt.shared_fields;
  const fieldsMatch = input.request_id === (input.shared_fields as Record<string, string>).request_id &&
    input.request_id === receipt.request_id && Array.isArray(receiptNames) &&
    receiptNames.length === names.length && names.every((field) => receiptNames.includes(field));
  checks.sharedFields = fieldsMatch
    ? { valid: true, detail: "Pack request ID and exact disclosed field names match the signed receipt." }
    : { valid: false, detail: "Pack request ID or shared-field names do not match the signed receipt." };
  checks.decision = receipt.decision === "denied"
    ? { valid: true, detail: "The signed decision is denied and is eligible for appeal intake." }
    : { valid: false, detail: "Only signed denial receipts can enter Appeals." };
  if (!fieldsMatch || !checks.decision.valid) {
    return failure(!fieldsMatch ? checks.sharedFields.detail : checks.decision.detail, checks, pack);
  }

  let keyDocument: PayerPublicKeyDocument;
  try {
    keyDocument = await loadPayerKey(
      options.fetcher ?? globalThis.fetch.bind(globalThis),
      options.payerOrigin ?? APPEALS_PAYER_ORIGIN,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Payer key could not be loaded.";
    return failure(message, checks, pack);
  }

  checks.issuerAndKid = receipt.issuer === keyDocument.issuer && receipt.kid === keyDocument.kid
    ? { valid: true, detail: `Receipt issuer and key ID match ${keyDocument.kid}.` }
    : { valid: false, detail: "Receipt issuer or key ID does not match the published payer key." };
  const nowValue = options.now instanceof Date ? options.now.getTime() : options.now ?? Date.now();
  checks.expiry = Number.isFinite(nowValue)
    ? timestampCheck(receipt, nowValue, receiptClockSkewMs)
    : { valid: false, detail: "Verification clock is invalid." };
  if (!checks.issuerAndKid.valid || !checks.expiry.valid) {
    return failure(!checks.issuerAndKid.valid ? checks.issuerAndKid.detail : checks.expiry.detail, checks, pack);
  }

  const { signature, ...unsignedReceipt } = receipt;
  let signatureValid: boolean;
  try {
    signatureValid = typeof signature === "string" && await verifyCanonicalPayload(
      unsignedReceipt,
      signature,
      publicJwk(keyDocument),
    );
  } catch {
    signatureValid = false;
  }
  checks.signature = signatureValid
    ? { valid: true, detail: "Ed25519 signature matches the canonical receipt body." }
    : { valid: false, detail: "Ed25519 signature is invalid or could not be verified." };
  if (!signatureValid) {
    return failure(checks.signature.detail, checks, pack);
  }

  const verification = await verifyReceipt(input.receipt, publicJwk(keyDocument), {
    expectedIssuer: keyDocument.issuer,
    nonceStore: options.nonceStore ?? defaultNonceStore,
    clockSkewMs: receiptClockSkewMs,
    now: options.now,
  });
  checks.replay = verification.valid
    ? { valid: true, detail: "Receipt nonce has not been used in this Appeals session." }
    : { valid: false, detail: verification.reason?.toLowerCase().includes("nonce")
      ? "Receipt nonce has already been consumed or the nonce store failed."
      : `Receipt verification failed closed: ${verification.reason ?? "invalid receipt"}` };
  checks.untrustedText = { valid: true, detail: "No instruction-like text was found in the pack." };
  if (!verification.valid) {
    return failure(verification.reason ?? "Receipt verification failed.", checks, pack);
  }

  verifiedPacks.set(pack, canonicalJson(pack));
  return { valid: true, checks, pack };
}

export function isAlreadyVerifiedActivePack(
  candidate: SignedEvidencePack,
  activePack: SignedEvidencePack | null,
  verification: EvidenceVerification | null,
  decisionRecorded: boolean,
  now: Date | number = Date.now(),
): boolean {
  if (decisionRecorded || !activePack || !verification?.valid || !verification.pack) {
    return false;
  }
  try {
    const timestamp = now instanceof Date ? now.getTime() : now;
    const issuedAt = Date.parse(candidate.receipt.issued_at);
    const expiresAt = Date.parse(candidate.receipt.expires_at);
    if (!Number.isFinite(timestamp) || !Number.isFinite(issuedAt) || !Number.isFinite(expiresAt) ||
        timestamp < issuedAt - receiptClockSkewMs || timestamp >= expiresAt) {
      return false;
    }
    const snapshot = canonicalJson(candidate);
    return snapshot === canonicalJson(activePack) && snapshot === canonicalJson(verification.pack);
  } catch {
    return false;
  }
}

export function recordAppealDecision(
  pack: SignedEvidencePack,
  action: ReviewerAction,
  options: { confirmed?: boolean; reasonCode?: string; now?: Date | number } = {},
): AppealDecision {
  if (options.confirmed !== true) {
    throw new Error("Explicit page confirmation is required to record an appeal decision.");
  }
  const verifiedSnapshot = pack && typeof pack === "object" ? verifiedPacks.get(pack) : undefined;
  if (!verifiedSnapshot || canonicalJson(pack) !== verifiedSnapshot || pack.receipt.decision !== "denied") {
    throw new Error("A currently verified, unchanged denial evidence pack is required.");
  }
  if (decidedPacks.has(pack)) {
    throw new Error("A reviewer decision has already been recorded for this evidence pack.");
  }
  if (action !== "approve_override" && action !== "uphold_denial") {
    throw new TypeError("Reviewer action must be approve_override or uphold_denial.");
  }
  if (options.reasonCode !== undefined && !/^[A-Z0-9]+(?:-[A-Z0-9]+)*$/.test(options.reasonCode)) {
    throw new TypeError("Reviewer reason must be an optional coded value.");
  }
  const timestamp = options.now instanceof Date ? options.now.getTime() : options.now ?? Date.now();
  if (!Number.isFinite(timestamp)) {
    throw new TypeError("Reviewer decision timestamp is invalid.");
  }
  if (timestamp < Date.parse(pack.receipt.issued_at) || timestamp >= Date.parse(pack.receipt.expires_at)) {
    throw new Error("The verified denial receipt is no longer within its validity window.");
  }
  decidedPacks.add(pack);
  return {
    outcome: action === "approve_override" ? "overturned_approved" : "denial_upheld",
    request_id: pack.request_id,
    rule_id: pack.receipt.rule_id,
    recorded_at: new Date(timestamp).toISOString(),
    ...(options.reasonCode ? { reason_code: options.reasonCode } : {}),
  };
}

export function parseEvidencePackJson(text: string): SignedEvidencePack {
  if (text.length > 32_768) {
    throw new Error("Evidence pack is too large to load.");
  }
  let value: unknown;
  try {
    value = JSON.parse(text) as unknown;
  } catch {
    throw new Error("Evidence pack must be valid JSON.");
  }
  if (!isRecord(value) || !exactKeys(value, ["request_id", "shared_fields", "receipt"])) {
    throw new Error("Evidence pack must contain only request_id, shared_fields and receipt.");
  }
  return value as unknown as SignedEvidencePack;
}

function safeSessionEvidencePack(value: unknown): value is SignedEvidencePack {
  const sharedFields = isRecord(value) ? value.shared_fields : undefined;
  if (!isRecord(value) || !exactKeys(value, ["request_id", "shared_fields", "receipt"]) ||
      !isRecord(sharedFields) || !containsOnlySafeCodedFields(sharedFields) || value.request_id !== sharedFields.request_id ||
      !isRecord(value.receipt)) {
    return false;
  }
  const receipt = value.receipt;
  const receiptFields = new Set([
    "version", "issuer", "kid", "request_id", "decision", "rule_id", "coverage_cap",
    "shared_fields", "issued_at", "expires_at", "nonce", "signature",
  ]);
  const requiredReceiptFields = [
    "version", "issuer", "kid", "request_id", "decision", "rule_id", "shared_fields",
    "issued_at", "expires_at", "nonce", "signature",
  ];
  const receiptStringFields = requiredReceiptFields.filter((field) => field !== "shared_fields");
  const receiptSharedFields = receipt.shared_fields;
  if (Object.keys(receipt).some((field) => !receiptFields.has(field)) ||
      !receiptStringFields.every((field) => typeof receipt[field] === "string") ||
      !Object.keys(receipt).every((field) => field === "coverage_cap" || requiredReceiptFields.includes(field)) ||
      receipt.request_id !== value.request_id || !Array.isArray(receiptSharedFields) ||
      !receiptSharedFields.every((field) => typeof field === "string")) {
    return false;
  }
  if (receipt.coverage_cap !== undefined) {
    const cap = receipt.coverage_cap;
    if (typeof cap !== "number" && (!isRecord(cap) || !exactKeys(cap, ["amount", "currency"]) ||
        typeof cap.amount !== "number" || typeof cap.currency !== "string")) {
      return false;
    }
  }
  const fieldNames = Object.keys(sharedFields);
  if (receiptSharedFields.length !== fieldNames.length ||
      fieldNames.some((field) => receiptSharedFields.includes(field) !== true)) {
    return false;
  }
  const textValues: string[] = [];
  return collectText(value, textValues) && inspectPeerText(textValues.join(" ")).safe;
}

export function persistActiveEvidencePack(
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem">,
  pack: SignedEvidencePack | null,
): void {
  if (!pack) {
    storage.removeItem(ACTIVE_EVIDENCE_PACK_SESSION_KEY);
    return;
  }
  if (!safeSessionEvidencePack(pack)) {
    storage.removeItem(ACTIVE_EVIDENCE_PACK_SESSION_KEY);
    return;
  }
  storage.setItem(ACTIVE_EVIDENCE_PACK_SESSION_KEY, canonicalJson(pack));
}

export function restoreActiveEvidencePack(
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem">,
): SignedEvidencePack | null {
  const raw = storage.getItem(ACTIVE_EVIDENCE_PACK_SESSION_KEY);
  if (raw === null) {
    return null;
  }
  try {
    const pack = parseEvidencePackJson(raw);
    if (safeSessionEvidencePack(pack)) {
      return pack;
    }
  } catch {
    // Discard malformed or non-minimised browser session data.
  }
  storage.removeItem(ACTIVE_EVIDENCE_PACK_SESSION_KEY);
  return null;
}

export function decodeEvidencePackFromUrl(url: URL): SignedEvidencePack | undefined {
  const encoded = url.searchParams.get("evidence");
  if (!encoded) {
    return undefined;
  }
  if (encoded.length > 44_000) {
    throw new Error("The Appeals handoff URL contains an oversized evidence pack.");
  }
  try {
    const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    return parseEvidencePackJson(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new Error("The Appeals URL does not contain a valid evidence pack.");
  }
}

export async function createDemoEvidencePack(
  kind: "valid" | "tampered" | "expired",
  options: { fetcher?: typeof fetch; payerOrigin?: string } = {},
): Promise<SignedEvidencePack> {
  const payerOrigin = options.payerOrigin ?? APPEALS_PAYER_ORIGIN;
  const fetcher = options.fetcher ?? globalThis.fetch.bind(globalThis);
  if (!validOrigin(payerOrigin)) {
    throw new TypeError("Payer origin must be an exact HTTP(S) origin.");
  }
  const sharedFields: Record<string, string> = {
    request_id: `appeals-demo-${crypto.randomUUID()}`,
    procedure_code: "MRI-WHOLE-BODY",
    diagnosis_code: "Z00.0",
    plan_tier: "GOLD",
  };
  const response = await fetcher(new URL("/api/decide", payerOrigin), {
    method: "POST",
    credentials: "omit",
    cache: "no-store",
    mode: "cors",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(sharedFields),
  });
  if (!response.ok) {
    throw new Error("Payer did not return a signed denial receipt for the demo pack.");
  }
  const result = await response.json() as { receipt?: SignedReceipt };
  if (!result.receipt || result.receipt.decision !== "denied") {
    throw new Error("Payer demo response was not a signed denial receipt.");
  }
  const receipt = { ...result.receipt };
  if (kind === "tampered") {
    const first = receipt.signature[0] === "A" ? "B" : "A";
    receipt.signature = `${first}${receipt.signature.slice(1)}`;
  } else if (kind === "expired") {
    const now = Date.now();
    receipt.issued_at = new Date(now - 60_000).toISOString();
    receipt.expires_at = new Date(now - 30_000).toISOString();
  }
  return {
    request_id: sharedFields.request_id,
    shared_fields: sharedFields,
    receipt,
  };
}