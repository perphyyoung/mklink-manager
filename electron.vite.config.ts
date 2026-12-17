import { defineConfig } from "electron-vite";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";
import { resolve } from "node:path";
import type { Plugin } from "vite";

/** 生产 CSP 保持 connect-src 'self'；仅 dev server 放宽 HMR WebSocket，仍不允许 unsafe-eval */
function devCspPlugin(): Plugin {
  return {
    name: "mkl-dev-csp",
    transformIndexHtml(html, ctx) {
      if (!ctx.server) return html;
      return html.replace(
        "connect-src 'self'",
        "connect-src 'self' ws://localhost:* ws://127.0.0.1:*",
      );
    },
  };
}

export default defineConfig({
  main: {
    build: {
      externalizeDeps: true,
      rollupOptions: {
        input: resolve("electron/main.ts"),
      },
    },
  },
  preload: {
    build: {
      externalizeDeps: true,
      rollupOptions: {
        input: resolve("electron/preload.ts"),
      },
    },
  },
  renderer: {
    root: "src",
    build: {
      rollupOptions: {
        input: resolve("src/index.html"),
      },
    },
    plugins: [vue(), tailwindcss(), devCspPlugin()],
  },
});
