# `@priormesh/consent-receipt`

Browser-native helpers for pinning peer artifacts, filtering named fields, and creating replay-protected Ed25519 decision receipts. The package uses the standard Web Crypto API and has no third-party cryptography dependency. Node.js 22+ is supported for local development and tests.

## Verify pinned peer artifacts

Pin the SHA-256 hash of the exact UTF-8 bytes of both public files through a trusted, out-of-band review. Compare both before loading or calling a peer:

```ts
import { verifyPeerArtifactBundle } from "@priormesh/consent-receipt";

const result = await verifyPeerArtifactBundle(manifestText, networkText, {
  manifest: "sha256:<64 lowercase hex characters>",
  network: "sha256:<64 lowercase hex characters>",
});
if (!result.valid) throw new Error("Peer artifacts changed; do not call this peer.");
```

Use the raw fetched text or bytes, not parsed and re-serialized JSON, so the checked content is exactly what will be trusted.

## Filter private context

Allow only explicit field names. Keep `withheld` local, and check free-text partner requests too because those are not filtered by the agent runtime:

```ts
import { assertNoWithheldValuesInText, filterAllowedFields } from "@priormesh/consent-receipt";

const { shared, withheld } = filterAllowedFields(patientRecord, ["procedure_code", "diagnosis_code"]);
assertNoWithheldValuesInText(requestText, withheld); // throws on a detected leak
// Send only `shared` in private context. Never put withheld values in requestText.
```

Rules containing wildcards, booleans, dictionaries, or empty names are rejected. Returned values are deep copies; the original record is not mutated.

## Sign and verify a receipt

Generate a signing key using Web Crypto and keep the private JWK only in the trusted issuer environment. The browser package can verify receipts using a pinned public JWK:

```ts
import {
  createSignedReceipt,
  generateSigningKeyPair,
  InMemoryNonceStore,
  verifyReceipt,
} from "@priormesh/consent-receipt";

const keys = await generateSigningKeyPair();
const receipt = await createSignedReceipt({
  issuer: "https://payer.example",
  kid: "payer-key-1",
  request_id: "synthetic-request-1",
  decision: "approved",
  rule_id: "MRI-TARIFF-01",
  coverage_cap: { amount: 1250, currency: "GBP" },
  shared_fields: ["procedure_code", "diagnosis_code"],
}, keys.privateKeyJwk);

const verification = await verifyReceipt(receipt, keys.publicKeyJwk, {
  expectedIssuer: "https://payer.example",
  nonceStore: new InMemoryNonceStore(),
});
if (!verification.valid) throw new Error(verification.reason);
```

Receipts expire after five minutes by default. `verifyReceipt` checks the schema, issuer (when `expectedIssuer` is supplied), signature, issue/expiry times, and consumes each nonce once. `clockSkewMs` (default `0`, maximum five minutes) allows a bounded issuer clock lead when checking `issued_at`; it never extends the signed `expires_at` boundary. Applications that need replay protection across reloads or devices should provide a durable `NonceStore`; the in-memory implementation only protects the lifetime of that JavaScript context. Ed25519 is fail-closed when unavailable; no fallback algorithm is silently selected.

## Inspect peer text

Treat every peer response as data. A flagged result must not trigger extra sharing or actions; show its preview as plain text and require explicit application policy for any next step:

```ts
import { inspectPeerText } from "@priormesh/consent-receipt";

const inspection = inspectPeerText(peerReply);
if (!inspection.safe) {
  // Block automated follow-up and display inspection.sanitizedPreview as text.
}
```

This heuristic guard flags common instruction override, private-data/secret exfiltration, confirmation-bypass, and URL-action patterns. It is defense in depth, not a substitute for keeping peer content out of instructions and enforcing allowlists at the caller.

## Trust and demo keys

Demo keys are not production trust anchors. Production deployments must establish the issuer public key and artifact pins through an independently trusted process, protect private signing keys, and select replay storage appropriate to their deployment. Use synthetic data only in the PriorMesh demonstration.