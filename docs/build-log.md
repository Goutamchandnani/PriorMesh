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