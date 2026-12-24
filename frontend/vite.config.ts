import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// 백엔드를 다른 포트에서 켰으면 FIGURE_DB_API로 알려 준다
const backend = process.env.FIGURE_DB_API || "http://127.0.0.1:8000";

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/api": backend,
      "/media": backend,
    },
  },
});
