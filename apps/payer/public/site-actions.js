export function registerActions(actions) {
  actions.register({
    name: "get_site_status",
    description: "Read the public Phase 0 status of the payer portal. Changes nothing.",
    effect: "read",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    execute: () => ({
      ok: true,
      site: "payer",
      phase: 0,
      note: "Synthetic demo data only.",
    }),
  });
}