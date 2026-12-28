# PriorMesh

**Live sites:** [Clinic](https://priormesh-clinic.vercel.app) · [Payer](https://priormesh-payer.vercel.app) · [Appeals](https://priormesh-appeals.vercel.app)

Prior authorisation can delay scans and treatment, while moving complete patient records between organisations creates avoidable data-exposure risk. **PriorMesh** demonstrates a smaller exchange: three independent Open Agentic Web sites use named, coded fields to complete a synthetic prior-authorisation workflow, and the payer returns a signed, expiring decision receipt.

PriorMesh conforms to `cognizant-ai-labs/agentic-web` Worldwide Agentic Web MVP Profile 0.3. It uses synthetic demo data and **FHIR-aligned coded fields**; it is licensed under **Apache 2.0**. This is a demonstration, not a real coverage determination or a production trust service.

## Try the live sites

- [Clinic Referral Portal](https://priormesh-clinic.vercel.app) — start a request, inspect the shared/private boundary, and open a verified denial in Appeals.
- [Payer / Healthcare Trust Portal](https://priormesh-payer.vercel.app) — check coded requirements and inspect a signed decision.
- [Appeals / Utilisation Review Portal](https://priormesh-appeals.vercel.app) — independently verify a denial pack and record a human-confirmed demo outcome.

### A 60-second judge walkthrough

1. Open the Clinic and choose **Approved MRI**. The card loads a fictional case; it does not submit anything by itself.
2. Select **Check requirements**, **Prepare coded fields**, then **Review & submit**. Review the allowlisted fields and confirm the request in the page to receive and verify the payer's signed receipt.
3. Choose **Denied screening** and repeat the steps. Once the denial receipt verifies, choose **Open in Appeals Portal** to hand off only the request ID, disclosed coded fields, and signed receipt.
4. On Appeals, verify the denial and use **Approve / Overturn Denial** or **Uphold Denial**; either reviewer choice requires a separate confirmation.
5. Choose **Tamper / policy guard** in Clinic and select **Run policy guard demo** to see a changed peer artifact and instruction-like reply blocked. Appeals also offers valid, tampered, and expired receipt demos.

The deterministic page workflows do not require a model key. To try the browser-run agent, open **AI model settings** on the site and connect your own BYOK provider (Otari or another supported router); the key is handled by the browser runtime and sent to the model router you choose, not to the PriorMesh decision API. Each HTTPS origin has its own runtime profile. A configured key/account makes the agent portion quicker to try; the preset workflows remain available without one.

### What is distinct

- **Three origins, separate roles:** Clinic, Payer, and Appeals are independently hosted sites rather than a single shared patient-data store.
- **Minimisation:** Clinic site actions filter requests to explicit coded names; the agent network also uses named `sly_data` allowlists. Patient name, synthetic patient ID, date of birth, and free-text notes remain in the Clinic browser.
- **Private payer policy:** the synthetic policy table and signing private key stay in the Payer server function/environment. Public agent files and browser bundles do not include the policy table.
- **Verifiable decisions:** Payer signs canonical JSON receipts with Ed25519; receipts include an expiry and nonce. Appeals independently checks the signed denial pack before enabling a reviewer action.
- **Peer integrity:** Clinic checks pinned SHA-256 hashes of the Payer manifest, network, and public key before its payer calls.
- **Browser-run BYOK:** the Open Agentic Web runtime runs on the visitor's site origin using the visitor's chosen model router. The runtime manages BYOK profiles in origin-scoped browser storage; keys are not included in payer API payloads.
- **Human review:** Appeals outcomes are a local demonstration record in the page, not a persisted review or real adjudication.

### Reusable module: `@priormesh/consent-receipt`

This TypeScript workspace package uses the Web Crypto API for canonical JSON, SHA-256 artifact pins, Ed25519 signing/verification, expiring replay-protected receipts, named-field filtering, and untrusted peer-text inspection. The complete examples and exported API are documented in [`packages/consent-receipt/README.md`](packages/consent-receipt/README.md).

```ts
import {
  assertNoWithheldValuesInText,
  InMemoryNonceStore,
  filterAllowedFields,
  verifyArtifactPin,
  verifyPeerArtifactBundle,
  verifyReceipt,
  type SignedReceipt,
} from "@priormesh/consent-receipt";

declare const manifestText: string;
declare const networkText: string;
declare const payerPublicKeyText: string;
declare const receipt: SignedReceipt;

const peerPins = await verifyPeerArtifactBundle(manifestText, networkText, {
  manifest: "sha256:1ff58568448ed43987009fc0d89c3e733661f4eacf37d7d8c47c9592124086b7",
  network: "sha256:9cee5ec6f02f3f7190d65f239b6edb44f827b6ec42520b02b4a71e755ed2062c",
});
const keyPin = await verifyArtifactPin(payerPublicKeyText,
  "sha256:4fbc3286446f6818893cbeaf535c3b2d20144320f2e15694d4a0005a5878ceed");
if (!peerPins.valid || !keyPin.valid) throw new Error("Peer artifacts changed; block the call.");

const { shared, withheld } = filterAllowedFields({
  request_id: "synthetic-request-1",
  procedure_code: "MRI-LUMBAR",
  diagnosis_code: "M54.5",
  plan_tier: "GOLD",
  patient_name: "Synthetic demo only",
}, [
  "request_id", "procedure_code", "diagnosis_code", "plan_tier",
]);
assertNoWithheldValuesInText("Prior-authorisation request for MRI-LUMBAR", withheld);
// Send only `shared`; keep `withheld` in this origin.
const keyDocument = JSON.parse(payerPublicKeyText) as { issuer: string; kty: string; crv: string; x: string };
const payerPublicJwk: JsonWebKey = {
  kty: keyDocument.kty, crv: keyDocument.crv, x: keyDocument.x,
  alg: "EdDSA", ext: true, key_ops: ["verify"],
};
const result = await verifyReceipt(receipt, payerPublicJwk, {
  expectedIssuer: keyDocument.issuer,
  nonceStore: new InMemoryNonceStore(),
});
if (!result.valid) throw new Error("Receipt verification failed.");
```

In-memory nonce tracking protects only the current JavaScript context. Production systems need independently trusted public keys, appropriate durable replay storage, and protected issuer keys; the published PriorMesh demo key is not a production trust anchor. Ed25519 fails closed when Web Crypto support is unavailable.

### Architecture and demo materials

- [Architecture and data boundaries](docs/architecture.md)
- [Human-narrated demo script (1:50)](docs/demo-script.md)
- [Phase and audit log](docs/build-log.md)

![Clinic shared-versus-private inspector](docs/screenshots/clinic-referral-portal.png)

![Payer signed-decision inspector](docs/screenshots/payer-decision.png)

![Appeals independent verification](docs/screenshots/appeals-verification.png)

**Demo video:** [Demo Video (YouTube, 1:58)](https://www.youtube.com/watch?v=Y-mWHKQOPuw)

### Local development and checks

Requires Node.js 22 or newer.

```sh
npm ci
npm run serve:local
```

The local server builds the workspaces and serves the three sites on loopback; use the printed local URLs. In another terminal, run the root checks:

```sh
npm run lint
npm run typecheck
npm test
npm run build
npm run conformance:local
```

`npm run conformance:local` runs the upstream Stage 1 checker against all three local builds and exercises local Payer and denied-flow smoke checks. Local loopback uses HTTP; deployed sites use HTTPS. Real model acceptance requires a separately supplied `CONFORMANCE_OTARI_API_KEY` and is not implied by the no-key conformance run.

### Data, terminology, and attribution

Every patient record and decision in this project is synthetic. The UI uses **FHIR-aligned fields**. PriorMesh is an independent demonstration and does not imply endorsement by any challenge sponsor, standards body, or upstream project.

The project is licensed under [Apache License 2.0](LICENSE). The browser runtime and Stage 1 conformance checker are from [`cognizant-ai-labs/agentic-web`](https://github.com/cognizant-ai-labs/agentic-web), pinned in [`vendor/agentic-web/UPSTREAM.md`](vendor/agentic-web/UPSTREAM.md); upstream notices are retained under Apache 2.0. See the package's [trust and demo-key notes](packages/consent-receipt/README.md#trust-and-demo-keys).