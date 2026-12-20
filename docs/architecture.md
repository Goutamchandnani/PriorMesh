# PriorMesh architecture

PriorMesh is a synthetic demonstration across three independent HTTPS origins. Each site publishes its own Open Agentic Web manifest, network, links, and unchanged browser runtime. The visitor's agent loop runs in that origin's browser using the visitor's configured model router; payer policy evaluation and signing happen only in the Payer server function.

```mermaid
flowchart LR
  Visitor[Visitor's browser]
  Router[Visitor-selected model router]

  subgraph Clinic[Clinic origin · priormesh-clinic.vercel.app]
    Patient[Local synthetic patient record]
    RuntimeC[Browser runtime and BYOK profile]
    ActionsC[Clinic page actions]
    Pins[SHA-256 pins for Payer artifacts]
    Patient --> ActionsC
    RuntimeC --> Router
    RuntimeC --> ActionsC
  end

  subgraph Payer[Payer origin · priormesh-payer.vercel.app]
    Public[Public manifest, network, and verification JWK]
    API[Requirements and decision functions]
    Policy[Private synthetic policy and tariff rules]
    Key[Ed25519 signing key in server environment]
    Public -. pinned before use .-> Pins
    API --> Policy
    API --> Key
  end

  subgraph Appeals[Appeals origin · priormesh-appeals.vercel.app]
    RuntimeA[Browser runtime and BYOK profile]
    Verify[Independent evidence-pack verification]
    Human[Human-confirmed reviewer action]
    RuntimeA --> Router
    Verify --> Human
  end

  Visitor --> RuntimeC
  Visitor --> RuntimeA
  ActionsC -->|GET requirements; coded request only| API
  API -->|Signed, expiring Ed25519 receipt| ActionsC
  ActionsC -->|Denial pack: request ID, disclosed fields, receipt| Verify
  Public -->|Public key fetched and checked against pin| Verify
  Key -->|Signature over canonical receipt body| API
```

## Data boundaries

- The Clinic keeps the synthetic name, synthetic patient ID, date of birth, and free-text clinical notes in its own browser origin. Its outgoing request filter accepts only `request_id`, `procedure_code`, `diagnosis_code`, `plan_tier`, and optional `clinical_justification_code`; the direct API payload is built from that filtered object.
- The agent network uses named `sly_data` allowlists for downstream request fields and accepted response fields. Private values are not copied into ordinary peer request text, which the runtime does not filter.
- The Clinic fetches the Payer manifest, network, and public-key document as raw text, verifies each against SHA-256 pins, and blocks its call if a pin or document check fails. The Payer network URL is also published for agent discovery; page actions guard their API calls independently.
- `/api/requirements` returns only the procedure requirement and minimum coded-field names. `/api/decide` validates the request, evaluates the private synthetic policy server-side, and returns a summary and signed receipt—not the policy table.
- The Payer receipt contains the decision, cited rule ID, disclosed field names, timestamps, nonce, issuer, and key ID. The private key stays in the server environment; the public JWK is published for independent verification. Clinic and Appeals allow at most two seconds of issuer clock lead for `issued_at`; `expires_at` remains a strict boundary.
- Appeals accepts a minimal pack of `request_id`, `shared_fields`, and the Payer's signed denial receipt. It checks issuer/key identity, Ed25519 signature, expiry, nonce replay, request/field matching, denial eligibility, and untrusted text before enabling either reviewer choice.
- A reviewer must confirm the decision in the Appeals page. The resulting outcome is a session-local demo record; it is not persisted as a real or durable adjudication.

## Reusable trust module

`@priormesh/consent-receipt` is browser TypeScript built on the standard Web Crypto API. It exports strict canonical JSON, SHA-256 artifact pinning, Ed25519 key/signature helpers, signed receipt creation and verification, nonce-store interfaces, exact named-field filtering, withheld-text detection, and a heuristic peer-text guard. The guard is defense in depth: peer responses remain data, and applications must still enforce their own allowlists and confirmation rules.

The BYOK runtime stores a profile in origin-scoped browser storage and sends model requests to the visitor's selected router. It does not send the key in Clinic-to-Payer API payloads. Payer decision logic and its signing secret are not part of the browser agent loop.