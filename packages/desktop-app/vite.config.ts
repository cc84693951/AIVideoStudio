import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const APP_DIR = path.dirname(fileURLToPath(import.meta.url));
const PACKAGES_DIR = path.resolve(APP_DIR, "..");

export default defineConfig({
  root: APP_DIR,
  plugins: [react()],
  clearScreen: false,
  resolve: {
    alias: {
      "@platform/contracts": path.join(PACKAGES_DIR, "contracts/src/index.ts"),
      "@platform/core-ab-matrix": path.join(PACKAGES_DIR, "core-ab-matrix/src/index.ts"),
      "@platform/core-renderer/motion": path.join(PACKAGES_DIR, "core-renderer/src/motion-math.ts"),
      "@platform/core-renderer": path.join(PACKAGES_DIR, "core-renderer/src/index.ts"),
      "@platform/engine-commerce": path.join(PACKAGES_DIR, "engine-commerce/src/index.ts"),
      "@platform/engine-topic": path.join(PACKAGES_DIR, "engine-topic/src/index.ts"),
    },
  },
  build: {
    outDir: path.join(APP_DIR, "dist"),
    emptyOutDir: true,
  },
  server: {
    port: 1420,
    strictPort: true,
    host: "127.0.0.1",
  },
});
