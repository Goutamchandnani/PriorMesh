# PriorMesh build log

## Phase 0 — bootstrap and conformance harness

- Date: 2026-12-19.
- Asked: Proceed with Phase 0 only.
- Work: Added the npm workspace scaffold, consent-receipt stub, and three placeholder sites with their own copied browser runtime, public agent files, read-only status action, bridge placeholder, and Vercel headers. Added the local static servers and official Stage 1 conformance runner.
- Upstream pinned: `cognizant-ai-labs/agentic-web` commit `588a6b150af31d513a3a8df1be2349d51eabeb58` (2026-12-19T12:17:32-08:00). The requested spec, runtime, references, checker, and worked example paths were compared with `b33d11b`; no differences were found in those paths.
- Owner changes during this phase: None observed.
- Gate outputs:
  - `npm install`: PASS; 141 packages added, 0 vulnerabilities reported.
  - `npm run lint`: PASS.
  - `npm run typecheck`: PASS in all four workspaces.
  - `npm test`: PASS; 8 tests across 4 test files.
  - `npm run build`: PASS; the package and all three Vite apps built.
  - `npm run conformance:local`: PASS. Clinic: `Result: PASS. The files and the page meet the Stage 1 criteria. The check skipped the real model request (no key was set), so it didn't confirm that a real model accepts the page's requests.` Payer: same result. Appeals: same result. Each also reported the expected local HTTP warning; there were no FAIL or REVIEW results.
  - Tracked non-example environment files: `git ls-files` scan printed `0`.
  - Browser: the conformance checker ran each page in Chrome 159.0.8154.108; no API key was supplied, so its scripted model exercised the pages and real model acceptance was not checked.
- Problems and fixes: The unchanged checker imports runtime modules through the upstream `skills/agentify-website/runtime/` path, so a compatibility symlink to the pinned `runtime/` copy was added under `vendor/agentic-web/skills/agentify-website/`. Port `5173` returned HTML on IPv4 while the local harness served the manifest on IPv6; local servers and checker URLs now explicitly use `[::1]`, which the upstream checker supports. The harness now accepts the full explanatory PASS result line. A whitespace check also identified existing trailing whitespace in an upstream minified generated bundle; it was preserved unchanged.
- Self-review findings: `diff -qr` confirmed the vendor runtime and conformance copies match upstream, and each app runtime matches the vendor runtime. Public files contain no keys or payer rules; `.env.example` contains names only; Vercel and local-server headers include public-file CORS and the required sandbox-worker CSP. All Phase 0 pages and actions remain placeholders/read-only.
- Built and reviewed by: Junie (`gpt-6-luna`).

## Phase 1 — `@priormesh/consent-receipt`

- Date: 2026-12-19.
- Asked: Implement the browser-native consent-receipt package with canonical JSON, SHA-256 peer artifact pinning, Ed25519 receipts, expiry and replay protection, strict named-field filtering, peer-text inspection, tests, and usage documentation. Do not start Phase 2, edit `vendor/agentic-web/`, or deploy.
- Work: Added deterministic strict JSON serialization; SHA-256 hashes for UTF-8 strings and bytes plus a two-artifact peer bundle verifier; Web Crypto Ed25519 JWK generation, canonical payload signing, and signature verification; the versioned signed receipt schema with issuer checks, UTC expiry, secure nonces, and an injectable nonce store; allowlist filtering with deep copies and withheld-value prompt checks; and a fail-closed heuristic peer-text guard. Exported public APIs and types, configured package metadata, added package usage examples, and expanded the Vitest suite.
- Owner changes during this phase: None observed.
- Gate outputs:
  - `npm run lint`: PASS; ESLint reported no errors.
  - `npm run typecheck`: PASS in appeals, clinic, payer, and consent-receipt workspaces.
  - `npm test`: PASS; 37 tests across 4 test files (30 package tests, 7 existing site agent-file tests).
  - `npm run build`: PASS; the consent-receipt package and all three Vite sites built. Declaration check: PASS; seven `.d.ts` files were emitted for the package's public entry point and modules.
  - `npm run conformance:local`: PASS; clinic, payer, and appeals each reported `Result: PASS. The files and the page meet the Stage 1 criteria. The check skipped the real model request (no key was set), so it didn't confirm that a real model accepts the page's requests.` The local HTTP site-HTTPS warning was expected for loopback testing. Real Otari model acceptance was not verified because `CONFORMANCE_OTARI_API_KEY` was unset.
  - Focused package suite: PASS; 30 tests covering canonicalization, peer hash mismatch, Ed25519 sign/verify, tampering in every signed receipt field/signature, wrong key and issuer, expiry, nonce replay, allowlists, withheld prompt values, and peer injection patterns.
- Problems and fixes: Initial TypeScript checking caught a typed-array `BufferSource` mismatch, fixed by using an owned `ArrayBuffer` signature buffer. Root lint identified a sparse-array test literal, control-character regex, caught-error handling, and unused destructuring; all were corrected. Self-review also caught that a whitespace-only withheld string could match ordinary prompt spacing; strings are now trimmed before leak checks, with a regression assertion. The initial local lint probe used `--no-ignore` and traversed generated/vendor assets; the actual root lint gate, which honors repository ignores, passed.
- Self-review findings: Phase changes are limited to `packages/consent-receipt/` and this log; `vendor/agentic-web/`, the three sites, and deployment configuration were not modified. No external crypto library or fallback algorithm was added. Receipt errors do not include private key material; `InMemoryNonceStore` is scoped to the current JavaScript context, and documentation calls for a durable store where cross-reload replay protection is required. Artifact pins must be established out of band, and the peer-text guard is documented as defense in depth rather than a complete policy engine.
- Built and reviewed by: Junie (`gpt-6-luna`).