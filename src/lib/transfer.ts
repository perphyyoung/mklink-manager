import { canonicalSourceKey } from "./path";
import type { LinkKind, LinkRecord, LinkType } from "./types";

export const TRANSFER_FORMAT = "mklink-manager-links";
export const TRANSFER_VERSION = 1;

const MAX_INVALID_DETAILS = 20;

export interface TransferLink {
  sourcePath: string;
  targetPath: string;
  type: LinkType;
  linkKind: LinkKind;
  createTime: string;
}

export interface TransferFile {
  format: typeof TRANSFER_FORMAT;
  version: typeof TRANSFER_VERSION;
  exportedAt: string;
  links: TransferLink[];
}

export interface TransferParseResult {
  entries: TransferLink[];
  invalid: number;
  warnings: string[];
}

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** 组装全量导出文件：只保留登记字段，不带本地自增 id 与运行时校验状态 */
export function buildExportPayload(records: LinkRecord[], exportedAt: string): TransferFile {
  return {
    format: TRANSFER_FORMAT,
    version: TRANSFER_VERSION,
    exportedAt,
    links: records.map((record) => ({
      sourcePath: record.sourcePath,
      targetPath: record.targetPath,
      type: record.type,
      linkKind: record.linkKind,
      createTime: record.createTime,
    })),
  };
}

export function serializeTransferFile(payload: TransferFile): string {
  return `${JSON.stringify(payload, null, 2)}\n`;
}

/**
 * 解析本应用导出的链接记录文件。
 * 容器结构 / 格式标识 / 版本错误抛错；单条记录无效计入 invalid 与 warnings 后跳过。
 */
export function parseTransferFile(text: string): TransferParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch (error) {
    throw new Error(
      `文件不是合法 JSON：${error instanceof Error ? error.message : String(error)}`,
      {
        cause: error,
      },
    );
  }

  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("文件格式无法识别：不是本应用导出的链接记录文件。");
  }
  const container = raw as Record<string, unknown>;
  if (container.format !== TRANSFER_FORMAT) {
    throw new Error("文件格式不受支持：不是本应用导出的链接记录文件。");
  }
  const version = container.version;
  if (typeof version === "number" && Number.isInteger(version) && version > TRANSFER_VERSION) {
    throw new Error(`文件版本不受支持（version=${version}），请升级应用后再导入。`);
  }
  if (version !== TRANSFER_VERSION) {
    throw new Error("文件版本无效或不受支持。");
  }
  if (!Array.isArray(container.links)) {
    throw new Error("文件格式无法识别：缺少 links 数组。");
  }

  const entries: TransferLink[] = [];
  const warnings: string[] = [];
  let invalid = 0;

  const markInvalid = (index: number, reason: string): void => {
    invalid += 1;
    if (warnings.length < MAX_INVALID_DETAILS) {
      warnings.push(`第 ${index + 1} 条记录无效：${reason}`);
    }
  };

  for (const [index, item] of container.links.entries()) {
    if (item === null || typeof item !== "object" || Array.isArray(item)) {
      markInvalid(index, "不是对象");
      continue;
    }
    const record = item as Record<string, unknown>;
    const targetPath = asString(record.targetPath);
    if (targetPath === "") {
      markInvalid(index, "Target 路径为空");
      continue;
    }
    if (record.type !== "Directory" && record.type !== "File") {
      markInvalid(index, "type 必须是 Directory 或 File");
      continue;
    }
    if (record.linkKind !== "Junction" && record.linkKind !== "SymbolicLink") {
      markInvalid(index, "linkKind 必须是 Junction 或 SymbolicLink");
      continue;
    }
    entries.push({
      sourcePath: asString(record.sourcePath),
      targetPath,
      type: record.type,
      linkKind: record.linkKind,
      createTime: asString(record.createTime),
    });
  }

  if (invalid > MAX_INVALID_DETAILS) {
    warnings.push(`另有 ${invalid - MAX_INVALID_DETAILS} 条无效记录未列出`);
  }

  return { entries, invalid, warnings };
}

/** 合并导入判断两侧 Source 是否同一路径（统一分隔符、去尾斜杠、忽略大小写；空串不参与等价） */
export function sourcesEquivalent(left: string, right: string): boolean {
  const a = canonicalSourceKey(left);
  const b = canonicalSourceKey(right);
  return a !== "" && a === b;
}
