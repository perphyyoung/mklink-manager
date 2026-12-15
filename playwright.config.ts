import process from "node:process";
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  /* 单条用例上限 15s：用例会多次重启 PowerShell 子进程做真实链接校验/创建/删除，已实测 10s 不足；断言与其他显式等待默认 5s */
  timeout: 15_000,
  expect: { timeout: 5_000 },
  forbidOnly: !!process.env.CI,
  /* retry 对 electron 用例没有正面作用（失败都是确定性失败），取消 */
  retries: 0,
  workers: process.env.CI ? 2 : 4,
  fullyParallel: false,
  reporter: "list",
  use: { trace: "retain-on-failure", screenshot: "only-on-failure" },
});
