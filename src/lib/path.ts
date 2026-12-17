const WINDOWS_RESERVED = new Set([
  "CON",
  "PRN",
  "AUX",
  "NUL",
  "COM1",
  "COM2",
  "COM3",
  "COM4",
  "COM5",
  "COM6",
  "COM7",
  "COM8",
  "COM9",
  "LPT1",
  "LPT2",
  "LPT3",
  "LPT4",
  "LPT5",
  "LPT6",
  "LPT7",
  "LPT8",
  "LPT9",
]);

/** 去首尾空白与成对引号（与来源输入处理一致的一段） */
export function trimInput(raw: string): string {
  let value = raw.trim();
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    value = value.slice(1, -1).trim();
  }
  return value;
}

/** 是否完整路径：盘符绝对路径（X:\ / X:/）或 UNC（\\server\share） */
export function isAbsoluteWindowsPath(path: string): boolean {
  return /^(?:[A-Za-z]:[\\/]|[\\/]{2})/.test(path.trim());
}

function toBackslashes(path: string): string {
  const value = path.trim().replace(/\//g, "\\");
  if (value.startsWith("\\\\")) {
    return `\\\\${value.slice(2).replace(/\\+/g, "\\")}`;
  }
  return value.replace(/\\+/g, "\\");
}

/** 去掉尾部分隔符（盘符根 C:\ 与 UNC 根的形态保留） */
export function stripTrailingSeparator(path: string): string {
  const value = toBackslashes(path);
  if (value === "") return "";
  if (/^[A-Za-z]:\\+$/.test(value)) return `${value.slice(0, 2)}\\`;
  if (/^\\\\+$/.test(value)) return "\\\\";
  return value.replace(/\\+$/g, "");
}

/** 取路径最后一段名称；空串、盘符根与无斜杠的盘符返回空串 */
export function leafNameOfPath(raw: string): string {
  const base = stripTrailingSeparator(trimInput(raw));
  if (base === "" || /^[A-Za-z]:$/.test(base)) return "";
  const index = base.lastIndexOf("\\");
  return index < 0 ? base : base.slice(index + 1);
}

/** 拆出 Windows 路径的父目录与最后一段名称（盘符根无名称） */
export function splitParentAndName(raw: string): { parent: string; name: string } {
  const base = stripTrailingSeparator(trimInput(raw));
  if (base === "") return { parent: "", name: "" };
  if (/^[A-Za-z]:\\$/.test(base)) return { parent: base, name: "" };
  const index = base.lastIndexOf("\\");
  if (index < 0) return { parent: "", name: base };
  let parent = base.slice(0, index);
  if (/^[A-Za-z]:$/.test(parent)) parent = `${parent}\\`;
  return { parent, name: base.slice(index + 1) };
}

/** 保留原始字符，拆出路径前缀、最后一段与尾部分隔符；盘符根与空串无 leaf */
export function splitPathTail(raw: string): { prefix: string; leaf: string; suffix: string } {
  if (raw.trim() === "") return { prefix: "", leaf: "", suffix: "" };
  let end = raw.length;
  while (end > 0 && (raw[end - 1] === "\\" || raw[end - 1] === "/")) end -= 1;
  if (end === 0) return { prefix: raw, leaf: "", suffix: "" };
  let start = end - 1;
  while (start >= 0 && raw[start] !== "\\" && raw[start] !== "/") start -= 1;
  const leafStart = start + 1;
  const candidate = raw.slice(leafStart, end);
  if (leafStart === 0 && /^[A-Za-z]:$/.test(candidate)) {
    return { prefix: raw, leaf: "", suffix: "" };
  }
  return { prefix: raw.slice(0, leafStart), leaf: candidate, suffix: raw.slice(end) };
}

/** 分组键：统一分隔符、去尾斜杠、忽略大小写；空 Source 返回空串 */
export function canonicalSourceKey(sourcePath: string): string {
  const trimmed = sourcePath.trim();
  if (trimmed === "") return "";
  return stripTrailingSeparator(trimmed).toLowerCase();
}

/** child 是否位于 parent 目录内部（按路径段比较，忽略大小写；相同路径返回 false） */
export function isPathInside(child: string, parent: string): boolean {
  const childKey = canonicalSourceKey(child);
  const parentKey = canonicalSourceKey(parent);
  if (childKey === "" || parentKey === "" || childKey === parentKey) return false;
  const prefix = parentKey.endsWith("\\") ? parentKey : `${parentKey}\\`;
  return childKey.startsWith(prefix);
}

/** 拼出完整路径（父目录 + 名称），保留根路径形态 */
export function combinePath(parent: string, name: string): string {
  const base = stripTrailingSeparator(trimInput(parent));
  const leaf = name.trim();
  if (base === "") return leaf;
  if (leaf === "") return base;
  return base.endsWith("\\") ? `${base}${leaf}` : `${base}\\${leaf}`;
}

/** 链接名称校验；通过返回 null，否则返回可读错误 */
export function validateLinkName(name: string): string | null {
  if (name === "") return "链接名称不能为空。";
  if (name !== name.trim()) return "链接名称前后不能有空格。";
  if (/[\\/:*?"<>|]/.test(name)) return '链接名称不能包含这些字符：\\ / : * ? " < > |';
  if (name === "." || name === "..") return "链接名称不能是 . 或 ..";
  if (name.endsWith(".")) return "链接名称不能以句点结尾。";
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f]/.test(name)) return "链接名称不能包含控制字符。";

  const base = (name.split(".")[0] ?? "").toUpperCase();
  if (WINDOWS_RESERVED.has(base)) return `链接名称不能使用系统保留名：${base}`;
  return null;
}
