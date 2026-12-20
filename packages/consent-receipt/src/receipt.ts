import { bytesToBase64Url, signCanonicalPayload, verifyCanonicalPayload } from "./crypto.js";

export type ReceiptDecision = "approved" | "denied" | "more_info_required";

export type ReceiptCoverageCap = number | { amount: number; currency: string };

export interface CreateReceiptInput {
  issuer: string;
  kid: string;
  request_id: string;
  decision: ReceiptDecision;
  rule_id: string;
  shared_fields: readonly string[];
  coverage_cap?: ReceiptCoverageCap;
  version?: string;
}

export interface SignedReceipt {
  version: string;
  issuer: string;
  kid: string;
  request_id: string;
  decision: ReceiptDecision;
  rule_id: string;
  coverage_cap?: ReceiptCoverageCap;
  shared_fields: string[];
  issued_at: string;
  expires_at: string;
  nonce: string;
  signature: string;
}

export interface NonceStore {
  /** Atomically records a nonce, returning false if it has already been consumed. */
  consume(nonce: string): Promise<boolean> | boolean;
}

export class InMemoryNonceStore implements NonceStore {
  private readonly consumed = new Set<string>();

  consume(nonce: string): boolean {
    if (this.consumed.has(nonce)) {
      return false;
    }
    this.consumed.add(nonce);
    return true;
  }
}

export interface ReceiptVerificationOptions {
  now?: Date | number;
  /** Allows bounded issuer clock lead; receipt expiry is always enforced strictly. */
  clockSkewMs?: number;
  expectedIssuer?: string;
  nonceStore?: NonceStore;
}

export interface ReceiptVerificationResult {
  valid: boolean;
  reason?: string;
}

const DEFAULT_VALIDITY_MS = 5 * 60 * 1000;
const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;
const defaultNonceStore = new InMemoryNonceStore();
const requiredKeys = [
  "version",
  "issuer",
  "kid",
  "request_id",
  "decision",
  "rule_id",
  "shared_fields",
  "issued_at",
  "expires_at",
  "nonce",
  "signature",
];
const allowedKeys = new Set([...requiredKeys, "coverage_cap"]);

function validText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function validOrigin(value: unknown): value is string {
  if (typeof value !== "string") {
    return false;
  }
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") &&
      url.origin === value && !url.username && !url.password;
  } catch {
    return false;
  }
}

function validFieldNames(value: unknown): value is string[] {
  if (!Array.isArray(value)) {
    return false;
  }
  const seen = new Set<string>();
  return value.every((field) => {
    if (!validText(field) || field.trim() !== field || field.includes("*") || seen.has(field)) {
      return false;
    }
    seen.add(field);
    return true;
  });
}

function validNonce(value: unknown): value is string {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{22}$/.test(value)) {
    return false;
  }
  try {
    const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(base64.padEnd(24, "="));
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    return bytes.length === 16 && bytesToBase64Url(bytes) === value;
  } catch {
    return false;
  }
}

function validCoverageCap(value: unknown): value is ReceiptCoverageCap {
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0;
  }
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const cap = value as Record<string, unknown>;
  return Object.keys(cap).length === 2 &&
    Number.isFinite(cap.amount) && typeof cap.amount === "number" && cap.amount >= 0 &&
    typeof cap.currency === "string" && /^[A-Z]{3}$/.test(cap.currency);
}

function isIsoUtc(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value)) {
    return false;
  }
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) {
    return false;
  }
  const canonical = new Date(timestamp).toISOString();
  const normalized = value.replace(/\.(\d{1,2})Z$/, (_match, fraction: string) => `.${fraction.padEnd(3, "0")}Z`);
  return normalized === canonical || normalized === canonical.replace(/\.000Z$/, "Z");
}

function validationError(receipt: unknown): string | undefined {
  if (receipt === null || typeof receipt !== "object" || Array.isArray(receipt)) {
    return "Receipt must be an object.";
  }
  const record = receipt as Record<string, unknown>;
  if (Object.keys(record).some((key) => !allowedKeys.has(key)) ||
      requiredKeys.some((key) => !Object.hasOwn(record, key))) {
    return "Receipt fields do not match the required schema.";
  }
  if (!validText(record.version) || !validOrigin(record.issuer) || !validText(record.kid) ||
      !validText(record.request_id) || !["approved", "denied", "more_info_required"].includes(String(record.decision)) ||
      !validText(record.rule_id) || !validFieldNames(record.shared_fields) ||
      !isIsoUtc(record.issued_at) || !isIsoUtc(record.expires_at) || !validNonce(record.nonce) ||
      !validText(record.signature)) {
    return "Receipt contains an invalid field value.";
  }
  if (Object.hasOwn(record, "coverage_cap") && !validCoverageCap(record.coverage_cap)) {
    return "Receipt coverage cap is invalid.";
  }
  if (Date.parse(record.expires_at) <= Date.parse(record.issued_at)) {
    return "Receipt expiry must follow its issue time.";
  }
  return undefined;
}

function receiptBody(receipt: SignedReceipt): Omit<SignedReceipt, "signature"> {
  const { signature: _signature, ...body } = receipt;
  void _signature;
  return body;
}

function currentTime(value: Date | number | undefined): number | undefined {
  const timestamp = value instanceof Date ? value.getTime() : value ?? Date.now();
  return Number.isFinite(timestamp) ? timestamp : undefined;
}

export async function createSignedReceipt(
  input: CreateReceiptInput,
  privateKeyJwk: JsonWebKey,
  options: { now?: Date | number; expiresInMs?: number } = {},
): Promise<SignedReceipt> {
  const now = currentTime(options.now);
  const expiresInMs = options.expiresInMs ?? DEFAULT_VALIDITY_MS;
  if (now === undefined || !Number.isFinite(expiresInMs) || expiresInMs <= 0) {
    throw new TypeError("Receipt issue time and positive expiry duration are required.");
  }
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.getRandomValues) {
    throw new Error("Web Crypto secure randomness is unavailable; receipt creation failed closed.");
  }
  const body: Omit<SignedReceipt, "signature"> = {
    version: input.version ?? "1.0",
    issuer: input.issuer,
    kid: input.kid,
    request_id: input.request_id,
    decision: input.decision,
    rule_id: input.rule_id,
    shared_fields: [...input.shared_fields],
    issued_at: new Date(now).toISOString(),
    expires_at: new Date(now + expiresInMs).toISOString(),
    nonce: bytesToBase64Url(cryptoApi.getRandomValues(new Uint8Array(16))),
  };
  if (input.coverage_cap !== undefined) {
    body.coverage_cap = input.coverage_cap;
  }
  const error = validationError({ ...body, signature: "pending" });
  if (error) {
    throw new TypeError(error);
  }
  const signature = await signCanonicalPayload(body, privateKeyJwk);
  return { ...body, signature };
}

export async function verifyReceipt(
  receipt: unknown,
  publicKeyJwk: JsonWebKey,
  options: ReceiptVerificationOptions = {},
): Promise<ReceiptVerificationResult> {
  const schemaError = validationError(receipt);
  if (schemaError) {
    return { valid: false, reason: schemaError };
  }

  const signedReceipt = receipt as SignedReceipt;
  if (options.expectedIssuer !== undefined && signedReceipt.issuer !== options.expectedIssuer) {
    return { valid: false, reason: "Receipt issuer does not match the expected issuer." };
  }

  const now = currentTime(options.now);
  const clockSkewMs = options.clockSkewMs ?? 0;
  if (now === undefined || !Number.isFinite(clockSkewMs) || clockSkewMs < 0 || clockSkewMs > MAX_CLOCK_SKEW_MS) {
    return { valid: false, reason: "Receipt verification time or clock-skew allowance is invalid." };
  }
  if (Date.parse(signedReceipt.issued_at) > now + clockSkewMs) {
    return { valid: false, reason: "Receipt was issued in the future." };
  }
  if (now >= Date.parse(signedReceipt.expires_at)) {
    return { valid: false, reason: "Receipt has expired." };
  }

  let signatureValid: boolean;
  try {
    signatureValid = await verifyCanonicalPayload(receiptBody(signedReceipt), signedReceipt.signature, publicKeyJwk);
  } catch {
    return { valid: false, reason: "Ed25519 receipt verification is unavailable or failed." };
  }
  if (!signatureValid) {
    return { valid: false, reason: "Receipt signature is invalid." };
  }

  try {
    const consumed = await (options.nonceStore ?? defaultNonceStore).consume(signedReceipt.nonce);
    return consumed
      ? { valid: true }
      : { valid: false, reason: "Receipt nonce was already consumed or the nonce store is full." };
  } catch {
    return { valid: false, reason: "Receipt nonce store failed; verification failed closed." };
  }
}
