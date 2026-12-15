import { app } from "electron";
import ElectronLogger from "electron-log";
import { join } from "node:path";

/**
 * dev 判定：electron-vite 注入 dev server 地址，或直接以 electron.exe <appPath> 启动。
 * 提权重启后自定义环境变量会丢失，必须靠 process.defaultApp 兜底。
 */
export function isDevRuntime(): boolean {
  return process.defaultApp === true || Boolean(process.env["ELECTRON_RENDERER_URL"]);
}

/**
 * dev 与 e2e 写项目根 mkl.log，便于直接查看；
 * release 写 userData，避免安装目录不可写。
 */
function logFilePath(): string {
  if (process.env["E2E"] === "1" || isDevRuntime()) {
    return join(app.getAppPath(), "mkl.log");
  }
  return join(app.getPath("userData"), "mkl.log");
}

const isE2E = process.env["E2E"] === "1";

ElectronLogger.transports.file.resolvePathFn = logFilePath;
ElectronLogger.transports.file.level = isE2E ? "debug" : "info";
ElectronLogger.transports.console.level = isE2E ? false : "warn";

export const log = ElectronLogger;
export const logPath = logFilePath();
