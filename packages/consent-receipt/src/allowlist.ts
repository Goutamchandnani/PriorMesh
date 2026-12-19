import { canonicalJson } from "./canonicalJson.js";

export interface FilteredFields {
  shared: Record<string, unknown>;
  withheld: Record<string, unknown>;
  sharedFieldNames: string[];
  withheldFieldNames: string[];
}

export function validateAllowedFields(allowedFields: unknown): asserts allowedFields is readonly string[] {
  if (!Array.isArray(allowedFields) || allowedFields.length === 0) {
    throw new TypeError("Allowlist must be a non-empty array of explicit field names.");
  }
  const seen = new Set<string>();
  for (const field of allowedFields) {
    if (typeof field !== "string" || field.trim().length === 0 || field.trim() !== field || field.includes("*")) {
      throw new TypeError("Allowlist entries must be non-empty exact field names; wildcards are not allowed.");
    }
    if (seen.has(field)) {
      throw new TypeError("Allowlist field names must be unique.");
    }
    seen.add(field);
  }
}

function cloneJsonValue(value: unknown): unknown {
  return JSON.parse(canonicalJson(value)) as unknown;
}

export function filterAllowedFields(payload: unknown, allowedFields: unknown): FilteredFields {
  validateAllowedFields(allowedFields);
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new TypeError("Payload must be a plain object of named fields.");
  }

  const prototype = Object.getPrototypeOf(payload);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new TypeError("Payload must be a plain object of named fields.");
  }
  if (Object.getOwnPropertySymbols(payload).length > 0) {
    throw new TypeError("Payload must not contain symbol-keyed fields.");
  }

  const allowed = new Set(allowedFields);
  const shared: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  const withheld: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  for (const field of Object.keys(payload)) {
    const descriptor = Object.getOwnPropertyDescriptor(payload, field);
    if (!descriptor || !("value" in descriptor)) {
      throw new TypeError("Payload must not contain accessor fields.");
    }
    const destination = allowed.has(field) ? shared : withheld;
    destination[field] = cloneJsonValue(descriptor.value);
  }

  return {
    shared,
    withheld,
    sharedFieldNames: Object.keys(shared),
    withheldFieldNames: Object.keys(withheld),
  };
}

function collectStringValues(value: unknown, output: Set<string>, ancestors: Set<object>): void {
  if (typeof value === "string") {
    const normalized = value.normalize("NFKC").trim().toLowerCase();
    if (normalized.length > 0) {
      output.add(normalized);
    }
    return;
  }
  if (value === null || typeof value !== "object" || ancestors.has(value)) {
    return;
  }
  ancestors.add(value);
  if (Array.isArray(value)) {
    value.forEach((entry) => collectStringValues(entry, output, ancestors));
  } else {
    for (const entry of Object.values(value)) {
      collectStringValues(entry, output, ancestors);
    }
  }
  ancestors.delete(value);
}

/** Throw without echoing any private value when an outgoing prompt contains withheld data. */
export function assertNoWithheldValuesInText(text: string, withheldRecord: unknown): void {
  if (typeof text !== "string") {
    throw new TypeError("Outgoing peer request text must be a string.");
  }
  if (withheldRecord === null || typeof withheldRecord !== "object") {
    throw new TypeError("Withheld values must be supplied as an object.");
  }

  const values = new Set<string>();
  collectStringValues(withheldRecord, values, new Set());
  const outgoing = text.normalize("NFKC").toLowerCase();
  if ([...values].some((value) => outgoing.includes(value))) {
    throw new Error("Outgoing peer request text contains a withheld value.");
  }
}