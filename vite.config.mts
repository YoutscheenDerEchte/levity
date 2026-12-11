// Baut die beiden Webview-Oberflächen (Sidebar, Chat, Agenten-Karte) mit festen Dateinamen,
// damit der Extension-Host sie ohne Manifest einbinden kann.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  base: "./",
  build: {
    outDir: "dist/webview",
    emptyOutDir: true,
    sourcemap: true,
    cssCodeSplit: true,
    rollupOptions: {
      input: {
        sidebar: "webview/sidebar/main.tsx",
        chat: "webview/chat/main.tsx",
        agents: "webview/agents/main.tsx",
        catalog: "webview/catalog/main.tsx",
        studio: "webview/studio/main.tsx",
        project: "webview/project/main.tsx",
      },
      output: {
        entryFileNames: "[name].js",
        chunkFileNames: "chunks/[name].js",
        assetFileNames: "[name][extname]",
      },
    },
  },
});
