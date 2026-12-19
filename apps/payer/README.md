# Payer / Healthcare Trust Portal

This site demonstrates a synthetic prior-authorisation flow. The private procedure, diagnosis, plan-tier, and tariff rules are evaluated only in the server-side functions under `api/`; the browser receives a decision summary and a signed receipt, not the rule table.

## Local API and demo key

Run `npm run serve:local` from the repository root to build and serve all three local sites. The payer's `/api/requirements` and `/api/decide` routes dispatch to the same handlers used by Vercel. `npm run conformance:local` builds the sites and runs the upstream Stage 1 checker.

For offline development only, `api/_keys.ts` uses a publicly disclosed synthetic demo signing key when `PAYER_SIGNING_KEY_JWK` is unset and `NODE_ENV` is not `production`. The fallback private JWK is isolated in `api/_dev-key.ts`; it is not included in the browser bundle or public assets and is not a secret or production trust anchor. Production fails closed unless `PAYER_SIGNING_KEY_JWK`, `PAYER_SIGNING_KEY_ID`, and `PAYER_ISSUER_ORIGIN` are configured.

The configured production key must match the public JWK in `public/payer-public-key.json` (including `kid`, `issuer`, and `x`). Set `PAYER_ALLOWED_ORIGINS` to the exact comma-separated Clinic and Appeals origins; business API routes do not use wildcard CORS. Never put signing keys or visitor BYOK credentials in frontend code, URLs, request bodies, or public agent files.

All inputs and presets are synthetic coded fields. The public requirements endpoint reports minimum field names only; the decision endpoint rejects unexpected fields instead of storing or echoing them.