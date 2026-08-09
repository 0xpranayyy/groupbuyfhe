import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // @cofhe/sdk offloads ZK proof generation to a Web Worker; that worker bundle is
  // code-split, which Vite's default IIFE worker format can't support.
  worker: { format: "es" },
  define: {
    global: "globalThis",
  },
});
