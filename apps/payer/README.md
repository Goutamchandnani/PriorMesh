# Payer / Healthcare Trust Portal

This site demonstrates a synthetic prior-authorisation flow. The private procedure, diagnosis, plan-tier, and tariff rules are evaluated only in the server-side functions under `api/`; the browser receives a decision summary and a signed receipt, not the rule table.

## Local API and demo key

Run `npm run serve:local` from the repository root to build and serve all three local sites. The payer's `/api/requirements` and `/api/decide` routes dispatch to the same handlers used by Vercel. `npm run conformance:local` builds the sites and runs the upstream Stage 1 checker.

The local server creates a fresh Ed25519 demo key pair in process memory for each run, serves only its public key at `/payer-public-key.json`, and never writes the private key to disk. The API fails closed unless `PAYER_SIGNING_KEY_JWK`, `PAYER_SIGNING_KEY_ID`, and `PAYER_ISSUER_ORIGIN` are configured; production values belong in the hosting provider's environment settings.

The configured production key must match the public JWK in `public/payer-public-key.json` (including `kid`, `issuer`, and `x`). Set `PAYER_ALLOWED_ORIGINS` to the exact comma-separated Clinic and Appeals origins; business API routes do not use wildcard CORS. Never put signing keys or visitor BYOK credentials in frontend code, URLs, request bodies, or public agent files.

All inputs and presets are synthetic coded fields. The public requirements endpoint reports minimum field names only; the decision endpoint rejects unexpected fields instead of storing or echoing them.