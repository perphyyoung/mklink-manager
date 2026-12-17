import { describe, expect, it } from "vitest";
import {
  canonicalSourceKey,
  combinePath,
  isAbsoluteWindowsPath,
  isPathInside,
  leafNameOfPath,
  splitParentAndName,
  splitPathTail,
  stripTrailingSeparator,
  trimInput,
  validateLinkName,
} from "./path";

describe("trimInput", () => {
  it("去空白与成对引号", () => {
    expect(trimInput('  "C:\\a\\b"  ')).toBe("C:\\a\\b");
    expect(trimInput("  C:\\a  ")).toBe("C:\\a");
    expect(trimInput(' " " ')).toBe("");
  });
});

describe("isAbsoluteWindowsPath", () => {
  it("接受盘符绝对路径与 UNC，拒绝相对路径", () => {
    expect(isAbsoluteWindowsPath("C:\\a")).toBe(true);
    expect(isAbsoluteWindowsPath("c:/a")).toBe(true);
    expect(isAbsoluteWindowsPath("\\\\server\\share")).toBe(true);
    expect(isAbsoluteWindowsPath("\\a")).toBe(false);
    expect(isAbsoluteWindowsPath("C:a")).toBe(false);
    expect(isAbsoluteWindowsPath("a\\b")).toBe(false);
  });
});

describe("stripTrailingSeparator", () => {
  it("去尾斜杠并统一分隔符，保留盘符根", () => {
    expect(stripTrailingSeparator("C:\\a\\b\\")).toBe("C:\\a\\b");
    expect(stripTrailingSeparator("C:/a/b/")).toBe("C:\\a\\b");
    expect(stripTrailingSeparator("C:\\")).toBe("C:\\");
    expect(stripTrailingSeparator("C:\\\\")).toBe("C:\\");
    expect(stripTrailingSeparator("\\\\server\\share\\")).toBe("\\\\server\\share");
    expect(stripTrailingSeparator("")).toBe("");
  });
});

describe("canonicalSourceKey", () => {
  it("忽略大小写、斜杠方向与尾斜杠", () => {
    expect(canonicalSourceKey("C:/Data/Project/")).toBe("c:\\data\\project");
    expect(canonicalSourceKey("C:\\DATA\\project")).toBe("c:\\data\\project");
    expect(canonicalSourceKey("C:\\")).toBe("c:\\");
    expect(canonicalSourceKey("   ")).toBe("");
  });
});

describe("isPathInside", () => {
  it("按路径段判断，忽略大小写", () => {
    expect(isPathInside("C:\\a\\b", "C:\\a")).toBe(true);
    expect(isPathInside("C:\\A\\B\\c", "c:\\a")).toBe(true);
    expect(isPathInside("C:\\ab", "C:\\a")).toBe(false);
    expect(isPathInside("C:\\a", "C:\\a")).toBe(false);
    expect(isPathInside("C:\\a\\b", "C:\\")).toBe(true);
    expect(isPathInside("C:\\a", "")).toBe(false);
  });
});

describe("combinePath", () => {
  it("拼接父目录与名称并保留根形态", () => {
    expect(combinePath("C:\\Links", "project")).toBe("C:\\Links\\project");
    expect(combinePath("C:\\Links\\", "project")).toBe("C:\\Links\\project");
    expect(combinePath("C:\\", "project")).toBe("C:\\project");
    expect(combinePath('"C:/Links/"', " project ")).toBe("C:\\Links\\project");
    expect(combinePath("C:\\Links", "")).toBe("C:\\Links");
  });
});

describe("validateLinkName", () => {
  it("合法名称返回 null", () => {
    expect(validateLinkName("good-name")).toBeNull();
    expect(validateLinkName("中文名称")).toBeNull();
    expect(validateLinkName(".hidden")).toBeNull();
  });

  it("拒绝非法字符、保留名、尾随句点与异常名称", () => {
    expect(validateLinkName("")).not.toBeNull();
    expect(validateLinkName(" lead")).not.toBeNull();
    expect(validateLinkName("bad:name")).not.toBeNull();
    expect(validateLinkName("bad/name")).not.toBeNull();
    expect(validateLinkName("bad*name")).not.toBeNull();
    expect(validateLinkName(".")).not.toBeNull();
    expect(validateLinkName("..")).not.toBeNull();
    expect(validateLinkName("trailing.")).not.toBeNull();
    expect(validateLinkName("con")).not.toBeNull();
    expect(validateLinkName("CON.txt")).not.toBeNull();
    expect(validateLinkName("lpt1")).not.toBeNull();
    expect(validateLinkName("com9.log")).not.toBeNull();
    expect(validateLinkName("console")).toBeNull();
  });
});

describe("leafNameOfPath", () => {
  it("取路径最后一段（兼容尾斜杠、正斜杠、引号、UNC）", () => {
    expect(leafNameOfPath("D:\\skills-hub\\modern-web-guidance\\skills\\modern-web-guidance")).toBe(
      "modern-web-guidance",
    );
    expect(leafNameOfPath("D:\\a\\b\\")).toBe("b");
    expect(leafNameOfPath("D:/a/b")).toBe("b");
    expect(leafNameOfPath(' "D:\\a\\b" ')).toBe("b");
    expect(leafNameOfPath("\\\\server\\share")).toBe("share");
    expect(leafNameOfPath("name")).toBe("name");
  });

  it("空串、盘符根与无斜杠盘符返回空串", () => {
    expect(leafNameOfPath("")).toBe("");
    expect(leafNameOfPath("   ")).toBe("");
    expect(leafNameOfPath("D:\\")).toBe("");
    expect(leafNameOfPath("D:/")).toBe("");
    expect(leafNameOfPath("D:")).toBe("");
  });
});

describe("splitParentAndName", () => {
  it("拆分父目录与名称（兼容正斜杠、尾斜杠、盘符根与 UNC）", () => {
    expect(splitParentAndName("D:\\Links\\a")).toEqual({ parent: "D:\\Links", name: "a" });
    expect(splitParentAndName("D:/Links/a/")).toEqual({ parent: "D:\\Links", name: "a" });
    expect(splitParentAndName(' "C:\\link" ')).toEqual({ parent: "C:\\", name: "link" });
    expect(splitParentAndName("D:\\")).toEqual({ parent: "D:\\", name: "" });
    expect(splitParentAndName("D:/")).toEqual({ parent: "D:\\", name: "" });
    expect(splitParentAndName("\\\\server\\share\\links\\x")).toEqual({
      parent: "\\\\server\\share\\links",
      name: "x",
    });
    expect(splitParentAndName("")).toEqual({ parent: "", name: "" });
    expect(splitParentAndName("leaf")).toEqual({ parent: "", name: "leaf" });
  });
});

describe("splitPathTail", () => {
  it("保留原始字符拆出前缀、最后一段与尾部分隔符", () => {
    expect(splitPathTail("D:\\a\\b\\c")).toEqual({
      prefix: "D:\\a\\b\\",
      leaf: "c",
      suffix: "",
    });
    expect(splitPathTail("D:\\a\\b\\")).toEqual({
      prefix: "D:\\a\\",
      leaf: "b",
      suffix: "\\",
    });
    expect(splitPathTail("D:/a/b")).toEqual({ prefix: "D:/a/", leaf: "b", suffix: "" });
    expect(splitPathTail("\\\\server\\share\\links\\x")).toEqual({
      prefix: "\\\\server\\share\\links\\",
      leaf: "x",
      suffix: "",
    });
    expect(splitPathTail("leaf")).toEqual({ prefix: "", leaf: "leaf", suffix: "" });
  });

  it("空串、盘符根与纯分隔符无 leaf", () => {
    expect(splitPathTail("")).toEqual({ prefix: "", leaf: "", suffix: "" });
    expect(splitPathTail("   ")).toEqual({ prefix: "", leaf: "", suffix: "" });
    expect(splitPathTail("D:\\")).toEqual({ prefix: "D:\\", leaf: "", suffix: "" });
    expect(splitPathTail("D:/")).toEqual({ prefix: "D:/", leaf: "", suffix: "" });
    expect(splitPathTail("\\\\")).toEqual({ prefix: "\\\\", leaf: "", suffix: "" });
  });
});
