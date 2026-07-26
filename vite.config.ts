import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "./",
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    // Dedicated port so E:\04. Prompt (often 5173) does not steal this app's UI.
    port: 5282,
    strictPort: true,
  },
  build: {
    outDir: "dist",
  },
});
