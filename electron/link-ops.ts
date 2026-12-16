import { spawn } from "node:child_process";
import { unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import script from "./link-ops.ps1?raw";
import { log } from "./logger";
import type {
  CreateCheckResult,
  CreateInput,
  CreateWarning,
  LinkKind,
  LinkStateCode,
  LinkType,
} from "../src/lib/types";

const PS_TIMEOUT_MS = 60_000;

interface PsEnvelope<T> {
  ok: boolean;
  result?: T;
  error?: string;
}

interface RawInspectItem {
  id: number;
  code: LinkStateCode;
  message: string;
  actualTarget: string;
  detectedKind?: LinkKind | null;
  detectedType?: LinkType | null;
}

export interface InspectItemResult {
  id: number;
  code: LinkStateCode;
  message: string;
  actualTarget: string;
  detectedKind?: LinkKind | null;
  detectedType?: LinkType | null;
}

export interface InspectPayload {
  isAdmin: boolean;
  results: InspectItemResult[];
}

export interface CreatedLinkInfo {
  sourcePath: string;
  targetPath: string;
  type: LinkType;
  linkKind: LinkKind;
  createTime: string;
  state: LinkStateCode;
  message: string;
  actualTarget: string;
}

export interface UpdateLinkOsInput extends CreateInput {
  oldTargetPath: string;
  oldSourcePath: string;
  oldKind: LinkKind;
}

interface RawCheckPayload {
  ok: boolean;
  errors: string | string[];
  warnings: CreateWarning | CreateWarning[];
  resolvedKind?: LinkKind | null;
  sourceType?: LinkType | null;
  sourcePath?: string | null;
  targetPath?: string | null;
}

function toArray<T>(value: T | T[] | null | undefined): T[] {
  if (value === null || value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

let scriptFilePath: string | null = null;

/** 脚本较长：写入临时 .ps1（UTF-8 BOM）后用 -File 执行，避免 -EncodedCommand 触发 ENAMETOOLONG */
function ensureScriptFile(): string {
  if (scriptFilePath) return scriptFilePath;
  const target = join(tmpdir(), `mkl-link-ops-${process.pid}.ps1`);
  writeFileSync(target, `\uFEFF${script}`, "utf8");
  scriptFilePath = target;
  process.once("exit", () => {
    try {
      unlinkSync(target);
    } catch {
      /* 退出时清理失败可忽略 */
    }
  });
  return target;
}

async function runPs<T>(request: unknown): Promise<T> {
  const scriptFile = ensureScriptFile();
  const input = Buffer.from(JSON.stringify(request), "utf8").toString("base64");

  return new Promise<T>((resolve, reject) => {
    const child = spawn(
      "powershell.exe",
      [
        "-NoLogo",
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        scriptFile,
      ],
      { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] },
    );

    let stdout = "";
    let stderr = "";
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill();
      log.error("[link-ops] PowerShell 执行超时");
      reject(new Error("系统操作超时，请稍后重试。"));
    }, PS_TIMEOUT_MS);

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      log.error(`[link-ops] 无法启动 PowerShell：${error.message}`);
      reject(new Error("无法启动 PowerShell，请确认系统组件可用。"));
    });
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);

      const raw =
        stdout
          .split(/\r?\n/)
          .map((line) => line.trim())
          .findLast((line) => line !== "") ?? "";
      if (!raw) {
        const detail = stderr.trim() || `退出码 ${String(code)}`;
        log.error(`[link-ops] PowerShell 无输出：${detail}`);
        reject(new Error(`系统操作失败：${detail}`));
        return;
      }

      let envelope: PsEnvelope<T>;
      try {
        const json = Buffer.from(raw, "base64").toString("utf8");
        envelope = JSON.parse(json) as PsEnvelope<T>;
      } catch (error) {
        log.error(
          `[link-ops] 解析 PowerShell 输出失败：${error instanceof Error ? error.message : String(error)}`,
        );
        reject(new Error("系统操作返回了无法解析的结果。"));
        return;
      }

      if (!envelope.ok) {
        reject(new Error(envelope.error ?? "系统操作失败。"));
        return;
      }
      resolve(envelope.result as T);
    });

    child.stdin.on("error", () => {
      /* EPIPE 由 close 统一处理 */
    });
    child.stdin.end(input);
  });
}

export async function inspectLinks(
  records: { id: number; sourcePath: string; targetPath: string }[],
): Promise<InspectPayload> {
  const payload = await runPs<{ isAdmin: boolean; results: RawInspectItem | RawInspectItem[] }>({
    op: "inspect",
    records,
  });
  return {
    isAdmin: Boolean(payload.isAdmin),
    results: toArray(payload.results).map((item) => ({
      id: Number(item.id),
      code: item.code,
      message: String(item.message ?? ""),
      actualTarget: String(item.actualTarget ?? ""),
      detectedKind: item.detectedKind ?? null,
      detectedType: item.detectedType ?? null,
    })),
  };
}

export async function getIsAdmin(): Promise<boolean> {
  const payload = await inspectLinks([]);
  return payload.isAdmin;
}

function toCheckResult(payload: RawCheckPayload): CreateCheckResult {
  return {
    ok: Boolean(payload.ok),
    errors: toArray(payload.errors).map((item) => String(item)),
    warnings: toArray(payload.warnings).map((warning) => ({
      code: String(warning.code),
      message: String(warning.message),
    })),
    resolvedKind: payload.resolvedKind ?? undefined,
    sourceType: payload.sourceType ?? undefined,
    sourcePath: payload.sourcePath ?? undefined,
    targetPath: payload.targetPath ?? undefined,
  };
}

export async function checkCreate(input: CreateInput): Promise<CreateCheckResult> {
  const payload = await runPs<RawCheckPayload>({
    op: "checkCreate",
    sourcePath: input.sourcePath,
    targetPath: input.targetPath,
    kind: input.kind,
  });
  return toCheckResult(payload);
}

export async function checkUpdate(
  input: CreateInput & { oldTargetPath: string },
): Promise<CreateCheckResult> {
  const payload = await runPs<RawCheckPayload>({
    op: "checkUpdate",
    sourcePath: input.sourcePath,
    targetPath: input.targetPath,
    kind: input.kind,
    oldTargetPath: input.oldTargetPath,
  });
  return toCheckResult(payload);
}

function toFriendlyError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (
    /管理员|Administrator|privilege|elevat|提升|拒绝访问|Access is denied|Access denied/i.test(
      message,
    )
  ) {
    return (
      "权限不足：创建符号链接通常需要管理员权限（或 Windows 开发者模式）。\n" +
      "文件夹可以改用『目录联接 (Junction)』；文件链接必须提升权限。\n" +
      "或点击界面下方的『以管理员身份重启』。\n\n原始错误：" +
      message
    );
  }
  if (/已存在|already exists/i.test(message)) {
    return "Target 路径已存在。\n请换一个链接名称，或先删除旧的链接。\n\n原始错误：" + message;
  }
  if (/不支持|not supported|重解析|reparse/i.test(message)) {
    return (
      "该位置不支持软链接/目录联接。\n" +
      "请把链接放在本地 NTFS 磁盘上，不要放在网络共享或同步盘。\n\n原始错误：" +
      message
    );
  }
  return message;
}

export async function createLink(input: CreateInput): Promise<CreatedLinkInfo> {
  try {
    const payload = await runPs<CreatedLinkInfo>({
      op: "create",
      sourcePath: input.sourcePath,
      targetPath: input.targetPath,
      kind: input.kind,
    });
    return payload;
  } catch (error) {
    log.error(`[link-ops] 创建失败：${error instanceof Error ? error.message : String(error)}`);
    throw new Error(toFriendlyError(error), { cause: error });
  }
}

export async function updateLink(input: UpdateLinkOsInput): Promise<CreatedLinkInfo> {
  try {
    const payload = await runPs<CreatedLinkInfo>({
      op: "update",
      sourcePath: input.sourcePath,
      targetPath: input.targetPath,
      kind: input.kind,
      oldTargetPath: input.oldTargetPath,
      oldSourcePath: input.oldSourcePath,
      oldKind: input.oldKind,
    });
    return payload;
  } catch (error) {
    log.error(`[link-ops] 编辑失败：${error instanceof Error ? error.message : String(error)}`);
    throw new Error(toFriendlyError(error), { cause: error });
  }
}

export async function deleteLink(targetPath: string): Promise<"link" | "missing"> {
  const payload = await runPs<{ action: "deleted" | "missing" }>({
    op: "delete",
    targetPath,
  });
  return payload.action === "missing" ? "missing" : "link";
}

export async function elevate(filePath: string, args: string): Promise<void> {
  await runPs<{ started: boolean }>({ op: "elevate", filePath, arguments: args });
}
