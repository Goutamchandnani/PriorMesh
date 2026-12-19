export function registerActions(actions) {
  actions.register({
    name: "get_site_status",
    description: "Read the public Phase 0 status of the appeals review portal. Changes nothing.",
    effect: "read",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    execute: () => ({
      ok: true,
      site: "appeals",
      phase: 0,
      note: "Synthetic demo data only.",
    }),
  });
}