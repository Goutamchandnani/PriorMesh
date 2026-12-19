# Upstream pin

- Repository: https://github.com/cognizant-ai-labs/agentic-web
- Commit: `588a6b150af31d513a3a8df1be2349d51eabeb58`
- Commit date: 2026-12-19 (12:17:32 -08:00)
- Copied on: 2026-12-19
- Copied paths:
  - `skills/agentify-website/runtime/` → `runtime/`
  - `conformance/` → `conformance/`
  - `skills/agentify-website/references/bundle_and_hosting.md` → `references/bundle_and_hosting.md`
  - `skills/agentify-website/references/linking.md` → `references/linking.md`
  - `skills/agentify-website/references/site_actions.md` → `references/site_actions.md`
  - `skills/agentify-website/references/network_design.md` → `references/network_design.md`
  - `LICENSE` → `LICENSE`

For the unchanged conformance checker, `skills/agentify-website/runtime/` is a compatibility symlink to `../../runtime/`; the checker imports runtime modules through that upstream-relative path.

The MVP spec, runtime, listed references, conformance checker, and worked example were compared with the facts pinned in the project brief at `b33d11b`; no changes were found in those paths. The current upstream commit is newer and includes other upstream work.