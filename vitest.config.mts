import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    /* 单元测试跑 src 与主进程可单测模块（db）；e2e 由 Playwright 单独执行 */
    include: ["src/**/*.test.ts", "electron/**/*.test.ts"],
  },
});
