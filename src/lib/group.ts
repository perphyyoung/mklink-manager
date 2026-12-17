import { canonicalSourceKey, stripTrailingSeparator } from "./path";
import type { LinkView } from "./types";

export interface LinkGroup {
  key: string;
  sourcePath: string;
  links: LinkView[];
}

export type SourceSortMode = "original" | "asc" | "desc";

export const SOURCE_SORT_STORAGE_KEY = "mkl.sourceSort";

export type TargetMoveDirection = "up" | "down";
export type TargetOrderMap = Record<string, number[]>;

export const TARGET_ORDER_STORAGE_KEY = "mkl.targetOrder";

const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export function parseSourceSortMode(raw: string | null): SourceSortMode {
  return raw === "asc" || raw === "desc" ? raw : "original";
}

export function serializeSourceSortMode(mode: SourceSortMode): string | null {
  return mode === "original" ? null : mode;
}

export function parseTargetOrder(raw: string | null): TargetOrderMap {
  if (raw === null || raw.trim() === "") return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return {};
  const result: TargetOrderMap = {};
  for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (UNSAFE_KEYS.has(key) || !Array.isArray(value)) continue;
    const seen = new Set<number>();
    const ids: number[] = [];
    for (const item of value) {
      if (typeof item !== "number" || !Number.isInteger(item) || item <= 0 || seen.has(item)) {
        continue;
      }
      seen.add(item);
      ids.push(item);
    }
    if (ids.length > 0) result[key] = ids;
  }
  return result;
}

export function serializeTargetOrder(map: TargetOrderMap): string | null {
  const cleaned: TargetOrderMap = {};
  for (const [key, ids] of Object.entries(map)) {
    if (UNSAFE_KEYS.has(key)) continue;
    const seen = new Set<number>();
    const valid: number[] = [];
    for (const item of ids) {
      if (typeof item === "number" && Number.isInteger(item) && item > 0 && !seen.has(item)) {
        seen.add(item);
        valid.push(item);
      }
    }
    if (valid.length > 0) cleaned[key] = valid;
  }
  if (Object.keys(cleaned).length === 0) return null;
  return JSON.stringify(cleaned);
}

export function applyTargetOrder(groups: LinkGroup[], orderMap: TargetOrderMap): LinkGroup[] {
  return groups.map((group) => {
    const stored = orderMap[group.key];
    if (!stored || stored.length === 0) return group;
    const byId = new Map(group.links.map((link) => [link.id, link]));
    const ordered: LinkView[] = [];
    for (const id of stored) {
      const link = byId.get(id);
      if (link) {
        ordered.push(link);
        byId.delete(id);
      }
    }
    if (ordered.length === 0) return group;
    for (const link of group.links) {
      if (byId.has(link.id)) ordered.push(link);
    }
    return { ...group, links: ordered };
  });
}

export function moveLinkInGroup(
  group: LinkGroup,
  linkId: number,
  direction: TargetMoveDirection,
): LinkGroup | null {
  const index = group.links.findIndex((link) => link.id === linkId);
  if (index < 0) return null;
  const nextIndex = direction === "up" ? index - 1 : index + 1;
  if (nextIndex < 0 || nextIndex >= group.links.length) return null;
  const links = group.links.slice();
  const [moved] = links.splice(index, 1);
  links.splice(nextIndex, 0, moved);
  return { ...group, links };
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
