import { useEffect } from "react";

export default function App() {
  useEffect(() => {
    const status = document.getElementById("assistant-status");
    const siteModuleUrl = new URL("/site.js", window.location.href).href;

    import(/* @vite-ignore */ siteModuleUrl)
      .then(({ bootAssistant }) => bootAssistant())
      .then(() => {
        if (status) {
          status.textContent = "Assistant ready. Add your own model key in AI model settings to chat.";
        }
      })
      .catch((error: unknown) => {
        if (status) {
          status.textContent = "The assistant could not load. You can still use this placeholder page.";
        }
        console.error("Assistant startup failed", error);
      });
  }, []);

  return (
    <main>
      <header>
        <p className="eyebrow">PriorMesh · Phase 0</p>
        <h1>Appeals / Utilisation Review Portal</h1>
        <p>Synthetic demo data only</p>
      </header>
      <section aria-labelledby="placeholder-title">
        <h2 id="placeholder-title">Phase 0 placeholder</h2>
        <p>This portal is a scaffold; evidence review and appeal decisions arrive in later phases.</p>
      </section>
      <section aria-labelledby="assistant-title">
        <h2 id="assistant-title">Ask the appeals review assistant</h2>
        <p id="assistant-status" role="status">Connecting the assistant… If this message stays, the assistant could not load. You can still use this page directly.</p>
        <div id="agent-app">
          <div data-ns-slot="header"></div>
          <div data-ns-slot="chat"></div>
          <div data-ns-slot="agents"></div>
          <div data-ns-slot="settings"></div>
        </div>
      </section>
    </main>
  );
}