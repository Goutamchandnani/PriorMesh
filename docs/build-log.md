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

## Phase 2 — Payer / Healthcare Trust Portal

- Date: 2026-12-19.
- Asked: Build the Phase 2 payer site only, with server-side synthetic policy evaluation, signed expiring receipts, public verification key, payer actions and UI, local API routing, tests, and no deployment or changes to Clinic, Appeals, or `vendor/agentic-web/`.
- Work: Added private API-only synthetic approval/denial/more-information policies, strict coded-field validation, exact-origin API CORS, 14-day Ed25519 decision receipts, and a requirements endpoint. Published the matching demo public JWK, replaced payer placeholder agent files/actions, added an interactive confirmation-gated test panel and browser receipt inspector, wired the handlers into the local server, and documented payer environment setup.
- Owner changes during this phase: None observed.
- Gate outputs:
  - `npm run lint`: PASS; ESLint reported no errors.
  - `npm run typecheck`: PASS in appeals, clinic, payer, and consent-receipt workspaces.
  - `npm test`: PASS; 55 tests across the four workspaces, including 18 payer tests.
  - `npm run build`: PASS; consent-receipt declarations and all three Vite sites built.
  - `npm run conformance:local`: PASS; clinic, payer, and appeals each reported `Result: PASS. The files and the page meet the Stage 1 criteria.` Payer P4 passed; the added local smoke flow confirmed both API routes and verified a returned receipt using `payer-public-key.json`.
  - Tracked non-example environment files: `git ls-files` scan printed `0`.
  - The local checker warned that loopback sites use HTTP; production must use HTTPS. It skipped real Otari model acceptance because `CONFORMANCE_OTARI_API_KEY` was unset; scripted model/page checks passed.
- Problems and fixes: The first payer conformance attempt found that the reference runtime rejects JSON Schema `pattern` in action declarations; removed the unsupported keyword while retaining strict regex validation in the server API. The checker also flagged the decision action before consent; marked it `irreversible` and added a direct-panel confirmation. The final conformance run passed.
- Self-review findings: The policy catalog and development signing JWK stay under `apps/payer/api/`; the build-output test confirms policy identifiers, tariff-cap definitions, the private JWK field/value, and signing environment names are absent from `apps/payer/public/` and `apps/payer/dist/`. The isolated fallback key is intentionally publicly disclosed for local/test use only; production requires `PAYER_SIGNING_KEY_JWK`, `PAYER_SIGNING_KEY_ID`, and `PAYER_ISSUER_ORIGIN`, and the published public JWK must match. Business API CORS uses exact origins, not `*`. No Clinic/Appeals implementation, Vercel deployment, vendor file, or copied runtime file was changed.
- Built and reviewed by: Junie (`gpt-6-luna`).

## Phase 3 — Clinic Referral Portal

- Date: 2026-12-19.
- Asked: Build the Phase 3 Clinic portal only, with a minimised three-step request flow, pinned payer artifacts, signed receipt verification, synthetic presets, browser actions and security tests; do not modify the upstream vendor/runtime, Appeals, or deploy.
- Work: Replaced the Clinic placeholder network/actions/UI with two agents and grounded actions, exact named `sly_data` lists, a peer URL and closed local-origin policy. Added a browser service that pins payer manifest/network/public-key bytes before requirements or decision API calls, filters requests to coded fields, checks peer text, requires submit confirmation, verifies receipt issuer/signature/expiry/replay, and runs an offline tamper/injection demo. Added the three synthetic presets, a live Shared vs Kept private inspector, receipt/key badge, Vite peer-origin rewriting for HTTPS production builds, and workflow tests.
- Owner changes during this phase: None observed.
- Gate outputs:
  - `npm run lint`: PASS.
  - `npm run typecheck`: PASS in appeals, clinic, payer, and consent-receipt workspaces.
  - `npm test`: PASS; 66 tests across 7 test files (16 Clinic, 18 Payer, 30 consent-receipt, 2 Appeals).
  - `npm run build`: PASS; consent-receipt and all three Vite apps built.
  - `npm run conformance:local`: PASS; Clinic, Payer and Appeals each reported `Result: PASS. The files and the page meet the Stage 1 criteria. The check skipped the real model request (no key was set), so it didn't confirm that a real model accepts the page's requests.` Payer requirements/decision smoke checks passed and its receipt verified using `payer-public-key.json`.
  - Tracked non-example environment-file check: PASS; count `0`.
  - Production-origin build assertion: PASS; an HTTPS `VITE_PAYER_ORIGIN` rewrote the Clinic manifest `allowed_peers` and full payer network URL.
  - Deployment-origin guards: PASS; a simulated Vercel build without `VITE_PAYER_ORIGIN` and one using loopback HTTP both failed closed; HTTPS was accepted.
- Problems and fixes: The first Clinic page check did not reach the model because Rollup dropped the action module's exported `registerActions`; setting `preserveEntrySignatures: "strict"` restored the export. An intermediate network check also flagged the minimisation specialist as unreachable; it is now linked from the front agent while the raw payer URL remains off the front agent's tool list. The final full conformance run passed. Local testing emitted the expected HTTP loopback warnings; real Otari acceptance was skipped because `CONFORMANCE_OTARI_API_KEY` was unavailable.
- Self-review findings: Outbound requests and action `sly_data` contain only the five named coded fields; synthetic name, ID, date of birth and notes are checked against request text, context and network payloads. The upstream action registry removes `sly_data` from model-visible results; a regression test verifies the separation. Pinned artifact mismatch, unsafe peer text, tampering, expiry, replay and missing page confirmation fail closed. Clinic runtime/vendor copies, Payer, Appeals and Vercel settings were not changed. The unchanged upstream BYOK panel stores its browser profile in origin-scoped `localStorage`; no key is sent to Clinic's payer API, but strict volatile-memory-only behavior was not implemented because the copied runtime must remain unchanged.
- Manual follow-up: No real BYOK key was available, so real-browser key verification and screenshots under `docs/screenshots/` were not captured; the owner can perform that check with their own key before Phase 4.
- Built and reviewed by: Junie (`gpt-6-luna`).

## Phase 4 — Appeals / Utilisation Review Portal

- Date: 2026-12-19.
- Asked: Build the Phase 4 Appeals portal and end-to-end denied flow only. Independently verify signed, expiring payer denial packs, require explicit human confirmation for review outcomes, add a minimised Clinic handoff, and do not deploy or edit upstream/runtime files.
- Work: Replaced the Appeals placeholder with a two-agent network and grounded verify/review actions; implemented strict evidence-pack parsing, payer public-key fetch, Ed25519 signature/issuer/expiry/replay/shared-field/denial checks, prompt-injection inspection, and confirmation-gated review outcome recording. Added URL/JSON/file intake, three Payer-backed demos, verification diagnostics, a minimised case panel, reviewer confirmation UI, and a production HTTPS-origin guard. Clinic now creates and links/copies a handoff only after a verified denial; the local harness runs the built Clinic→Payer→Appeals flow and checks kept-private fields.
- Owner changes during this phase: None observed.
- Gate outputs:
  - `npm run lint`: PASS; ESLint reported no issues.
  - `npm run typecheck`: PASS in appeals, clinic, payer, and consent-receipt workspaces.
  - `npm test`: PASS; 74 tests across 8 files (9 Appeals, 17 Clinic, 18 Payer, 30 consent-receipt).
  - `npm run build`: PASS; consent-receipt and all three Vite sites built, including the dedicated Appeals action module.
  - `npm run conformance:local`: PASS; Clinic, Payer, and Appeals each returned `Result: PASS. The files and the page meet the Stage 1 criteria. The check skipped the real model request (no key was set), so it didn't confirm that a real model accepts the page's requests.` P1/P3/P4/P5 passed on all sites.
  - Local `site.https` checks: WARN as expected for loopback HTTP; all published origins must use HTTPS.
  - Local payer API smoke: PASS; requirements and decision routes returned correctly and the signed receipt verified with `payer-public-key.json`.
  - Local cross-origin denied-flow smoke: PASS; Clinic denial → payer-signed receipt → Appeals independent verification → confirmed `denial_upheld`; no kept-private fields appeared in the evidence pack.
  - Tracked non-example environment-file check: PASS; count `0`.
  - Production-origin guards: PASS; HTTPS payer/appeals origins were accepted, while missing origins and HTTP origins for Vercel builds were rejected.
- Problems and fixes: The first Appeals browser boot failed because the upstream runtime requires explicit `properties` on every nested action-schema object; the evidence-pack and receipt schema now declares each permitted field. The first page check exposed that boot failure; after fixing the schema, the assistant mounted and Stage 1 page/action checks passed. Clinic and Appeals build guards now require explicit HTTPS peer origins on Vercel, with loopback HTTP retained only for local development.
- Self-review findings: Evidence packs have exactly `request_id`, `shared_fields`, and `receipt`; shared fields are restricted to the named coded-field list and must match both request IDs and the signed receipt field list. The verifier fails closed on tampering, expiry, replay, non-denial decisions, issuer/key mismatch, non-allowlisted fields, and instruction-like text; reviewer decisions cannot run from agent output and require explicit page confirmation. The local reviewer outcome is an in-page demo record, not a durable backend record. `vendor/agentic-web/`, all copied runtimes, and `apps/payer/` remain unchanged; no deployment or repository settings were changed.
- Manual follow-up: Real Otari model acceptance and a real BYOK browser session were not tested because no `CONFORMANCE_OTARI_API_KEY` was available; the checker used its scripted model. No live sites were deployed.
- Built and reviewed by: Junie (`gpt-6-luna`).

## Phase 5 — Production wiring and live HTTPS audit

- Date: 2026-12-20.
- Asked: Create/link the three Vercel projects, generate and securely store a fresh production Ed25519 signing key, configure production origins and artifact pins, deploy the sites, and complete the live HTTPS audit. The owner explicitly approved Vercel project creation, environment changes, deployment, pushes, and Phase 5 tagging.
- Work: Authenticated as `gautamchandnani`; created projects `priormesh-payer`, `priormesh-clinic`, and `priormesh-appeals` under the default scope and connected them to `Goutamchandnani/PriorMesh`. Vercel project inspection confirmed Root Directories `apps/payer`, `apps/clinic`, and `apps/appeals`, Node `22.x`, and the repository's `main` production branch.
- Production origins configured: Clinic `https://priormesh-clinic.vercel.app`, Payer `https://priormesh-payer.vercel.app`, Appeals `https://priormesh-appeals.vercel.app`.
- Key handling: Generated a new Ed25519 key pair in Node Web Crypto; piped the private JWK directly to Vercel as sensitive `PAYER_SIGNING_KEY_JWK` for Production and Preview without writing or printing it. Vercel's environment listing reports the value as `Hidden`. Published only the matching public JWK with `kid` `priormesh-payer-prod-2026-12` and the Payer issuer origin in `apps/payer/public/payer-public-key.json`. The existing Phase 2 local demo signing fallback remains a separate, previously disclosed test key.
- Vercel Production and Preview variables: Payer `PAYER_SIGNING_KEY_JWK`, `PAYER_SIGNING_KEY_ID`, `PAYER_ISSUER_ORIGIN`, and `PAYER_ALLOWED_ORIGINS`; Clinic `VITE_PAYER_ORIGIN`, `VITE_APPEALS_ORIGIN`, and the three payer artifact pins; Appeals `VITE_PAYER_ORIGIN`. The API origin allowlist is exact and includes the three production origins.
- Production pin values for the Payer manifest, network, and public key: `sha256:dcb1d3bcf9a796f76f083e19a4d3d5674889264c2b4a83a8b3b7ea7927a88a15`, `sha256:9cee5ec6f02f3f7190d65f239b6edb44f827b6ec42520b02b4a71e755ed2062c`, and `sha256:4fbc3286446f6818893cbeaf535c3b2d20144320f2e15694d4a0005a5878ceed` respectively. The Clinic Vercel build rejects missing, malformed, or stale pins and rewrites its built manifest/network with the HTTPS Payer origin. `links.json` remains the spec's self-network map because peer references use full URLs; Appeals has no agent-to-agent peer calls and retains an empty closed `allowed_peers` list.
- Build configuration: Each app's `vercel.json` now installs with `npm ci` from the monorepo root, builds its npm workspace (which builds `@priormesh/consent-receipt` first), writes `dist`, and retains public-file CORS and `sandbox-worker.js` CSP headers. Local tests and conformance use a separate public demo-key fixture served only by the local harness.
- Pre-deployment verification:
  - `npx vercel whoami`: PASS; `gautamchandnani`.
  - `npm run lint`: PASS.
  - `npm run typecheck`: PASS in all four workspaces.
  - `npm test`: PASS; 75 tests across 8 files (9 Appeals, 17 Clinic, 19 Payer, 30 consent-receipt).
  - `npm run build`: PASS; package declarations and all three Vite sites built.
  - `npm run conformance:local`: PASS; Clinic, Payer, and Appeals each returned `Result: PASS. The files and the page meet the Stage 1 criteria. The check skipped the real model request (no key was set), so it didn't confirm that a real model accepts the page's requests.` The loopback HTTP warning was expected.
  - Local payer API and Clinic→Payer→Appeals denied-flow smoke checks: PASS; signed local receipts verified and no kept-private patient fields appeared in the handoff.
  - Production-configured Clinic build: PASS; verified all three supplied SHA-256 pins against the exact Payer public artifacts; built output contains the HTTPS Payer origin in `allowed_peers` and the full peer network URL.
  - Tracked non-example `.env` count: `0`.
- Problems and fixes: One Vercel environment-list call collided with a concurrent npm cache update and was rerun sequentially; one temporary cache-path typo was corrected. Two CLI deploy attempts from individual app directories failed because the configured monorepo Root Directory was relative to the repository root; the successful deployment method targets each project from the repository root using its Vercel project ID. The first Payer deployment completed but logged a TypeScript 6 diagnostic in `api/decide.ts` for an `unknown` optional code; the value is now explicitly narrowed to `string`, a signed CT-chest test covers the path, and every Vercel build command now runs that app's typecheck before building. The first live API request then exposed a second issue: Vercel emitted handler modules as `.js` while internal imports still ended in `.ts`, causing `ERR_MODULE_NOT_FOUND` for `_http.ts`; production API imports now use `.js` specifiers and the Payer typecheck plus 19-test suite pass. No environment values or private keys were exposed.
- Self-review: No copied runtime, `vendor/agentic-web/`, payer policy, or public agent-network schema was changed. CORS/CSP headers remain present; the production public key contains no private `d` field, and the newly generated production private JWK exists only as a Vercel Secret. Local verification stays on the separately documented demo key.
- Live deployments: `npx vercel --prod --yes --project …` completed successfully for all three projects and each returned `✓ Ready` with its stable alias. Payer: `https://priormesh-payer.vercel.app` (deployment `DGHZgGXfLr8i45mTs8XMoqLnqrJ7`); Clinic: `https://priormesh-clinic.vercel.app` (`6ivTKboNvrw6HdrNnq9BEayyERjw`); Appeals: `https://priormesh-appeals.vercel.app` (`DD6PyTXPN4xqkxG2ML9xmsabDBnC`).
- Live Stage 1 audit: ran `node vendor/agentic-web/conformance/check_site.mjs` against each production URL; Clinic, Payer, and Appeals all returned `Result: PASS`. Clinic emitted `WARN P5 page.partner` because two payer artifact/API requests occurred before the checker saw a partner-consent prompt; the overall result remained PASS. P2 was INFO/skipped on each site because `CONFORMANCE_OTARI_API_KEY` was unset, so actual Otari model acceptance is not established.
- Live API audit: PASS after the deployment fix. `/api/requirements?procedure_code=MRI-LUMBAR` and `/api/decide` each returned HTTP 200 from the production Payer with exact Clinic-origin CORS; requirements also returned HTTP 200 with exact Appeals-origin CORS, while `https://unlisted.example` received HTTP 403 with no ACAO header. The approved `PM-RULE-MRI-01` receipt verified with Web Crypto against the live public key (`kid` `priormesh-payer-prod-2026-12`, issuer `https://priormesh-payer.vercel.app`); the public document has no private `d` field.
- Live denied-flow smoke: PASS using production-configured `clinic-actions.js` and `appeals-actions.js` bundles with real HTTPS fetches. Clinic requirements and decision calls returned HTTP 200; the signed denial was independently verified by Appeals and a confirmed `denial_upheld` outcome was recorded. The evidence pack and captured outgoing request contained only coded shared fields; no synthetic name, ID, date of birth, or notes appeared. This was an automated Node smoke using the browser client bundles, not a manual BYOK browser session.
- Live artifact pins: PASS; fetched Payer manifest, network, and public-key bytes exactly matched Clinic's three pinned SHA-256 values. The deployed Clinic manifest lists the exact Payer origin in `allowed_peers`, and its network references `https://priormesh-payer.vercel.app/priormesh_payer`.
- Live headers: ran `curl -sI` on all 10 required manifests, network JSON files, `links.json` files, and the Payer public key; each returned `HTTP/2 200` and `access-control-allow-origin: *`. All three `runtime/sandbox-worker.js` responses returned `HTTP/2 200` and `content-security-policy: default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'`.
- Manual follow-up: No real Otari/BYOK key was supplied, so real model acceptance and an interactive BYOK browser session have not been verified.
- Built and reviewed by: Junie (`gpt-6-luna`).

## Phase 6 — polish, judge materials, and final live audit

- Date: 2026-12-20.
- Asked: Complete the final phase: review and polish all three live sites, resolve or explain Clinic P5, publish judge-ready project/architecture/demo documentation, capture screenshots, rerun local and live gates, and tag Phase 6 without submitting to Devpost.
- Work: Replaced the root README stub with accurate live-site and 60-second walkthrough guidance, BYOK limitations, package usage, local commands, screenshots, synthetic-data wording, license, and upstream attribution. Added the three-origin Mermaid architecture and a 1:50 human-narrated demo script. Updated the package README with its exact clock-skew behavior, added visible-label IDs/names and a shared favicon to all three apps, and added a two-second issuer clock-lead allowance while keeping receipt expiry strict.
- Clinic P5: The checker warned in Phase 5 because `check_requirements` could call the Payer before a consent question was recorded. The Clinic agent action now requires the browser's native confirmation before it makes the requirements call, and it fails closed if declined or if the confirmation API is unavailable. The network instructions explain the consent step. Tests cover declined, approved, and unavailable-confirmation paths.
- Local gates:
  - `npm run lint`: PASS.
  - `npm run typecheck`: PASS in Appeals, Clinic, Payer, and consent-receipt workspaces.
  - `npm test`: PASS; 80 tests across 9 files (Appeals 10, Clinic 20, Payer 19, consent-receipt 31).
  - `npm run build`: PASS; package and all three Vite apps built.
  - `npm run conformance:local`: PASS; Clinic, Payer, and Appeals each returned `Result: PASS`. Clinic's partner-consent check prompts before contact; the scripted visitor declined, so no payer request was made. P2 real-model acceptance was skipped because `CONFORMANCE_OTARI_API_KEY` was unset.
  - Local payer API and denied-flow smoke checks: PASS; receipt verification and evidence minimisation passed.
  - Tracked non-example `.env` count: `0`.
  - Expected local-only checker notice: loopback HTTP; production sites are audited separately over HTTPS.
- Live UI review (post-deployment): Opened all three production sites in Chrome and reviewed their page content, synthetic-data notices, flow controls, and BYOK messaging. All three pages loaded their app/runtime/agent/action resources successfully (HTTP 200/304), showed no browser console errors, and had no broken same-origin navigation links; discovered links were to the documented external provider/key-help pages. The reviewed screenshots are in `docs/screenshots/`. No real patient values or BYOK key were used.
- Production deployment: After the Clinic consent gate and visible-label/favicon polish were in place, `npx vercel --prod --yes --project ...` succeeded for Clinic, Payer, and Appeals. Production aliases remain `https://priormesh-clinic.vercel.app`, `https://priormesh-payer.vercel.app`, and `https://priormesh-appeals.vercel.app`; each deployment completed its Vercel build and typecheck.
- Final live Stage 1 audit: `node vendor/agentic-web/conformance/check_site.mjs` against all three HTTPS origins exited `0`; Clinic, Payer, and Appeals each returned `Result: PASS`. Clinic P4 and P5 both passed; the scripted visitor was asked before requirements lookup and declined, so no partner request was made. P2 was skipped because `CONFORMANCE_OTARI_API_KEY` was unset; real Otari model acceptance is not established.
- Live headers: `curl -sSI` on all 10 required manifests, network JSON files, `links.json` files, and the Payer public key returned `HTTP/2 200` with `access-control-allow-origin: *`. All three `runtime/sandbox-worker.js` responses returned `HTTP/2 200` with `content-security-policy: default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'`.
- Final local gates: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `npm run conformance:local` all passed. Tests: 80 across 9 files (Appeals 10, Clinic 20, Payer 19, consent-receipt 31). Local conformance returned `Result: PASS` for all sites, and the Payer API/denied-flow smoke checks passed. Tracked non-example `.env` count: `0`. Local HTTP and missing real Otari key were the only expected test limitations.
- Self-review: Reviewed every file in the committed and pending Phase 6 changes against `AGENTS.md` sections 4 and 6; `git diff --check phase-5..HEAD` and the final working-tree diff check passed. No `vendor/agentic-web/`, copied `public/runtime/`, or private payer policy/key code changed; earlier phase tags remain unchanged. The Phase 6 updates to shared receipt verification, Appeals verification, Payer UI copy, and Clinic consent are within the requested polish scope. Clinic consent tests cover approval, refusal (including no retry/prepare/submit after refusal), and unavailable confirmation support.
- Manual follow-up: No real Otari/BYOK key was supplied, so real model acceptance and an interactive BYOK session remain unverified. No Devpost submission was made.
- Built and reviewed by: Junie (`gpt-6-luna`).

## Phase 6.1 — focused UI and UX polish

- Date: 2026-12-22.
- Asked: Simplify the Clinic and Appeals workflows, add a Clinic/Payer/Appeals origin switcher to all three apps, replace Payer's native confirmation dialog, fix same-pack Appeals re-verification, and keep all security and conformance gates intact. Do not edit upstream/runtime files or move prior tags.
- Owner authorization: The owner approved pushing and production redeployment. After the bundled Chrome DevTools CLI failed to create its daemon PID file, the owner explicitly authorized proceeding without local browser screenshots and asked that the omission be recorded.
- Work: Added compact, environment-aware three-origin navigation to Clinic, Payer, and Appeals. Consolidated Clinic into the three requested cards and Appeals into evidence verification, minimised case/reviewer, and BYOK cards; moved Appeals intake above chat and tucked raw JSON input into a collapsed details panel. Appeals now treats a canonical match of the already-verified active pack as an idempotent UI re-check; the receipt verifier's nonce store and replay rejection remain unchanged. Replaced Payer's native `confirm()` with a styled page modal and clarified its closed-peer-policy manifest note.
- Payer manifest pin: The new manifest digest is `sha256:1ff58568448ed43987009fc0d89c3e733661f4eacf37d7d8c47c9592124086b7`; updated the Clinic fallback pin, README usage sample, and the Clinic Vercel `VITE_PAYER_MANIFEST_PIN` for Production and Preview. The live manifest, network, and public verification-key bytes each matched their expected SHA-256 pin.
- Local gates:
  - `npm run lint`: PASS.
  - `npm run typecheck`: PASS in Appeals, Clinic, Payer, and consent-receipt workspaces.
  - `npm test`: PASS; 81 tests across 9 files (Appeals 11, Clinic 20, Payer 19, consent-receipt 31), including same-pack idempotence and replay rejection.
  - `npm run build`: PASS; the consent-receipt package and all three Vite apps built.
  - `npm run conformance:local`: PASS; Clinic, Payer, and Appeals passed Stage 1, and local API plus denied-flow smoke checks passed.
  - Tracked non-example `.env` count: `0`.
  - Expected limitations: local conformance uses loopback HTTP; real Otari model acceptance was skipped because `CONFORMANCE_OTARI_API_KEY` was unset.
- Commit and deployment: Source commit `8d4fd32` was pushed to `origin/main`. Vercel Production deployments all completed with `✓ Ready`: Clinic deployment `7LLfmw56mu9dCCnUz3AADU3HtCZ8`, Payer `BTxQJ1hXjz8YG8rhY3syaorPgvXf`, and Appeals `4etizE9ZdbPcCcR5LDjvUij3WP6U`. Stable aliases remain `https://priormesh-clinic.vercel.app`, `https://priormesh-payer.vercel.app`, and `https://priormesh-appeals.vercel.app`.
- Live Stage 1 audit: `node vendor/agentic-web/conformance/check_site.mjs` returned `Result: PASS` for Clinic, Payer, and Appeals. Clinic P4 passed; its scripted visitor declined the partner-consent prompt, so P5 reported `No partner.` P2 real-model acceptance was skipped on all three sites because the Otari test key was unavailable.
- Live artifact pins: PASS; `@priormesh/consent-receipt` verified the exact fetched Payer bytes: manifest `sha256:1ff58568448ed43987009fc0d89c3e733661f4eacf37d7d8c47c9592124086b7`, network `sha256:9cee5ec6f02f3f7190d65f239b6edb44f827b6ec42520b02b4a71e755ed2062c`, and public key `sha256:4fbc3286446f6818893cbeaf535c3b2d20144320f2e15694d4a0005a5878ceed`; each returned HTTP 200 and `PASS`.
- Problems and omissions: `npx vercel` could not run `whoami` because npm reported an `ENOTEMPTY` rename in its cached CLI directory; the already-installed Vercel CLI 69.5.1 was invoked directly and authenticated/deployed successfully. Per the owner's approval, no local visual browser review or screenshot refresh was performed; the existing files under `docs/screenshots/` still show the prior UI and are not evidence of this polish pass.
- Self-review: Reviewed the Phase 6.1 UI and helper changes against `AGENTS.md` sections 4 and 6; `git diff --check` passed. Only Clinic/Payer/Appeals UI code, the Appeals regression test, the Clinic manifest pin references, the Payer public manifest note, and this log changed. No `vendor/agentic-web/`, copied `public/runtime/`, private payer policy/key code, or previous phase tag was modified.
- Manual follow-up: Real Otari/BYOK model acceptance and screenshots of the refreshed UI remain unverified; no Devpost submission was made.
- Built and reviewed by: Junie (`gpt-6-luna`).

## Phase 6.2 — live BYOK agent and workspace polish

- Date: 2026-12-22.
- Asked: Synchronize Clinic assistant actions with the visible workspace, return exact coded values without private patient data, remove native dialogs, let the Appeals assistant verify the active pack, restore minimised packs after runtime reload, and keep appeal decisions human-only. Deploy all three production sites, run local/live gates, verify Clinic's Payer pins, and tag `phase-6.2` without changing earlier tags.
- Owner-reported context: A live Groq BYOK test across the three origins had passed key isolation and Payer behavior but found Clinic/Appeals demo issues. That interactive Groq session was not repeated during this phase; no API key was recorded or used by the conformance checks.
- Work: Clinic's `check_requirements`, `prepare_prior_auth`, and `submit_prior_auth` now publish typed updates into the same reducer used by the page workflow. Requirements lookup and submission request confirmation through an in-page modal/event; action results include only allowlisted coded fields and safe verified decision summary values. Appeals' `verify_evidence_pack` accepts omitted arguments, reads the active page pack, independently verifies it, returns coded fields and check statuses, and makes same-active-pack verification idempotent while refusing work after a reviewer outcome. The active synthetic pack is schema-checked and stored in `sessionStorage`, then its signature and expiry are checked again after reload; nonce replay tracking remains scoped to the current JavaScript context, as documented. No key or secret is stored. Appeals agent instructions define a read-only role, and only the page reviewer controls can record an outcome.
- Agent boundary: Removed `record_appeal_decision` from the published Appeals agent tool list so the assistant cannot claim or invoke the human review action. The page retains the existing confirmed reviewer workflow and verification guard. No Payer policy, production environment value, payer public artifact, vendor file, or copied runtime changed.
- Local gates:
  - `npm run lint`: PASS.
  - `npm run typecheck`: PASS in Appeals, Clinic, Payer, and consent-receipt workspaces.
  - `npm test`: PASS; 83 tests across 9 files (Appeals 13, Clinic 20, Payer 19, consent-receipt 31).
  - `npm run build`: PASS; package and all three Vite sites built. Clinic/Appeals action entries use shared page-event bundles.
  - `npm run conformance:local`: PASS; Clinic, Payer, and Appeals all passed Stage 1. Local Payer API and denied-flow smoke checks passed, including signed receipt verification and kept-private field checks.
  - Tracked non-example `.env` count: `0`.
  - `window.confirm`/`window.alert` source scan: no matches across the three apps.
  - Expected limitations: local conformance uses loopback HTTP; `CONFORMANCE_OTARI_API_KEY` was unset, so real Otari model acceptance was skipped.
- Vercel authentication/deployments: `npx vercel whoami` hit an npm-cache `ENOTEMPTY` rename error. The cached Vercel CLI 69.5.1 authenticated as `gautamchandnani`; deployments from the monorepo root with explicit project IDs succeeded and each production alias was promoted: Clinic deployment `7G3zA8ahkcRGJVahM3Zdf5fc7gii` (`https://priormesh-clinic.vercel.app`), Payer `DLtyiSf6ojjpYXDf9LueK3oBEER7` (`https://priormesh-payer.vercel.app`), Appeals `6CGdm6BooPZUqz2ZPpZffu5jK6FF` (`https://priormesh-appeals.vercel.app`). Each Vercel build/typecheck completed successfully. The CLI printed `This directory is not linked` after assigning the production alias; the explicit project ID deployment and alias checks succeeded.
- After pushing commit `fef306bf795a881be3dfb34f5d858d3196d1e3b0`, Vercel's Git-connected Production builds also reached `READY`: Clinic `dpl_4dMgtMGwQVy2Tt2Vy6nPmfMKWxrr`, Payer `dpl_8dn9CaYbTqC8g1iVhXPznDXCcDdB`, Appeals `dpl_54wXat2WNMccfrMWwyssN3iWWHcV`. The subsequent live checks targeted the stable production aliases shown above.
- Live Stage 1 audit, rerun after the Git deployments became ready: `node vendor/agentic-web/conformance/check_site.mjs` returned `Result: PASS` for Clinic, Payer, and Appeals. Clinic P4 asked before submission and P5 passed; the scripted visitor declined the requirements-contact prompt, so no partner call was made. Payer's irreversible evaluation prompt passed P4. Appeals exposed only verification to the assistant; its page-only reviewer actions were not agent-callable. P2 real-model acceptance was skipped on all three sites because `CONFORMANCE_OTARI_API_KEY` was unset.
- Live Payer artifact pins: PASS; Clinic's deployed JavaScript contains manifest `sha256:1ff58568448ed43987009fc0d89c3e733661f4eacf37d7d8c47c9592124086b7`, network `sha256:9cee5ec6f02f3f7190d65f239b6edb44f827b6ec42520b02b4a71e755ed2062c`, and public key `sha256:4fbc3286446f6818893cbeaf535c3b2d20144320f2e15694d4a0005a5878ceed`. `verifyArtifactPin` checked the live Payer bytes: all three returned HTTP 200 and matched their expected pins. Payer artifacts did not change, so no pin or Vercel environment update was needed.
- Live headers: all 10 required manifests/network/links and the payer public key returned HTTP 200 with `Access-Control-Allow-Origin: *`; all three `runtime/sandbox-worker.js` files returned HTTP 200 with the required sandbox CSP.
- Header-check note: an initial custom CSP predicate produced false negatives while displaying the expected header; an exact policy-string comparison passed for all three worker responses.
- Browser follow-up: No screenshot capture or manual Groq BYOK session was performed; scripted Chrome page checks and unit-level session restore tests were used. No screenshots were changed.
- Self-review: `phase-6.1` remains unchanged; no `vendor/agentic-web/`, runtime, Payer, or secret/environment files were modified. Exact coded fields remain the only Clinic action output and Appeals summary data; the untrusted peer guard, artifact pins, receipt validation, replay checks, and explicit human confirmation remain in effect. The Appeals agent cannot access the decision-recording action.
- Built and reviewed by: Junie (`gpt-6-luna`).

## Phase 6.3 — submission README and pre-public safety audit

- Date: 2026-12-28.
- Asked: Add the public YouTube demo link, put the three live origins at the top of the README, confirm MVP 0.3 / synthetic-data / FHIR-aligned / Apache 2.0 statements, run the pre-public safety audit and full root gates, then commit, push, and tag `phase-6.3` without moving earlier tags.
- Work: Added the exact 1:58 YouTube link and compact Clinic/Payer/Appeals links under the title. The README now explicitly states conformance to `cognizant-ai-labs/agentic-web` Worldwide Agentic Web MVP Profile 0.3, synthetic demo data, FHIR-aligned coded fields, Apache 2.0, and that PriorMesh is an independent demonstration.
- Key hygiene: Removed the checked-in local demo private signing JWK and its static public-key fixture. Payer signing now fails closed unless all signing configuration is provided. Local serving/conformance creates a new Ed25519 key pair in memory per run, serves only its public JWK, and gives the Clinic build its matching public-key hash; the private JWK is passed only to the local API server process. Payer, Clinic, and Appeals tests generate test keys in memory and restore prior environment values.
- Pre-push audit:
  - Tracked non-example environment-file command: output `0`.
  - Scanner over tracked and pending non-ignored files: no matches for prohibited certification wording, private JWK fields, common API-key patterns, PEM private-key markers, or literal signing-key assignments.
  - Root `LICENSE`: confirmed `Apache License`, Version 2.0.
  - README and app/docs copy reviewed: synthetic-data and independence statements are clear; no endorsement implication or prohibited business/incident claims were found.
  - The retired local demo key remains present in earlier public Git history; it was a separately disclosed demo key, not the production key. No previous commit or phase tag was rewritten.
- Verification:
  - `npm run lint`: PASS.
  - `npm run typecheck`: PASS in all four workspaces.
  - `npm test`: PASS; 84 tests across 9 files (Appeals 13, Clinic 20, Payer 20, consent-receipt 31).
  - `npm run build`: PASS; consent-receipt and all three Vite sites built.
  - `npm run conformance:local`: PASS; Clinic, Payer, and Appeals each returned `Result: PASS`; local payer API signed-receipt smoke and cross-origin denied Appeals handoff passed.
  - Local conformance used loopback HTTP; real Otari model acceptance was skipped because `CONFORMANCE_OTARI_API_KEY` was unset.
- Self-review: Compared the pending changes against `phase-6.2`; changes are limited to the requested README/log updates and the required removal of the source-tree fallback key, its tests, and local ephemeral-key harness. No production public key, policy rules, vendor files, copied runtime, UI, deployment, or earlier tag was changed. `git diff --check` passed.
- Built and reviewed by: Junie (`gpt-6-luna`).