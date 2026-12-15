import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  _electron as electron,
  expect,
  type ElectronApplication,
  type Page,
} from "@playwright/test";

/** 复制当前环境变量，并剔除会让应用走 dev 模式的变量 */
export function e2eEnv(extra: Record<string, string> = {}): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value === "string") env[key] = value;
  }
  delete env["ELECTRON_RENDERER_URL"];
  return { ...env, ...extra };
}

/** 建一次性工作目录，由调用方负责清理 */
export function makeWorkdir(prefix: string): Promise<string> {
  return mkdtemp(join(tmpdir(), prefix));
}

export interface LaunchedApp {
  app: ElectronApplication;
  page: Page;
}

/**
 * 启动应用。args 必须是 "."：
 * 传 out/main/main.js 会让 app.getAppPath() 指向 out/main，preload 路径拼错。
 */
export async function launchApp(
  appData: string,
  extraEnv: Record<string, string> = {},
): Promise<LaunchedApp> {
  const app = await electron.launch({
    args: ["."],
    env: e2eEnv({ E2E: "1", MKL_DATA_DIR: appData, ...extraEnv }),
  });
  const page = await app.firstWindow();
  await page.waitForLoadState("domcontentloaded");
  return { app, page };
}

/** 通过主界面「添加链接」对话框创建一条链接，并等待对话框关闭 */
export async function createLinkInUi(
  page: Page,
  sourcePath: string,
  parentDir: string,
  linkName: string,
): Promise<void> {
  await page.getByRole("button", { name: "添加链接", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "添加链接", exact: true });
  await dialog.getByLabel("Source 路径", { exact: true }).fill(sourcePath);
  await dialog.getByLabel("Target 父文件夹", { exact: true }).fill(parentDir);
  await dialog.getByLabel("链接名称", { exact: true }).fill(linkName);
  await dialog.getByRole("button", { name: "创建", exact: true }).click();
  await expect(dialog).toHaveCount(0);
}
