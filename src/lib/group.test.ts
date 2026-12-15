import { describe, expect, it } from "vitest";
import { groupLinksBySource } from "./group";
import type { LinkView } from "./types";

function view(
  partial: Partial<LinkView> & Pick<LinkView, "id" | "sourcePath" | "targetPath">,
): LinkView {
  return {
    type: "Directory",
    linkKind: "Junction",
    createTime: "2026-12-15 10:00:00",
    state: "Ok",
    stateText: "正常",
    message: "",
    actualTarget: partial.sourcePath,
    ...partial,
  };
}

describe("groupLinksBySource", () => {
  it("相同 Source（忽略大小写 / 尾斜杠 / 斜杠方向）合并为一组", () => {
    const links = [
      view({ id: 1, sourcePath: "C:\\Data\\Project", targetPath: "C:\\Links\\a" }),
      view({ id: 2, sourcePath: "c:/data/project/", targetPath: "C:\\Links\\b" }),
      view({ id: 3, sourcePath: "D:\\Other", targetPath: "C:\\Links\\c" }),
    ];
    const groups = groupLinksBySource(links);
    expect(groups).toHaveLength(2);
    expect(groups[0].key).toBe("c:\\data\\project");
    expect(groups[0].sourcePath).toBe("C:\\Data\\Project");
    expect(groups[0].links.map((link) => link.id)).toEqual([1, 2]);
    expect(groups[1].links.map((link) => link.id)).toEqual([3]);
  });

  it("组顺序按首次出现，组内按创建时间升序、同时间按 id", () => {
    const links = [
      view({ id: 5, sourcePath: "D:\\B", targetPath: "C:\\t5", createTime: "2026-12-15 10:00:00" }),
      view({ id: 2, sourcePath: "D:\\A", targetPath: "C:\\t2", createTime: "2026-12-15 12:00:00" }),
      view({ id: 1, sourcePath: "D:\\A", targetPath: "C:\\t1", createTime: "2026-12-15 09:00:00" }),
      view({ id: 6, sourcePath: "D:\\B", targetPath: "C:\\t6", createTime: "2026-12-15 09:00:00" }),
    ];
    const groups = groupLinksBySource(links);
    expect(groups.map((group) => group.sourcePath)).toEqual(["D:\\B", "D:\\A"]);
    expect(groups[0].links.map((link) => link.id)).toEqual([6, 5]);
    expect(groups[1].links.map((link) => link.id)).toEqual([1, 2]);
  });

  it("空 Source 记录单独成组", () => {
    const groups = groupLinksBySource([
      view({ id: 1, sourcePath: "", targetPath: "C:\\t1" }),
      view({ id: 2, sourcePath: "  ", targetPath: "C:\\t2" }),
      view({ id: 3, sourcePath: "D:\\A", targetPath: "C:\\t3" }),
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0].key).toBe("");
    expect(groups[0].sourcePath).toBe("");
    expect(groups[0].links).toHaveLength(2);
  });
});
