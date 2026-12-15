import { canonicalSourceKey, stripTrailingSeparator } from "./path";
import type { LinkView } from "./types";

export interface LinkGroup {
  key: string;
  sourcePath: string;
  links: LinkView[];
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
