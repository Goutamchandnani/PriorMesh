# PriorMesh demo video script — 1:50

**Recording note:** This is a human-narrated script for the entrant to record in their own voice. Do not use AI-generated narration. The timestamps target a 1:50 cut, leaving margin below two minutes. Use the synthetic demo presets only; do not show or enter a real patient's information or a BYOK secret on camera.

| Time | Screen / action | Narration |
| --- | --- | --- |
| 0:00–0:10 | Show the three live-site links, then Clinic. | “Prior authorisation can be slow, and exchanging complete patient records creates data-exposure risk. PriorMesh demonstrates a smaller, cross-site exchange with synthetic data.” |
| 0:10–0:34 | In Clinic, point to the **Synthetic demo data** banner and **Shared vs kept private** inspector. Select **Approved MRI**, check requirements, prepare fields, review the confirmation, and submit. | “The Clinic keeps the synthetic name, ID, date of birth, and notes here. Only these named coded fields are prepared for the Payer. I review the request and confirm before it is sent.” |
| 0:34–0:48 | Show the approval receipt: decision, rule ID, coverage cap, expiry, and verified signature badge. | “The Payer evaluates its private rules server-side and returns an expiring Ed25519-signed receipt. The Clinic verifies it against the pinned public key.” |
| 0:48–1:03 | Select **Denied screening**, complete the same confirmed flow, then choose **Open in Appeals Portal**. | “For a denied synthetic case, the Clinic creates a minimised handoff: the request ID, disclosed coded fields, and signed receipt—nothing from the private panel.” |
| 1:03–1:23 | In Appeals, show the verification checks and minimised case fields. Choose **Approve / Overturn Denial**, review the confirmation, and confirm. | “Appeals independently checks the payer signature, issuer, expiry, replay nonce, and field match. Only after every check passes can a human reviewer confirm an outcome. This demo outcome is local to the page.” |
| 1:23–1:37 | Return to Clinic, choose **Tamper / policy guard**, run the guard demo; optionally show Appeals rejecting a tampered receipt. | “If a pinned peer artifact changes, the Clinic blocks the call. Instruction-like peer text stays untrusted, and a tampered or expired receipt cannot be accepted for appeal.” |
| 1:37–1:50 | Show the package README or a brief code view, then the three origin names. | “The reusable consent-receipt module provides SHA-256 pinning, named-field filtering, canonical Ed25519 receipts, expiry and replay checks, and peer-text inspection. PriorMesh uses synthetic data and FHIR-aligned fields.” |

## Capture checklist

- Record at 1080p with readable browser text and no open developer console or private browser settings.
- Use the already deployed HTTPS origins. A BYOK key is not required for the deterministic page workflows; if demonstrating the agent chat, configure a throwaway demo key privately and never show it on screen.
- Keep the confirmation modal visible long enough to show that submission and reviewer decisions require an explicit human action.
- Do not imply production payer integration, durable appeal adjudication, certification, or endorsement.