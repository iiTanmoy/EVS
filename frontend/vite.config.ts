import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/auth": "http://localhost:4000",
      "/vote": "http://localhost:4000",
      "/admin": "http://localhost:4000",
      "/verify": "http://localhost:4000",
      "/public": "http://localhost:4000",
      "/ws": { target: "http://localhost:4000", ws: true },
    },
  },
});
