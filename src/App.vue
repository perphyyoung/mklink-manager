<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import AlertBar from "./components/AlertBar.vue";
import AddLinkDialog from "./components/AddLinkDialog.vue";
import ConfirmBubble from "./components/ConfirmBubble.vue";
import HelpDialog from "./components/HelpDialog.vue";
import LinkTable from "./components/LinkTable.vue";
import RowMenu from "./components/RowMenu.vue";
import ToastBubble from "./components/ToastBubble.vue";
import { groupLinksBySource } from "./lib/group";
import { summarizeStates } from "./lib/state";
import type { AppInfo, LinkView } from "./lib/types";

interface AlertItem {
  id: number;
  message: string;
}

interface ToastItem {
  id: number;
  message: string;
  tone: "ok" | "error";
}

interface MenuState {
  x: number;
  y: number;
  link: LinkView;
  sourcePath: string;
}

interface ConfirmState {
  link: LinkView;
  x: number;
  y: number;
}

const buttonClass =
  "rounded border border-slate-600 px-3 py-1.5 text-sm text-slate-200 hover:border-sky-500 disabled:cursor-not-allowed disabled:opacity-40";

const info = ref<AppInfo | null>(null);
const views = ref<LinkView[]>([]);
const busy = ref(false);
const selectedId = ref<number | null>(null);
const alerts = ref<AlertItem[]>([]);
const toasts = ref<ToastItem[]>([]);
const addOpen = ref(false);
const addPrefillSource = ref<string | null>(null);
const helpOpen = ref(false);
const menuState = ref<MenuState | null>(null);
const confirmState = ref<ConfirmState | null>(null);
const deleteButtonRef = ref<HTMLButtonElement | null>(null);
let nextId = 1;

const groups = computed(() => groupLinksBySource(views.value));
const stats = computed(() => summarizeStates(views.value));
const selectedLink = computed(
  () => views.value.find((link) => link.id === selectedId.value) ?? null,
);

function toMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  return raw.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, "");
}

function nextKey(): number {
  const value = nextId;
  nextId += 1;
  return value;
}

function pushAlert(message: string): void {
  alerts.value = [...alerts.value, { id: nextKey(), message }];
}

function dismissAlert(id: number): void {
  alerts.value = alerts.value.filter((alert) => alert.id !== id);
}

function pushToast(message: string, tone: "ok" | "error" = "ok"): void {
  const id = nextKey();
  toasts.value = [...toasts.value, { id, message, tone }];
  window.setTimeout(() => {
    toasts.value = toasts.value.filter((toast) => toast.id !== id);
  }, 1500);
}

async function refresh(silent = false): Promise<void> {
  if (busy.value) return;
  busy.value = true;
  try {
    const next = await window.api.refreshLinks();
    views.value = next;
    if (selectedId.value !== null && !next.some((link) => link.id === selectedId.value)) {
      selectedId.value = null;
    }
    if (!silent) pushToast("已校验 / 刷新");
  } catch (error) {
    pushAlert(`刷新失败：${toMessage(error)}`);
  } finally {
    busy.value = false;
  }
}

async function loadInfo(): Promise<void> {
  try {
    const result = await window.api.info();
    info.value = result;
    if (result.startupWarning) pushAlert(result.startupWarning);
  } catch (error) {
    pushAlert(`读取应用信息失败：${toMessage(error)}`);
  }
}

function selectLink(id: number): void {
  selectedId.value = id;
}

async function openLink(link: LinkView): Promise<void> {
  try {
    await window.api.openLink(link.id);
  } catch (error) {
    pushAlert(`打开失败：${toMessage(error)}`);
  }
}

async function revealLink(link: LinkView): Promise<void> {
  try {
    await window.api.revealLink(link.id);
  } catch (error) {
    pushAlert(`定位失败：${toMessage(error)}`);
  }
}

async function copyText(text: string, okMessage: string): Promise<void> {
  try {
    await window.api.copyText(text);
    pushToast(okMessage);
  } catch (error) {
    pushAlert(`复制失败：${toMessage(error)}`);
  }
}

function openAddDialog(prefill: string | null): void {
  addPrefillSource.value = prefill;
  addOpen.value = true;
}

function onCreated(view: LinkView): void {
  addOpen.value = false;
  views.value = [...views.value, view].toSorted((a, b) => a.id - b.id);
  selectedId.value = view.id;
  pushToast("已创建链接");
}

function openMenu(payload: MenuState): void {
  selectedId.value = payload.link.id;
  menuState.value = payload;
}

function onMenuAction(action: string): void {
  const menu = menuState.value;
  if (!menu) return;
  const anchor = { x: menu.x, y: menu.y };
  menuState.value = null;
  const { link, sourcePath } = menu;
  switch (action) {
    case "open":
      void openLink(link);
      break;
    case "copy-target":
      void copyText(link.targetPath, "已复制 Target 路径");
      break;
    case "copy-source":
      void copyText(sourcePath, "已复制 Source 路径");
      break;
    case "reveal":
      void revealLink(link);
      break;
    case "refresh":
      void refresh();
      break;
    case "delete":
      askDelete(link, anchor);
      break;
    default:
      break;
  }
}

function askDelete(link: LinkView, anchor?: { x: number; y: number }): void {
  menuState.value = null;
  const rect = deleteButtonRef.value?.getBoundingClientRect();
  const x = anchor?.x ?? (rect ? rect.left + rect.width / 2 : window.innerWidth - 200);
  const y = anchor?.y ?? (rect ? rect.top : window.innerHeight - 120);
  confirmState.value = { link, x, y };
}

async function confirmDelete(): Promise<void> {
  const pending = confirmState.value;
  if (!pending) return;
  confirmState.value = null;
  busy.value = true;
  try {
    const result = await window.api.deleteLink(pending.link.id);
    views.value = views.value.filter((link) => link.id !== pending.link.id);
    if (selectedId.value === pending.link.id) selectedId.value = null;
    pushToast(result.removed === "record" ? "已删除记录" : "已删除链接");
  } catch (error) {
    pushAlert(`删除失败：${toMessage(error)}`);
  } finally {
    busy.value = false;
  }
}

function openSelected(): void {
  const link = selectedLink.value;
  if (link) void openLink(link);
}

function deleteSelected(): void {
  const link = selectedLink.value;
  if (link) askDelete(link);
}

async function elevateApp(): Promise<void> {
  try {
    await window.api.elevate();
  } catch (error) {
    pushAlert(`提权重启失败：${toMessage(error)}`);
  }
}

async function exportLinks(): Promise<void> {
  if (busy.value) return;
  busy.value = true;
  try {
    const result = await window.api.exportLinks();
    if ("cancelled" in result) return;
    pushToast(`已导出 ${result.exported} 条到 ${result.path}`);
  } catch (error) {
    pushAlert(`导出失败：${toMessage(error)}`);
  } finally {
    busy.value = false;
  }
}

async function importLinks(): Promise<void> {
  if (busy.value) return;
  busy.value = true;
  try {
    const result = await window.api.importLinks();
    busy.value = false;
    if ("cancelled" in result) return;
    pushToast(
      `导入完成：新增 ${result.added}，更新 ${result.updated}，跳过 ${result.unchanged}，冲突 ${result.conflicts}，无效 ${result.invalid}`,
    );
    for (const warning of result.warnings) pushAlert(warning);
    await refresh(true);
  } catch (error) {
    pushAlert(`导入失败：${toMessage(error)}`);
  } finally {
    busy.value = false;
  }
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    tag === "BUTTON" ||
    tag === "A" ||
    target.isContentEditable
  );
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== "Delete" && event.key !== "Enter") return;
  if (addOpen.value || helpOpen.value || menuState.value || confirmState.value) return;
  if (isEditableTarget(event.target)) return;
  const link = selectedLink.value;
  if (!link) return;
  event.preventDefault();
  if (event.key === "Delete") {
    askDelete(link);
  } else {
    void openLink(link);
  }
}

onMounted(async () => {
  await refresh(true);
  await loadInfo();
  window.addEventListener("keydown", onKeydown);
  void window.api.log("info", "[ui] 应用已启动");
});

onUnmounted(() => {
  window.removeEventListener("keydown", onKeydown);
});
</script>

<template>
  <div class="flex h-full flex-col overflow-hidden">
    <header class="flex shrink-0 flex-col gap-1 border-b border-slate-800 px-4 py-3">
      <div class="flex items-center justify-between gap-4">
        <h1 class="text-lg font-semibold text-slate-100">符号链接管理器</h1>
        <span
          data-testid="admin-status"
          class="flex items-center gap-1.5 text-xs"
          :class="info?.isAdmin ? 'text-emerald-400' : 'text-amber-400'"
        >
          <span
            class="inline-block h-2 w-2 shrink-0 rounded-full"
            :class="info?.isAdmin ? 'bg-emerald-400' : 'bg-amber-400'"
          ></span>
          {{
            info?.isAdmin
              ? "已以管理员身份运行"
              : "未以管理员运行：目录联接可用，其他类型链接可能需要提升"
          }}
        </span>
      </div>
      <p class="text-xs text-slate-400">
        Source（源）= 已存在的真实文件/文件夹　→　Target（目标）= 要新建的链接路径（不能已存在）
      </p>
    </header>

    <main class="min-h-0 flex-1 overflow-auto">
      <LinkTable
        :groups="groups"
        :selected-id="selectedId"
        @select="selectLink"
        @open="openLink"
        @menu="openMenu"
        @add-same-source="openAddDialog"
      />
    </main>

    <footer class="flex shrink-0 flex-col gap-2 border-t border-slate-800 bg-slate-900 px-4 py-3">
      <div class="flex flex-wrap items-center gap-2">
        <button type="button" :class="buttonClass" :disabled="busy" @click="openAddDialog(null)">
          添加链接
        </button>
        <button
          type="button"
          :class="buttonClass"
          :disabled="!selectedLink || busy"
          @click="openSelected"
        >
          打开链接
        </button>
        <button type="button" :class="buttonClass" :disabled="busy" @click="refresh()">
          校验 / 刷新
        </button>
        <button
          ref="deleteButtonRef"
          type="button"
          :class="buttonClass"
          :disabled="!selectedLink || busy"
          @click="deleteSelected"
        >
          删除链接
        </button>
        <button type="button" :class="buttonClass" @click="helpOpen = true">使用说明</button>
        <button type="button" :class="buttonClass" :disabled="busy" @click="exportLinks">
          全量导出
        </button>
        <button type="button" :class="buttonClass" :disabled="busy" @click="importLinks">
          增量导入
        </button>
        <button
          v-if="info && !info.isAdmin"
          type="button"
          :class="buttonClass"
          :disabled="busy"
          @click="elevateApp"
        >
          以管理员身份重启
        </button>
      </div>
      <p class="text-xs text-slate-400" data-testid="status-bar">
        共 {{ groups.length }} 个 Source · {{ stats.total }} 条链接　|　正常 {{ stats.ok }}　|　异常
        {{ stats.bad }}　|　配置：{{ info?.dbPath ?? "—" }}
      </p>
    </footer>

    <AlertBar :alerts="alerts" @dismiss="dismissAlert" />
    <ToastBubble :toasts="toasts" />
    <HelpDialog v-if="helpOpen" @close="helpOpen = false" />
    <RowMenu
      v-if="menuState"
      :x="menuState.x"
      :y="menuState.y"
      @action="onMenuAction"
      @close="menuState = null"
    />
    <ConfirmBubble
      v-if="confirmState"
      :link="confirmState.link"
      :x="confirmState.x"
      :y="confirmState.y"
      @cancel="confirmState = null"
      @confirm="confirmDelete"
    />
    <AddLinkDialog
      v-if="addOpen"
      :prefill-source="addPrefillSource"
      @close="addOpen = false"
      @created="onCreated"
    />
  </div>
</template>
