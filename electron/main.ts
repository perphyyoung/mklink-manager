import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, shell } from "electron";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDevRuntime, log, logPath } from "./logger";
import { openDatabase, type DbStore, type NewLinkInput } from "./db";
import {
  checkCreate,
  checkUpdate,
  createLink,
  deleteLink as deleteLinkInOs,
  elevate,
  getIsAdmin,
  inspectLinks,
  updateLink as updateLinkInOs,
  type InspectItemResult,
} from "./link-ops";
import { dataDirArg, dataDirFromArgs, quoteArg } from "../src/lib/launch-args";
import {
  buildExportPayload,
  parseTransferFile,
  serializeTransferFile,
  sourcesEquivalent,
} from "../src/lib/transfer";
import { linkStateText } from "../src/lib/state";
import type {
  AppInfo,
  CreateCheckResult,
  CreateInput,
  DeleteResult,
  ExportLinksResult,
  ImportLinksResult,
  LinkKindChoice,
  LinkRecord,
  LinkStateCode,
  LinkView,
  PickMode,
  UpdateInput,
} from "../src/lib/types";

const isDefaultApp = process.defaultApp === true;
const devRuntime = isDevRuntime();
/** dev server 地址：只认 electron-vite 注入的环境变量；提权后丢失时不追加重定向（dev server 会随旧实例退出） */
const devUrl = process.env["ELECTRON_RENDERER_URL"];
/** 数据目录覆盖：环境变量优先，其次提权重启转发的命令行参数 */
const dataDirOverride = process.env["MKL_DATA_DIR"] || dataDirFromArgs(process.argv);
const isE2E = process.env["E2E"] === "1";

const LOG_LEVELS = new Set(["error", "warn", "info", "debug"]);
const KIND_CHOICES = new Set<LinkKindChoice>(["auto", "Junction", "SymbolicLink"]);
const PICK_MODES = new Set<PickMode>(["sourceDir", "sourceFile", "targetParent"]);

/** dev 写项目根 mkl-data；e2e / 提权转发通过数据目录覆盖；release 用 userData */
function dataRoot(): string {
  if (dataDirOverride) return dataDirOverride;
  return devRuntime ? join(app.getAppPath(), "mkl-data") : app.getPath("userData");
}

/* localStorage 等 Chromium 数据跟着应用数据目录走：e2e 与 dev 都不污染真实用户配置 */
if (dataDirOverride || devRuntime) {
  mkdirSync(dataRoot(), { recursive: true });
  app.setPath("userData", dataRoot());
}

function dbPath(): string {
  return join(dataRoot(), "mkl.db");
}

let store: DbStore | null = null;
let startupWarning: string | null = null;
let isAdmin: boolean | null = null;
let mainWindow: BrowserWindow | null = null;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function requireStore(): DbStore {
  if (!store) throw new Error("数据库尚未初始化。");
  return store;
}

function assertString(value: unknown, field: string, maxLength = 4096): string {
  if (typeof value !== "string" || value.length > maxLength) throw new Error(`无效的 ${field}。`);
  return value;
}

function assertIdInput(value: unknown): number {
  if (value === null || typeof value !== "object") throw new Error("无效的记录 ID。");
  const id = (value as { id?: unknown }).id;
  if (typeof id !== "number" || !Number.isInteger(id) || id <= 0) {
    throw new Error("无效的记录 ID。");
  }
  return id;
}

function assertCreateInput(value: unknown): CreateInput {
  if (value === null || typeof value !== "object") throw new Error("无效的创建参数。");
  const record = value as Record<string, unknown>;
  const sourcePath = assertString(record.sourcePath, "Source 路径");
  const targetPath = assertString(record.targetPath, "Target 路径");
  const kind = record.kind;
  if (typeof kind !== "string" || !KIND_CHOICES.has(kind as LinkKindChoice)) {
    throw new Error("无效的链接类型。");
  }
  return { sourcePath, targetPath, kind: kind as LinkKindChoice };
}

function assertUpdateInput(value: unknown): UpdateInput {
  if (value === null || typeof value !== "object") throw new Error("无效的编辑参数。");
  return { id: assertIdInput(value), ...assertCreateInput(value) };
}

function buildView(record: LinkRecord, result: InspectItemResult | undefined): LinkView {
  const state: LinkStateCode = result?.code ?? "BadLink";
  return {
    ...record,
    state,
    stateText: linkStateText(state),
    message: result?.message ?? "无法读取链接状态。",
    actualTarget: result?.actualTarget ?? "",
  };
}

function padTwo(value: number): string {
  return String(value).padStart(2, "0");
}

function formatLocalTime(date: Date): string {
  return `${date.getFullYear()}-${padTwo(date.getMonth() + 1)}-${padTwo(date.getDate())} ${padTwo(
    date.getHours(),
  )}:${padTwo(date.getMinutes())}:${padTwo(date.getSeconds())}`;
}

function formatFileStamp(date: Date): string {
  return `${date.getFullYear()}${padTwo(date.getMonth() + 1)}${padTwo(date.getDate())}-${padTwo(
    date.getHours(),
  )}${padTwo(date.getMinutes())}${padTwo(date.getSeconds())}`;
}

const MAX_WARNING_DETAILS = 20;

function summarizeWarnings(details: string[]): string[] {
  if (details.length <= MAX_WARNING_DETAILS) return details;
  return [
    ...details.slice(0, MAX_WARNING_DETAILS),
    `另有 ${details.length - MAX_WARNING_DETAILS} 条未列出`,
  ];
}

function handleIpc(
  channel: string,
  handler: (...args: unknown[]) => Promise<unknown> | unknown,
): void {
  ipcMain.handle(channel, async (_event, ...args: unknown[]) => {
    try {
      return await handler(...args);
    } catch (error) {
      log.error(`[ipc ${channel}] ${errorMessage(error)}`);
      throw error;
    }
  });
}

handleIpc("app:info", async (): Promise<AppInfo> => {
  if (isAdmin === null) {
    try {
      isAdmin = await getIsAdmin();
    } catch (error) {
      log.warn(`[link-ops] 检测管理员状态失败：${errorMessage(error)}`);
      isAdmin = false;
    }
  }
  return {
    isAdmin,
    dataDir: dataRoot(),
    dbPath: dbPath(),
    logPath,
    version: app.getVersion(),
    startupWarning,
  };
});

handleIpc("links:refresh", async (): Promise<LinkView[]> => {
  const records = requireStore().listLinks();
  const payload = await inspectLinks(
    records.map(({ id, sourcePath, targetPath }) => ({ id, sourcePath, targetPath })),
  );
  isAdmin = payload.isAdmin;
  const resultById = new Map(payload.results.map((item) => [item.id, item]));
  const views = records.map((record) => buildView(record, resultById.get(record.id)));
  log.debug(
    `[links] refresh records=${views.length} ok=${views.filter((view) => view.state === "Ok").length} admin=${payload.isAdmin}`,
  );
  return views;
});

handleIpc("links:checkCreate", async (value: unknown): Promise<CreateCheckResult> => {
  const input = assertCreateInput(value);
  return checkCreate(input);
});

handleIpc("links:create", async (value: unknown): Promise<LinkView> => {
  const input = assertCreateInput(value);
  const precheck = await checkCreate(input);
  if (!precheck.ok) throw new Error(precheck.errors.join("\n"));

  const created = await createLink(input);
  let stored: LinkRecord;
  try {
    stored = requireStore().insertLink({
      sourcePath: created.sourcePath,
      targetPath: created.targetPath,
      type: created.type,
      linkKind: created.linkKind,
      createTime: created.createTime,
    } satisfies NewLinkInput);
  } catch (error) {
    throw new Error(`链接已创建，但记录保存失败：${errorMessage(error)}`, { cause: error });
  }
  return {
    ...stored,
    state: created.state,
    stateText: linkStateText(created.state),
    message: created.message,
    actualTarget: created.actualTarget,
  };
});

handleIpc("links:checkUpdate", async (value: unknown): Promise<CreateCheckResult> => {
  const input = assertUpdateInput(value);
  const existing = requireStore().getLink(input.id);
  if (!existing) throw new Error("记录不存在。");
  return checkUpdate({
    sourcePath: input.sourcePath,
    targetPath: input.targetPath,
    kind: input.kind,
    oldTargetPath: existing.targetPath,
  });
});

handleIpc("links:update", async (value: unknown): Promise<LinkView> => {
  const input = assertUpdateInput(value);
  const db = requireStore();
  const existing = db.getLink(input.id);
  if (!existing) throw new Error("记录不存在。");
  const precheck = await checkUpdate({
    sourcePath: input.sourcePath,
    targetPath: input.targetPath,
    kind: input.kind,
    oldTargetPath: existing.targetPath,
  });
  if (!precheck.ok) throw new Error(precheck.errors.join("\n"));
  const newSource = precheck.sourcePath;
  const newTarget = precheck.targetPath;
  const newKind = precheck.resolvedKind;
  const newType = precheck.sourceType;
  if (!newSource || !newTarget || !newKind || !newType) {
    throw new Error("无法解析编辑后的链接信息。");
  }
  const conflict = db.getLinkByTarget(newTarget);
  if (conflict && conflict.id !== existing.id) {
    throw new Error(`该 Target 已有记录：${newTarget}`);
  }
  const sameTarget = newTarget.toLowerCase() === existing.targetPath.toLowerCase();
  if (
    sameTarget &&
    sourcesEquivalent(existing.sourcePath, newSource) &&
    existing.linkKind === newKind &&
    existing.type === newType
  ) {
    const payload = await inspectLinks([
      { id: existing.id, sourcePath: existing.sourcePath, targetPath: existing.targetPath },
    ]);
    isAdmin = payload.isAdmin;
    return buildView(
      existing,
      payload.results.find((item) => item.id === existing.id),
    );
  }

  const updated = await updateLinkInOs({
    sourcePath: input.sourcePath,
    targetPath: input.targetPath,
    kind: input.kind,
    oldTargetPath: existing.targetPath,
    oldSourcePath: existing.sourcePath,
    oldKind: existing.linkKind,
  });
  let stored: LinkRecord;
  try {
    stored = db.updateLink(existing.id, {
      sourcePath: updated.sourcePath,
      targetPath: updated.targetPath,
      type: updated.type,
      linkKind: updated.linkKind,
    });
  } catch (error) {
    try {
      await updateLinkInOs({
        sourcePath: existing.sourcePath,
        targetPath: existing.targetPath,
        kind: existing.linkKind,
        oldTargetPath: updated.targetPath,
        oldSourcePath: updated.sourcePath,
        oldKind: updated.linkKind,
      });
    } catch (rollbackError) {
      log.error(`[links] update rollback failed id=${existing.id}：${errorMessage(rollbackError)}`);
    }
    throw new Error(`链接已更新，但记录保存失败：${errorMessage(error)}`, { cause: error });
  }
  log.info(
    `[links] update id=${existing.id} oldTarget=${existing.targetPath} newTarget=${stored.targetPath} source=${stored.sourcePath} kind=${stored.linkKind}`,
  );
  return {
    ...stored,
    state: updated.state,
    stateText: linkStateText(updated.state),
    message: updated.message,
    actualTarget: updated.actualTarget,
  };
});

handleIpc("links:delete", async (value: unknown): Promise<DeleteResult> => {
  const id = assertIdInput(value);
  const db = requireStore();
  const record = db.getLink(id);
  if (!record) throw new Error("记录不存在。");
  const action = await deleteLinkInOs(record.targetPath);
  db.deleteLink(id);
  log.info(`[links] delete id=${id} removed=${action} target=${record.targetPath}`);
  return { removed: action === "missing" ? "record" : "link" };
});

handleIpc("links:open", async (value: unknown): Promise<void> => {
  const id = assertIdInput(value);
  const record = requireStore().getLink(id);
  if (!record) throw new Error("记录不存在。");
  const error = await shell.openPath(record.targetPath);
  if (error) throw new Error(error);
});

handleIpc("links:open-source", async (value: unknown): Promise<void> => {
  const id = assertIdInput(value);
  const record = requireStore().getLink(id);
  if (!record) throw new Error("记录不存在。");
  const sourcePath = record.sourcePath.trim();
  if (sourcePath === "") throw new Error("该记录没有记录 Source 路径，无法打开。");
  const error = await shell.openPath(sourcePath);
  if (error) throw new Error(error);
});

handleIpc("clipboard:write", (text: unknown): void => {
  const value = assertString(text, "剪贴板内容", 10_000);
  clipboard.writeText(value);
});

handleIpc("dialog:pick", async (modeValue: unknown): Promise<string | null> => {
  if (typeof modeValue !== "string" || !PICK_MODES.has(modeValue as PickMode)) {
    throw new Error("无效的选择类型。");
  }
  const mode = modeValue as PickMode;
  const title =
    mode === "sourceDir"
      ? "选择 Source 文件夹"
      : mode === "sourceFile"
        ? "选择 Source 文件"
        : "选择 Target 父文件夹";
  const options = {
    title,
    properties: [mode === "sourceFile" ? "openFile" : "openDirectory"] as Array<
      "openFile" | "openDirectory"
    >,
  };
  const result = mainWindow
    ? await dialog.showOpenDialog(mainWindow, options)
    : await dialog.showOpenDialog(options);
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0] ?? null;
});

handleIpc("links:export", async (): Promise<ExportLinksResult> => {
  let filePath: string | null = null;
  const direct = isE2E ? process.env["MKL_EXPORT_FILE"] : undefined;
  if (direct) {
    filePath = direct;
  } else {
    const options = {
      title: "导出链接记录",
      defaultPath: join(
        app.getPath("documents"),
        `mklink-manager-links-${formatFileStamp(new Date())}.json`,
      ),
      filters: [{ name: "JSON 文件", extensions: ["json"] }],
    };
    const result = mainWindow
      ? await dialog.showSaveDialog(mainWindow, options)
      : await dialog.showSaveDialog(options);
    if (result.canceled || !result.filePath) return { cancelled: true };
    filePath = result.filePath;
  }
  if (!filePath) return { cancelled: true };

  const records = requireStore().listLinks();
  const payload = buildExportPayload(records, formatLocalTime(new Date()));
  try {
    writeFileSync(filePath, serializeTransferFile(payload), "utf8");
  } catch (error) {
    throw new Error(`写入导出文件失败：${errorMessage(error)}`, { cause: error });
  }
  log.info(`[transfer] export file=${filePath} count=${records.length}`);
  return { exported: records.length, path: filePath };
});

handleIpc("links:import", async (): Promise<ImportLinksResult> => {
  let filePath: string | null = null;
  const direct = isE2E ? process.env["MKL_IMPORT_FILE"] : undefined;
  if (direct) {
    filePath = direct;
  } else {
    const options = {
      title: "选择要导入的链接记录 JSON",
      properties: ["openFile"] as Array<"openFile">,
      filters: [{ name: "JSON 文件", extensions: ["json"] }],
    };
    const result = mainWindow
      ? await dialog.showOpenDialog(mainWindow, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return { cancelled: true };
    filePath = result.filePaths[0] ?? null;
  }
  if (!filePath) return { cancelled: true };

  let text: string;
  try {
    text = readFileSync(filePath, "utf8");
  } catch (error) {
    throw new Error(`读取导入文件失败：${errorMessage(error)}`, { cause: error });
  }

  const parsed = parseTransferFile(text);
  const now = formatLocalTime(new Date());
  const records: NewLinkInput[] = parsed.entries.map((entry) => ({
    sourcePath: entry.sourcePath,
    targetPath: entry.targetPath,
    type: entry.type,
    linkKind: entry.linkKind,
    createTime: entry.createTime || now,
  }));
  const merged = requireStore().mergeLinks(records);
  const warnings = [
    ...parsed.warnings,
    ...summarizeWarnings(
      merged.conflictDetails.map((detail) => `冲突（保留本地记录）：\n${detail}`),
    ),
  ];
  log.info(
    `[transfer] import file=${filePath} added=${merged.added} updated=${merged.updated} unchanged=${merged.unchanged} conflicts=${merged.conflicts} invalid=${parsed.invalid}`,
  );
  return {
    added: merged.added,
    updated: merged.updated,
    unchanged: merged.unchanged,
    conflicts: merged.conflicts,
    invalid: parsed.invalid,
    warnings,
  };
});

handleIpc("app:elevate", async (): Promise<void> => {
  if (isE2E) throw new Error("测试环境不支持以管理员身份重启。");
  const parts: string[] = [];
  if (isDefaultApp) parts.push(quoteArg(app.getAppPath()));
  parts.push(dataDirArg(dataRoot()));
  await elevate(process.execPath, parts.join(" "));
  setTimeout(() => app.quit(), 100);
});

handleIpc("log:renderer", (level: unknown, message: unknown): void => {
  if (typeof level !== "string" || !LOG_LEVELS.has(level)) throw new Error("无效日志级别");
  if (typeof message !== "string") throw new Error("无效日志内容");
  log[level as "error" | "warn" | "info" | "debug"](`[renderer] ${message}`);
});

function appIconPath(): string {
  return devRuntime
    ? join(app.getAppPath(), "resources/icon.png")
    : join(process.resourcesPath, "icon.png");
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1600,
    height: 600,
    minWidth: 1000,
    minHeight: 600,
    title: "符号链接管理器 — Mklink Manager",
    icon: appIconPath(),
    backgroundColor: "#0b0d12",
    webPreferences: {
      preload: join(app.getAppPath(), "out/preload/preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  mainWindow = win;

  Menu.setApplicationMenu(null);

  if (devUrl) {
    void win.loadURL(devUrl);
  } else {
    void win.loadFile(join(app.getAppPath(), "out/renderer/index.html"));
  }

  win.webContents.on("preload-error", (_event, preloadPath, error) => {
    log.error(`[preload] ${preloadPath} ${error.message}`);
  });
  win.webContents.on("render-process-gone", (_event, details) => {
    log.error(`[renderer gone] reason=${details.reason} exitCode=${details.exitCode}`);
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: "deny" };
  });
  win.on("closed", () => {
    if (mainWindow === win) mainWindow = null;
  });
}

app.whenReady().then(() => {
  log.info(
    `[start] electron=${process.versions.electron} node=${process.versions.node} ` +
      `data=${dataRoot()} db=${dbPath()} log=${logPath}`,
  );
  try {
    const opened = openDatabase(dbPath());
    store = opened.store;
    if (opened.startupWarning) {
      startupWarning = opened.startupWarning;
      log.warn(`[db] ${opened.startupWarning}`);
    } else {
      log.info(`[db] opened ${dbPath()}`);
    }
  } catch (error) {
    const message = errorMessage(error);
    log.error(`[db] 打开失败：${message}`);
    dialog.showErrorBox(
      "无法打开数据库",
      `数据目录：${dataRoot()}\n数据库：${dbPath()}\n\n${message}`,
    );
    app.quit();
    return;
  }
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("will-quit", () => {
  log.debug("[quit] 关闭数据库");
  store?.close();
  store = null;
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
