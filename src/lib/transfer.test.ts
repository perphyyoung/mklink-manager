import { describe, expect, it } from "vitest";
import {
  TRANSFER_FORMAT,
  TRANSFER_VERSION,
  buildExportPayload,
  parseTransferFile,
  serializeTransferFile,
  sourcesEquivalent,
} from "./transfer";
import type { LinkRecord } from "./types";

describe("buildExportPayload / serializeTransferFile", () => {
  it("只导出登记字段，不带 id 与运行时状态", () => {
    const records: LinkRecord[] = [
      {
        id: 3,
        sourcePath: "D:\\src\\a",
        targetPath: "C:\\Links\\a",
        type: "Directory",
        linkKind: "Junction",
        createTime: "2026-12-15 15:34:33",
      },
      {
        id: 7,
        sourcePath: "",
        targetPath: "C:\\Links\\b",
        type: "File",
        linkKind: "SymbolicLink",
        createTime: "2026-12-15 15:37:47",
      },
    ];
    const payload = buildExportPayload(records, "2026-12-16 22:40:00");
    expect(payload).toEqual({
      format: TRANSFER_FORMAT,
      version: TRANSFER_VERSION,
      exportedAt: "2026-12-16 22:40:00",
      links: [
        {
          sourcePath: "D:\\src\\a",
          targetPath: "C:\\Links\\a",
          type: "Directory",
          linkKind: "Junction",
          createTime: "2026-12-15 15:34:33",
        },
        {
          sourcePath: "",
          targetPath: "C:\\Links\\b",
          type: "File",
          linkKind: "SymbolicLink",
          createTime: "2026-12-15 15:37:47",
        },
      ],
    });
    const text = serializeTransferFile(payload);
    expect(text.endsWith("\n")).toBe(true);
    expect(text).toContain('"format": "mklink-manager-links"');
    expect(text).not.toContain('"id"');
  });
});

describe("parseTransferFile", () => {
  it("解析有效文件并跳过单条无效记录", () => {
    const text = JSON.stringify({
      format: TRANSFER_FORMAT,
      version: TRANSFER_VERSION,
      exportedAt: "2026-12-16 22:40:00",
      links: [
        null,
        { sourcePath: "D:\\src", targetPath: "  ", type: "Directory", linkKind: "Junction" },
        {
          sourcePath: " D:\\src\\a ",
          targetPath: " C:\\Links\\a ",
          type: "Directory",
          linkKind: "Junction",
          createTime: "2026-12-15 15:34:33",
        },
        { targetPath: "C:\\Links\\b", type: "Bad", linkKind: "Junction" },
        { targetPath: "C:\\Links\\c", type: "File", linkKind: "Nope" },
        {
          sourcePath: "D:\\src",
          targetPath: "C:\\Links\\d",
          type: "File",
          linkKind: "SymbolicLink",
        },
      ],
    });
    const result = parseTransferFile(`\uFEFF${text}`);
    expect(result.invalid).toBe(4);
    expect(result.entries).toEqual([
      {
        sourcePath: "D:\\src\\a",
        targetPath: "C:\\Links\\a",
        type: "Directory",
        linkKind: "Junction",
        createTime: "2026-12-15 15:34:33",
      },
      {
        sourcePath: "D:\\src",
        targetPath: "C:\\Links\\d",
        type: "File",
        linkKind: "SymbolicLink",
        createTime: "",
      },
    ]);
    expect(result.warnings).toHaveLength(4);
    expect(result.warnings[0]).toContain("第 1 条记录无效");
  });

  it("有效记录超过上限时汇总无效数量", () => {
    const links = Array.from({ length: 25 }, () => ({
      targetPath: "",
      type: "File",
      linkKind: "Junction",
    }));
    const result = parseTransferFile(
      JSON.stringify({ format: TRANSFER_FORMAT, version: TRANSFER_VERSION, links }),
    );
    expect(result.invalid).toBe(25);
    expect(result.entries).toEqual([]);
    expect(result.warnings).toHaveLength(21);
    expect(result.warnings[20]).toContain("另有 5 条无效记录未列出");
  });

  it("拒绝旧 symlinks.json 与纯数组，以及格式 / 版本 / 结构错误", () => {
    expect(() => parseTransferFile("{bad")).toThrow(/不是合法 JSON/);
    expect(() => parseTransferFile(JSON.stringify({ symlinks: [] }))).toThrow(/格式不受支持/);
    expect(() => parseTransferFile(JSON.stringify([]))).toThrow(/格式无法识别/);
    expect(() => parseTransferFile("null")).toThrow(/格式无法识别/);
    expect(() =>
      parseTransferFile(JSON.stringify({ format: TRANSFER_FORMAT, version: 99, links: [] })),
    ).toThrow(/版本不受支持/);
    expect(() =>
      parseTransferFile(JSON.stringify({ format: TRANSFER_FORMAT, version: TRANSFER_VERSION })),
    ).toThrow(/缺少 links 数组/);
  });
});

describe("sourcesEquivalent", () => {
  it("规范化比较且空串不等价", () => {
    expect(sourcesEquivalent("D:\\src\\a\\", "d:/src/a")).toBe(true);
    expect(sourcesEquivalent("", "")).toBe(false);
    expect(sourcesEquivalent("D:\\src\\a", "D:\\src\\b")).toBe(false);
  });
});
