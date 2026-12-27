import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const page = (name: string) => fileURLToPath(new URL(name, import.meta.url));

export default defineConfig({
  build: {
    // Three.js alone is over the default warning limit.
    chunkSizeWarningLimit: 900,
    rolldownOptions: { input: [page("index.html"), page("pilot.html")] },
  },
});
