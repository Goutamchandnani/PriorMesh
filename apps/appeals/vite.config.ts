import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  base: "/",
  plugins: [react()],
  build: {
    rollupOptions: {
      preserveEntrySignatures: "strict",
      input: {
        index: fileURLToPath(new URL("./index.html", import.meta.url)),
        appealsActions: fileURLToPath(new URL("./src/appeals-actions-entry.ts", import.meta.url)),
      },
      output: {
        entryFileNames: (chunk) => chunk.name === "appealsActions" ? "appeals-actions.js" : "assets/[name]-[hash].js",
      },
    },
  },
});