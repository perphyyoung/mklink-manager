import { join } from "node:path";
import log from "electron-log";

/**
 * e2e 与主进程共用项目根的 mkl.log：
 * 一次运行里「测试做了什么 → 应用响应了什么」写在同一份文件，便于对照排查。
 */
log.transports.file.resolvePathFn = () => join(process.cwd(), "mkl.log");
log.transports.file.level = "debug";
/* 终端只保留 Playwright 结果；主进程 / 渲染进程诊断完整写入 mkl.log */
log.transports.console.level = false;

export { log };
