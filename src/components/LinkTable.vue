<script setup lang="ts">
import { computed, ref } from "vue";
import {
  applyTargetOrder,
  moveLinkInGroup,
  nextSourceSort,
  parseSourceSortMode,
  parseTargetOrder,
  serializeSourceSortMode,
  serializeTargetOrder,
  sortSourceGroups,
  SOURCE_SORT_STORAGE_KEY,
  TARGET_ORDER_STORAGE_KEY,
  type LinkGroup,
  type SourceSortMode,
  type TargetMoveDirection,
  type TargetOrderMap,
} from "../lib/group";
import { linkKindText, linkStateTone, sourceDisplayPath } from "../lib/state";
import type { LinkStateCode, LinkView } from "../lib/types";
import PathText from "./PathText.vue";

const props = defineProps<{ groups: LinkGroup[]; selectedId: number | null }>();
const emit = defineEmits<{
  select: [id: number];
  edit: [link: LinkView];
  menu: [payload: { x: number; y: number; link: LinkView; sourcePath: string }];
  addSameSource: [sourcePath: string];
}>();

function loadSourceSort(): SourceSortMode {
  try {
    return parseSourceSortMode(localStorage.getItem(SOURCE_SORT_STORAGE_KEY));
  } catch {
    return "original";
  }
}

function saveSourceSort(mode: SourceSortMode): void {
  try {
    const value = serializeSourceSortMode(mode);
    if (value === null) localStorage.removeItem(SOURCE_SORT_STORAGE_KEY);
    else localStorage.setItem(SOURCE_SORT_STORAGE_KEY, value);
  } catch {
    /* 存储不可用时保留本次会话排序 */
  }
}

function loadTargetOrder(): TargetOrderMap {
  try {
    return parseTargetOrder(localStorage.getItem(TARGET_ORDER_STORAGE_KEY));
  } catch {
    return {};
  }
}

function saveTargetOrder(map: TargetOrderMap): void {
  try {
    const value = serializeTargetOrder(map);
    if (value === null) localStorage.removeItem(TARGET_ORDER_STORAGE_KEY);
    else localStorage.setItem(TARGET_ORDER_STORAGE_KEY, value);
  } catch {
    /* 存储不可用时保留本次会话顺序 */
  }
}

const sourceSort = ref<SourceSortMode>(loadSourceSort());
const targetOrder = ref<TargetOrderMap>(loadTargetOrder());
const orderedGroups = computed(() => applyTargetOrder(props.groups, targetOrder.value));
const displayGroups = computed(() => sortSourceGroups(orderedGroups.value, sourceSort.value));
const sourceAriaSort = computed(() =>
  sourceSort.value === "asc" ? "ascending" : sourceSort.value === "desc" ? "descending" : "none",
);

function toggleSourceSort(): void {
  const next = nextSourceSort(sourceSort.value);
  sourceSort.value = next;
  saveSourceSort(next);
}

function moveTarget(group: LinkGroup, link: LinkView, direction: TargetMoveDirection): void {
  const moved = moveLinkInGroup(group, link.id, direction);
  if (!moved) return;
  const next: TargetOrderMap = {
    ...targetOrder.value,
    [group.key]: moved.links.map((item) => item.id),
  };
  targetOrder.value = next;
  saveTargetOrder(next);
}

function stopRowEvent(event: Event): void {
  event.stopPropagation();
}

function rowClass(link: LinkView): string {
  return link.id === props.selectedId ? "bg-sky-950/60" : "hover:bg-slate-900/60";
}

function rowDividerClass(group: LinkGroup, index: number, groupIndex: number): string {
  const classes: string[] = [];
  if (index === 0 && groupIndex > 0) classes.push("border-t border-t-slate-700");
  if (index < group.links.length - 1) classes.push("border-b border-b-slate-800");
  return classes.join(" ");
}

function toneDotClass(state: LinkStateCode): string {
  const tone = linkStateTone(state);
  if (tone === "ok") return "bg-emerald-400";
  if (tone === "warn") return "bg-amber-400";
  return "bg-red-400";
}

function toneTextClass(state: LinkStateCode): string {
  const tone = linkStateTone(state);
  if (tone === "ok") return "text-emerald-400";
  if (tone === "warn") return "text-amber-400";
  return "text-red-400";
}

function kindText(link: LinkView): string {
  return linkKindText(link);
}

function sourceText(sourcePath: string): string {
  return sourceDisplayPath(sourcePath);
}
</script>

<template>
  <table
    class="w-full table-fixed border-collapse text-sm"
    :class="groups.length > 0 ? 'border-b border-b-slate-800' : ''"
  >
    <colgroup>
      <col class="w-24" />
      <col />
      <col />
      <col class="w-32" />
      <col class="w-44" />
    </colgroup>
    <thead>
      <tr>
        <th
          scope="col"
          class="sticky top-0 z-10 border-r border-b border-b-slate-700 border-r-slate-800 bg-slate-900 px-3 py-2 text-center text-xs font-medium text-slate-400"
        >
          状态
        </th>
        <th
          scope="col"
          :aria-sort="sourceAriaSort"
          class="sticky top-0 z-10 border-r border-b border-b-slate-700 border-r-slate-800 bg-slate-900 px-3 py-2 text-center text-xs font-medium text-slate-400"
        >
          <button
            type="button"
            aria-label="Source 排序"
            data-testid="source-sort-button"
            :data-sort-state="sourceSort"
            class="inline-flex items-center justify-center gap-1 rounded px-1 py-0.5 text-xs font-medium text-slate-400 hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
            @click="toggleSourceSort"
          >
            <span>Source（源路径 / 真实数据）</span>
            <span
              class="inline-flex shrink-0 items-center"
              :class="sourceSort === 'original' ? 'text-slate-500' : 'text-sky-300'"
            >
              <svg
                v-if="sourceSort === 'asc'"
                class="h-3.5 w-3.5 shrink-0"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                stroke-width="1.6"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M8 13V3M4.5 6.5L8 3l3.5 3.5" />
              </svg>
              <svg
                v-else-if="sourceSort === 'desc'"
                class="h-3.5 w-3.5 shrink-0"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                stroke-width="1.6"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M8 3v10M4.5 9.5L8 13l3.5-3.5" />
              </svg>
              <svg
                v-else
                class="h-3.5 w-3.5 shrink-0"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                stroke-width="1.6"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path
                  d="M5 3.5L2.5 6M5 3.5L7.5 6M5 3.5v9M11 12.5l2.5-2.5M11 12.5L8.5 10M11 12.5v-9"
                />
              </svg>
            </span>
          </button>
        </th>
        <th
          scope="col"
          class="sticky top-0 z-10 border-r border-b border-b-slate-700 border-r-slate-800 bg-slate-900 px-3 py-2 text-center text-xs font-medium text-slate-400"
        >
          Target（链接路径 / 新建）
        </th>
        <th
          scope="col"
          class="sticky top-0 z-10 border-r border-b border-b-slate-700 border-r-slate-800 bg-slate-900 px-3 py-2 text-center text-xs font-medium text-slate-400"
        >
          类型
        </th>
        <th
          scope="col"
          class="sticky top-0 z-10 border-b border-b-slate-700 bg-slate-900 px-3 py-2 text-center text-xs font-medium text-slate-400"
        >
          创建时间
        </th>
      </tr>
    </thead>
    <tbody v-if="displayGroups.length === 0">
      <tr>
        <td colspan="5" class="px-3 py-10 text-center text-sm text-slate-500">
          暂无链接记录，点击“添加链接”创建
        </td>
      </tr>
    </tbody>
    <tbody v-for="(group, groupIndex) in displayGroups" v-else :key="group.key">
      <tr
        v-for="(link, index) in group.links"
        :key="link.id"
        data-testid="link-row"
        :aria-selected="link.id === selectedId ? 'true' : 'false'"
        class="cursor-pointer"
        :class="[rowClass(link), rowDividerClass(group, index, groupIndex)]"
        @click="emit('select', link.id)"
        @dblclick="emit('edit', link)"
        @contextmenu.prevent="
          emit('menu', {
            x: $event.clientX,
            y: $event.clientY,
            link,
            sourcePath: group.sourcePath,
          })
        "
      >
        <td class="border-r border-r-slate-800 px-3 py-2 text-center align-top">
          <span class="inline-flex items-center gap-1.5" :title="link.message || link.stateText">
            <span
              class="inline-block h-2 w-2 shrink-0 rounded-full"
              :class="toneDotClass(link.state)"
            ></span>
            <span class="truncate font-medium" :class="toneTextClass(link.state)">{{
              link.stateText
            }}</span>
          </span>
        </td>
        <td
          v-if="index === 0"
          :rowspan="group.links.length"
          data-testid="source-cell"
          class="border-r border-r-slate-800 bg-slate-900/50 px-3 py-2 align-top"
        >
          <div class="group flex items-center gap-1">
            <PathText
              class="min-w-0 flex-1 font-medium"
              :text="sourceText(group.sourcePath)"
              :tone="group.sourcePath.trim() === '' ? 'muted' : 'source'"
              :title="sourceText(group.sourcePath)"
            />
            <button
              v-if="group.key !== ''"
              type="button"
              aria-label="添加同源链接"
              title="添加同源链接"
              class="pointer-events-none inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-slate-400 opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100 hover:bg-slate-800 hover:text-sky-300 focus-visible:outline-2 focus-visible:outline-sky-500 motion-reduce:transition-none"
              @click.stop="emit('addSameSource', group.sourcePath)"
            >
              <svg
                viewBox="0 0 16 16"
                class="h-4 w-4"
                fill="none"
                stroke="currentColor"
                stroke-width="1.75"
                stroke-linecap="round"
                aria-hidden="true"
              >
                <path d="M8 3.5v9M3.5 8h9" />
              </svg>
            </button>
          </div>
        </td>
        <td
          class="group/target border-r border-r-slate-800 px-3 py-2 align-top"
          data-testid="target-cell"
        >
          <div class="flex items-start gap-1">
            <div class="min-w-0 flex-1" :title="link.targetPath">
              <PathText :text="link.targetPath" tone="target" />
            </div>
            <div
              v-if="group.links.length > 1"
              data-testid="target-actions"
              class="pointer-events-none flex w-[52px] shrink-0 items-center justify-end gap-0.5 opacity-0 transition-opacity group-hover/target:pointer-events-auto group-hover/target:opacity-100 group-focus-within/target:pointer-events-auto group-focus-within/target:opacity-100 motion-reduce:transition-none"
            >
              <button
                type="button"
                aria-label="上移 Target"
                data-testid="move-target-up"
                :disabled="index === 0"
                class="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-slate-800 hover:text-sky-300 focus-visible:outline-2 focus-visible:outline-sky-500 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-slate-400"
                @click.stop="moveTarget(group, link, 'up')"
                @dblclick="stopRowEvent"
              >
                <svg
                  class="h-3.5 w-3.5"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.6"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <path d="M8 13V3M4.5 6.5L8 3l3.5 3.5" />
                </svg>
              </button>
              <button
                type="button"
                aria-label="下移 Target"
                data-testid="move-target-down"
                :disabled="index === group.links.length - 1"
                class="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-slate-800 hover:text-sky-300 focus-visible:outline-2 focus-visible:outline-sky-500 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-slate-400"
                @click.stop="moveTarget(group, link, 'down')"
                @dblclick="stopRowEvent"
              >
                <svg
                  class="h-3.5 w-3.5"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.6"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <path d="M8 3v10M4.5 9.5L8 13l3.5-3.5" />
                </svg>
              </button>
            </div>
          </div>
        </td>
        <td class="border-r border-r-slate-800 px-3 py-2 text-center align-top">
          <div class="truncate">{{ kindText(link) }}</div>
        </td>
        <td class="px-3 py-2 align-top">
          <div class="truncate">{{ link.createTime }}</div>
        </td>
      </tr>
    </tbody>
  </table>
</template>
