/* oxlint-disable no-empty-pattern */
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { test as base, expect, type ElectronApplication, type Page } from "@playwright/test";
import { launchApp, makeWorkdir } from "./e2e-helper";
import { log } from "./e2e-logger";

export interface AppSlot {
  app: ElectronApplication;
  page: Page;
  /** 本次实例的临时根目录，随实例一起销毁 */
  base: string;
  appData: string;
  /** 关掉当前实例、用同一数据目录重启，用于验证启动回填与持久化 */
  relaunch(): Promise<void>;
}

interface AppPool {
  acquire(file: string): Promise<AppSlot>;
  /** 用例失败后丢弃实例：脏状态不能带进下一个用例 */
  discard(file: string): Promise<void>;
}

/** Electron 调试器断开是正常关闭噪声，不按错误记录 */
const MAIN_NOISE = ["Debugger ending on ws://", "For help, see: https://nodejs.org/learn"];

function isNoise(line: string): boolean {
  return MAIN_NOISE.some((keyword) => line.includes(keyword));
}

/** 收集同一页面的事件，避免同文件多个用例重复绑定 */
const boundPages = new WeakSet<Page>();

/** 主进程输出与页面错误统一进 e2e 日志 */
function bindDiagnostics(app: ElectronApplication): void {
  app
    .process()
    .stdout?.on("data", (chunk: Buffer) => log.info(`[main] ${chunk.toString().trimEnd()}`));
  app.process().stderr?.on("data", (chunk: Buffer) => {
    const text = chunk.toString().trimEnd();
    if (isNoise(text)) return;
    log.error(`[main] ${text}`);
  });
}

function bindPageDiagnostics(page: Page): void {
  if (boundPages.has(page)) return;
  boundPages.add(page);
  page.on("console", (message) => {
    const write = message.type() === "error" ? log.error : log.info;
    write(`[renderer ${message.type()}] ${message.text()}`);
  });
  page.on("pageerror", (error) => log.error(`[renderer pageerror] ${error.message}`));
  page.on("crash", () => log.error("[renderer crash] 页面崩溃"));
}

async function dispose(slot: AppSlot): Promise<void> {
  await slot.app.close().catch(() => undefined);
  await rm(slot.base, { recursive: true, force: true }).catch(() => undefined);
}

async function createSlot(workerIndex: number, seq: number): Promise<AppSlot> {
  const workdir = await makeWorkdir(`mkl-w${workerIndex}-${seq}-`);
  const appData = join(workdir, "appdata");
  await mkdir(appData, { recursive: true });
  const { app, page } = await launchApp(appData);
  bindDiagnostics(app);
  bindPageDiagnostics(page);

  const slot: AppSlot = {
    app,
    page,
    base: workdir,
    appData,
    async relaunch() {
      await this.app.close().catch(() => undefined);
      const next = await launchApp(this.appData);
      bindDiagnostics(next.app);
      bindPageDiagnostics(next.page);
      this.app = next.app;
      this.page = next.page;
      log.info(`[e2e] relaunch 完成 closed=${this.page.isClosed()} url=${this.page.url()}`);
    },
  };
  return slot;
}

/**
 * Playwright 没有 file scope fixture，worker 会顺序跑多个 spec 文件。
 * 这里在 worker 级维护实例池，按 testInfo.file 切换：换文件才关旧起新。
 */
export const test = base.extend<{ slot: AppSlot }, { appPool: AppPool }>({
  appPool: [
    async ({}, use, workerInfo) => {
      let seq = 0;
      const state: { current: { file: string; slot: AppSlot } | null } = { current: null };

      await use({
        async acquire(file) {
          if (state.current?.file === file) return state.current.slot;
          if (state.current) await dispose(state.current.slot);
          const slot = await createSlot(workerInfo.workerIndex, seq);
          seq += 1;
          state.current = { file, slot };
          return slot;
        },
        async discard(file) {
          if (state.current?.file !== file) return;
          await dispose(state.current.slot);
          state.current = null;
        },
      });

      if (state.current) await dispose(state.current.slot);
    },
    { scope: "worker" },
  ],

  slot: [
    async ({ appPool }, use, testInfo) => {
      await use(await appPool.acquire(testInfo.file));
      /* 失败用例的状态不可信：丢弃实例，下一个用例 acquire 时重建干净实例 */
      if (testInfo.status !== "passed" && testInfo.status !== "skipped") {
        await appPool.discard(testInfo.file);
      }
    },
    /* 启动耗时不计入用例自身的 timeout */
    { scope: "test", timeout: 15_000 },
  ],
});

/* 用例标题与结果进日志：多 worker 交错时能按用例切段 */
test.beforeEach(({}, testInfo) => {
  log.info(`[e2e w${testInfo.workerIndex}] ▶ ${testInfo.titlePath.slice(1).join(" › ")}`);
});

test.afterEach(({}, testInfo) => {
  const name = testInfo.titlePath.slice(1).join(" › ");
  const ms = testInfo.duration;
  if (testInfo.status === "passed") {
    log.info(`[e2e w${testInfo.workerIndex}] ✓ 通过 ${ms}ms ${name}`);
    return;
  }
  log.error(`[e2e w${testInfo.workerIndex}] ✗ ${testInfo.status} ${ms}ms ${name}`);
});

export { expect };
