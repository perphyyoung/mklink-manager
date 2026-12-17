import { describe, expect, it } from "vitest";
import {
  applyTargetOrder,
  groupLinksBySource,
  moveLinkInGroup,
  nextSourceSort,
  parseSourceSortMode,
  parseTargetOrder,
  serializeSourceSortMode,
  serializeTargetOrder,
  sortSourceGroups,
} from "./group";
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

describe("Source 三态排序", () => {
  it("持久化值解析与序列化：只保存 asc / desc，其余回退 original", () => {
    expect(parseSourceSortMode("asc")).toBe("asc");
    expect(parseSourceSortMode("desc")).toBe("desc");
    expect(parseSourceSortMode(null)).toBe("original");
    expect(parseSourceSortMode("")).toBe("original");
    expect(parseSourceSortMode("original")).toBe("original");
    expect(parseSourceSortMode("bogus")).toBe("original");
    expect(parseSourceSortMode("ASC")).toBe("original");
    expect(serializeSourceSortMode("original")).toBeNull();
    expect(serializeSourceSortMode("asc")).toBe("asc");
    expect(serializeSourceSortMode("desc")).toBe("desc");
  });

  it("nextSourceSort 循环 original → asc → desc → original", () => {
    expect(nextSourceSort("original")).toBe("asc");
    expect(nextSourceSort("asc")).toBe("desc");
    expect(nextSourceSort("desc")).toBe("original");
  });

  it("sortSourceGroups 按自然顺序排序，空 Source 组始终最后，组内顺序不变", () => {
    const groups = groupLinksBySource([
      view({ id: 1, sourcePath: "D:\\sort\\beta", targetPath: "C:\\t1" }),
      view({
        id: 2,
        sourcePath: "D:\\sort\\beta",
        targetPath: "C:\\t2",
        createTime: "2026-12-15 08:00:00",
      }),
      view({ id: 3, sourcePath: "D:\\sort\\alpha\\10", targetPath: "C:\\t3" }),
      view({ id: 4, sourcePath: "D:\\sort\\alpha\\2", targetPath: "C:\\t4" }),
      view({ id: 5, sourcePath: "", targetPath: "C:\\t5" }),
      view({ id: 6, sourcePath: "D:\\sort\\gamma", targetPath: "C:\\t6" }),
    ]);
    const inputOrder = groups.map((group) => group.sourcePath);
    const linksOrder = groups.map((group) => group.links.map((link) => link.id));

    const original = sortSourceGroups(groups, "original");
    expect(original).toBe(groups);
    expect(original.map((group) => group.sourcePath)).toEqual([
      "D:\\sort\\beta",
      "D:\\sort\\alpha\\10",
      "D:\\sort\\alpha\\2",
      "",
      "D:\\sort\\gamma",
    ]);

    const asc = sortSourceGroups(groups, "asc");
    expect(asc.map((group) => group.sourcePath)).toEqual([
      "D:\\sort\\alpha\\2",
      "D:\\sort\\alpha\\10",
      "D:\\sort\\beta",
      "D:\\sort\\gamma",
      "",
    ]);
    expect(asc.map((group) => group.links.map((link) => link.id))).toEqual([
      [4],
      [3],
      [2, 1],
      [6],
      [5],
    ]);

    const desc = sortSourceGroups(groups, "desc");
    expect(desc.map((group) => group.sourcePath)).toEqual([
      "D:\\sort\\gamma",
      "D:\\sort\\beta",
      "D:\\sort\\alpha\\10",
      "D:\\sort\\alpha\\2",
      "",
    ]);
    expect(desc[2].links.map((link) => link.id)).toEqual([3]);
    expect(groups.map((group) => group.sourcePath)).toEqual(inputOrder);
    expect(groups.map((group) => group.links.map((link) => link.id))).toEqual(linksOrder);
  });
});

function makeTargetOrderGroups() {
  return groupLinksBySource([
    view({ id: 1, sourcePath: "D:\\A", targetPath: "C:\\a" }),
    view({ id: 2, sourcePath: "D:\\A", targetPath: "C:\\b" }),
    view({ id: 3, sourcePath: "D:\\A", targetPath: "C:\\c" }),
    view({ id: 4, sourcePath: "D:\\B", targetPath: "C:\\d" }),
  ]);
}

describe("Target 组内顺序", () => {
  it("parseTargetOrder 只接受正整数 id 数组，忽略非法结构与键", () => {
    expect(parseTargetOrder(null)).toEqual({});
    expect(parseTargetOrder("")).toEqual({});
    expect(parseTargetOrder("not json")).toEqual({});
    expect(parseTargetOrder("[]")).toEqual({});
    expect(parseTargetOrder('{"d:\\\\a":[2,1,2,-1,0,"x",1.5,3]}')).toEqual({
      "d:\\a": [2, 1, 3],
    });
    expect(parseTargetOrder('{"d:\\\\a":"bad","d:\\\\b":[],"__proto__":[1]}')).toEqual({});
  });

  it("serializeTargetOrder 省略空条目，全空返回 null", () => {
    expect(serializeTargetOrder({})).toBeNull();
    expect(serializeTargetOrder({ "d:\\a": [] })).toBeNull();
    expect(serializeTargetOrder({ "d:\\a": [2, 1], "d:\\b": [] })).toBe('{"d:\\\\a":[2,1]}');
    expect(parseTargetOrder(serializeTargetOrder({ "d:\\a": [2, 1] }))).toEqual({
      "d:\\a": [2, 1],
    });
  });

  it("applyTargetOrder 按存储顺序排列、新 id 追加末尾、失效 id 忽略且不改入参", () => {
    const groups = makeTargetOrderGroups();
    const input = groups[0].links.map((link) => link.id);
    const applied = applyTargetOrder(groups, {
      "d:\\a": [3, 99, 1],
      "d:\\missing": [2, 1],
    });
    expect(applied.map((group) => group.links.map((link) => link.id))).toEqual([[3, 1, 2], [4]]);
    expect(groups[0].links.map((link) => link.id)).toEqual(input);
    expect(applied[1]).toBe(groups[1]);
    const stale = applyTargetOrder(groups, { "d:\\a": [99] });
    expect(stale[0].links.map((link) => link.id)).toEqual([1, 2, 3]);
  });

  it("moveLinkInGroup 只在组内上下交换，边界与未知 id 返回 null 且不改原组", () => {
    const groups = makeTargetOrderGroups();
    const group = groups[0];
    const down = moveLinkInGroup(group, 1, "down");
    expect(down?.links.map((link) => link.id)).toEqual([2, 1, 3]);
    const up = down ? moveLinkInGroup(down, 3, "up") : null;
    expect(up?.links.map((link) => link.id)).toEqual([2, 3, 1]);
    expect(moveLinkInGroup(group, 1, "up")).toBeNull();
    expect(moveLinkInGroup(group, 3, "down")).toBeNull();
    expect(moveLinkInGroup(group, 99, "up")).toBeNull();
    expect(moveLinkInGroup(group, 4, "up")).toBeNull();
    expect(group.links.map((link) => link.id)).toEqual([1, 2, 3]);
  });
});
