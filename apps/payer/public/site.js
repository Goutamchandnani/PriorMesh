let bootPromise;

export function bootAssistant() {
  if (!bootPromise) {
    const siteBase = new URL("./", import.meta.url).href;
    bootPromise = import("./runtime/index.js").then(({ boot }) =>
      boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      }),
    );
  }

  return bootPromise;
}