import { describe, expect, it } from "vitest";
import {
  linkKindText,
  linkStateText,
  linkStateTone,
  sourceDisplayPath,
  summarizeStates,
} from "./state";
import type { LinkStateCode } from "./types";

describe("状态文案与色调", () => {
  it("7 种状态文案沿用来源", () => {
    expect(linkStateText("Ok")).toBe("正常");
    expect(linkStateText("Broken")).toBe("目标失效");
    expect(linkStateText("Missing")).toBe("链接不存在");
    expect(linkStateText("NotLink")).toBe("不是链接");
    expect(linkStateText("BadLink")).toBe("链接异常");
    expect(linkStateText("Mismatch")).toBe("记录不一致");
    expect(linkStateText("Invalid")).toBe("记录无效");
  });

  it("正常为 ok，链接不存在 / 不是链接 / 无效为 danger，其余为 warn", () => {
    const cases: [LinkStateCode, string][] = [
      ["Ok", "ok"],
      ["Broken", "warn"],
      ["Missing", "danger"],
      ["NotLink", "danger"],
      ["BadLink", "warn"],
      ["Mismatch", "warn"],
      ["Invalid", "danger"],
    ];
    for (const [code, tone] of cases) {
      expect(linkStateTone(code)).toBe(tone);
    }
  });

  it("类型文案只显示中文且最长 6 字", () => {
    expect(linkKindText({ linkKind: "Junction", type: "Directory" })).toBe("目录联接");
    expect(linkKindText({ linkKind: "SymbolicLink", type: "Directory" })).toBe("目录符号链接");
    expect(linkKindText({ linkKind: "SymbolicLink", type: "File" })).toBe("文件符号链接");
    expect(linkKindText({ linkKind: "SymbolicLink", type: "" })).toBe("未知链接");
    expect(linkKindText({ linkKind: "Other", type: "Directory" })).toBe("目录链接");
    expect(linkKindText({})).toBe("未知链接");
  });

  it("空 Source 显示占位文案", () => {
    expect(sourceDisplayPath("")).toBe("（未记录 Source）");
    expect(sourceDisplayPath("  ")).toBe("（未记录 Source）");
    expect(sourceDisplayPath("D:\\Data")).toBe("D:\\Data");
  });

  it("统计正常与异常数量", () => {
    expect(summarizeStates([{ state: "Ok" }, { state: "Broken" }, { state: "Missing" }])).toEqual({
      total: 3,
      ok: 1,
      bad: 2,
    });
  });
});
