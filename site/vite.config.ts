import { resolve } from "node:path";
import tailwind from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const page = (path: string): string => resolve(import.meta.dirname, path);

// Four pages: the story, the guide for judges, the proof, and the morning report. All are written out as plain
// HTML by prerender.mjs, so every word is there without JavaScript.
export default defineConfig({
  plugins: [react(), tailwind()],
  resolve: { alias: { "@": page("src") } },
  input: { story: page("index.html"), morning: page("morning/index.html"), judges: page("judges/index.html"), proof: page("proof/index.html") },
  build: { target: "es2022", assetsInlineLimit: 0 },
});
