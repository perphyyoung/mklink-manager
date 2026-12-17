import { canonicalSourceKey, stripTrailingSeparator } from "./path";
import type { LinkView } from "./types";

export interface LinkGroup {
  key: string;
  sourcePath: string;
  links: LinkView[];
}

export type SourceSortMode = "original" | "asc" | "desc";

export const SOURCE_SORT_STORAGE_KEY = "mkl.sourceSort";

export function parseSourceSortMode(raw: string | null): SourceSortMode {
  return raw === "asc" || raw === "desc" ? raw : "original";
}

export function serializeSourceSortMode(mode: SourceSortMode): string | null {
  return mode === "original" ? null : mode;
}

export function nextSourceSort(mode: SourceSortMode): SourceSortMode {
  if (mode === "original") return "asc";
  if (mode === "asc") return "desc";
  return "original";
}

/**
 * 按 Source 分组排序：original 保持首次出现顺序；asc / desc 用自然排序忽略大小写，
 * 空 Source 组始终排在最后；组内 links 顺序不变，返回新数组。
 */
export function sortSourceGroups(groups: LinkGroup[], mode: SourceSortMode): LinkGroup[] {
  if (mode === "original") return groups;
  const direction = mode === "asc" ? 1 : -1;
  return groups
    .map((group, index) => ({ group, index }))
    .toSorted((a, b) => {
      const aEmpty = a.group.key === "";
      const bEmpty = b.group.key === "";
      if (aEmpty !== bEmpty) return aEmpty ? 1 : -1;
      const cmp = a.group.sourcePath.localeCompare(b.group.sourcePath, "zh-CN", {
        numeric: true,
        sensitivity: "base",
      });
      if (cmp !== 0) return cmp * direction;
      return a.index - b.index;
    })
    .map(({ group }) => group);
}

/**
 * 按规范化 sourcePath 分组：组顺序沿用记录首次出现顺序，组内按创建时间升序（时间相同按 id）。
 */
export function groupLinksBySource(views: LinkView[]): LinkGroup[] {
  const groups = new Map<string, LinkGroup>();
  for (const link of views) {
    const key = canonicalSourceKey(link.sourcePath);
    let group = groups.get(key);
    if (!group) {
      group = { key, sourcePath: stripTrailingSeparator(link.sourcePath.trim()), links: [] };
      groups.set(key, group);
    }
    group.links.push(link);
  }
  for (const group of groups.values()) {
    group.links.sort((a, b) => a.createTime.localeCompare(b.createTime) || a.id - b.id);
  }
  return Array.from(groups.values());
}
