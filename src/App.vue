<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import AlertBar from "./components/AlertBar.vue";
import ConfirmBubble from "./components/ConfirmBubble.vue";
import HelpDialog from "./components/HelpDialog.vue";
import LinkDialog from "./components/LinkDialog.vue";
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

type ToastTone = "ok" | "warn" | "error" | "info";

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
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
  mode: "delete" | "remove-record";
}

const buttonBase =
  "inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900 disabled:cursor-not-allowed disabled:opacity-40";
const primaryButtonClass = `${buttonBase} border-sky-400 bg-sky-400 font-medium text-slate-950 hover:border-sky-300 hover:bg-sky-300`;
const checkButtonClass = `${buttonBase} border-sky-700/70 bg-sky-950/30 text-sky-100 hover:border-sky-400 hover:bg-sky-950/50`;
const dataButtonClass = `${buttonBase} border-emerald-700/70 bg-emerald-950/30 text-emerald-100 hover:border-emerald-400 hover:bg-emerald-950/55`;
const ghostButtonClass = `${buttonBase} border-transparent text-slate-400 hover:border-slate-700 hover:bg-slate-800/60 hover:text-slate-100`;
const elevateButtonClass = `${buttonBase} border-amber-600/70 bg-amber-950/30 text-amber-100 hover:border-amber-400 hover:bg-amber-950/55`;

const appVersion = `v${APP_VERSION}`;

const info = ref<AppInfo | null>(null);
const views = ref<LinkView[]>([]);
const busy = ref(false);
const selectedId = ref<number | null>(null);
const alerts = ref<AlertItem[]>([]);
const toasts = ref<ToastItem[]>([]);
const addOpen = ref(false);
const addPrefillSource = ref<string | null>(null);
const editLink = ref<LinkView | null>(null);
const helpOpen = ref(false);
const menuState = ref<MenuState | null>(null);
const confirmState = ref<ConfirmState | null>(null);
let nextId = 1;

const groups = computed(() => groupLinksBySource(views.value));
const stats = computed(() => summarizeStates(views.value));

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

function pushToast(message: string, tone: ToastTone = "ok"): void {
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
    pushAlert(`打开 Target 失败：${toMessage(error)}`);
  }
}

async function openSourceLink(link: LinkView): Promise<void> {
  try {
    await window.api.openSourceLink(link.id);
  } catch (error) {
    pushAlert(`打开 Source 失败：${toMessage(error)}`);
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
  editLink.value = null;
  addPrefillSource.value = prefill;
  addOpen.value = true;
}

function openEditDialog(link: LinkView): void {
  editLink.value = link;
  addPrefillSource.value = null;
  addOpen.value = true;
}

function closeLinkDialog(): void {
  addOpen.value = false;
  editLink.value = null;
  addPrefillSource.value = null;
}

function onSaved(view: LinkView): void {
  const existed = views.value.some((item) => item.id === view.id);
  closeLinkDialog();
  views.value = existed
    ? views.value.map((item) => (item.id === view.id ? view : item))
    : [...views.value, view].toSorted((a, b) => a.id - b.id);
  selectedId.value = view.id;
  pushToast(existed ? "已更新链接" : "已创建链接");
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
    case "edit":
      openEditDialog(link);
      break;
    case "open-target":
      void openLink(link);
      break;
    case "copy-target":
      void copyText(link.targetPath, "已复制 Target 路径");
      break;
    case "copy-source":
      void copyText(sourcePath, "已复制 Source 路径");
      break;
    case "open-source":
      void openSourceLink(link);
      break;
    case "refresh":
      void refresh();
      break;
    case "delete":
      askDelete(link, anchor, "delete");
      break;
    case "remove-record":
      askDelete(link, anchor, "remove-record");
      break;
    default:
      break;
  }
}

function askDelete(
  link: LinkView,
  anchor: { x: number; y: number },
  mode: "delete" | "remove-record",
): void {
  menuState.value = null;
  confirmState.value = { link, x: anchor.x, y: anchor.y, mode };
}

async function confirmDelete(): Promise<void> {
  const pending = confirmState.value;
  if (!pending) return;
  confirmState.value = null;
  const isRemoveRecord = pending.mode === "remove-record";
  busy.value = true;
  try {
    if (isRemoveRecord) {
      await window.api.removeRecord(pending.link.id);
    } else {
      const result = await window.api.deleteLink(pending.link.id);
      pushToast(result.removed === "record" ? "已删除记录" : "已删除链接");
    }
    views.value = views.value.filter((link) => link.id !== pending.link.id);
    if (selectedId.value === pending.link.id) selectedId.value = null;
    if (isRemoveRecord) pushToast("已移除条目");
  } catch (error) {
    pushAlert(`${isRemoveRecord ? "移除失败" : "删除失败"}：${toMessage(error)}`);
  } finally {
    busy.value = false;
  }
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
      result.conflicts > 0 || result.invalid > 0 ? "warn" : "ok",
    );
    for (const warning of result.warnings) pushAlert(warning);
    await refresh(true);
  } catch (error) {
    pushAlert(`导入失败：${toMessage(error)}`);
  } finally {
    busy.value = false;
  }
}

onMounted(async () => {
  await refresh(true);
  await loadInfo();
  void window.api.log("info", "[ui] 应用已启动");
});
</script>

<template>
  <div class="flex h-full flex-col overflow-hidden">
    <header class="flex shrink-0 flex-col gap-1 border-b border-slate-800 px-4 py-3">
      <div class="flex items-center justify-between gap-4">
        <div class="flex items-center gap-2">
          <h1 class="text-lg font-semibold text-slate-100">符号链接管理器</h1>
          <span data-testid="app-version" class="text-xs font-normal text-slate-400">{{
            appVersion
          }}</span>
        </div>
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
        @edit="openEditDialog"
        @menu="openMenu"
        @add-same-source="openAddDialog"
      />
    </main>

    <footer class="flex shrink-0 flex-col gap-2 border-t border-slate-800 bg-slate-900 px-4 py-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            :class="primaryButtonClass"
            :disabled="busy"
            @click="openAddDialog(null)"
          >
            添加链接
          </button>
          <button type="button" :class="checkButtonClass" :disabled="busy" @click="refresh()">
            校验 / 刷新
          </button>
          <button type="button" :class="dataButtonClass" :disabled="busy" @click="exportLinks">
            全量导出
          </button>
          <button type="button" :class="dataButtonClass" :disabled="busy" @click="importLinks">
            增量导入
          </button>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button type="button" :class="ghostButtonClass" @click="helpOpen = true">使用说明</button>
          <button
            v-if="info && !info.isAdmin"
            type="button"
            :class="elevateButtonClass"
            :disabled="busy"
            @click="elevateApp"
          >
            以管理员身份重启
          </button>
        </div>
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
      :mode="confirmState.mode"
      @cancel="confirmState = null"
      @confirm="confirmDelete"
    />
    <LinkDialog
      v-if="addOpen"
      :link="editLink"
      :prefill-source="addPrefillSource"
      @close="closeLinkDialog"
      @saved="onSaved"
    />
  </div>
</template>
