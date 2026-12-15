import type { LinkStateCode } from "./types";

export type StateTone = "ok" | "warn" | "danger";

const STATE_TEXT: Record<LinkStateCode, string> = {
  Ok: "正常",
  Broken: "目标失效",
  Missing: "链接不存在",
  NotLink: "不是链接",
  BadLink: "链接异常",
  Mismatch: "记录不一致",
  Invalid: "记录无效",
};

export function linkStateText(code: LinkStateCode): string {
  return STATE_TEXT[code];
}

export function linkStateTone(code: LinkStateCode): StateTone {
  if (code === "Ok") return "ok";
  if (code === "Missing" || code === "NotLink" || code === "Invalid") return "danger";
  return "warn";
}

/** 类型列文案：只显示中文，最长 6 字（目录符号链接 / 文件符号链接） */
export function linkKindText(link: { linkKind?: string; type?: string }): string {
  switch (link.linkKind) {
    case "Junction":
      return "目录联接";
    case "SymbolicLink":
      if (!link.type) return "未知链接";
      return link.type === "Directory" ? "目录符号链接" : "文件符号链接";
    default:
      if (!link.type) return "未知链接";
      return link.type === "Directory" ? "目录链接" : "文件链接";
  }
}

export function sourceDisplayPath(sourcePath: string): string {
  return sourcePath.trim() === "" ? "（未记录 Source）" : sourcePath;
}

export function summarizeStates(views: { state: LinkStateCode }[]): {
  total: number;
  ok: number;
  bad: number;
} {
  let ok = 0;
  for (const view of views) {
    if (view.state === "Ok") ok += 1;
  }
  return { total: views.length, ok, bad: views.length - ok };
}
