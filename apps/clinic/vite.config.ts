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
        clinicActions: fileURLToPath(new URL("./src/clinic-actions-entry.ts", import.meta.url)),
      },
      output: {
        entryFileNames: (chunk) => chunk.name === "clinicActions" ? "clinic-actions.js" : "assets/[name]-[hash].js",
      },
    },
  },
});