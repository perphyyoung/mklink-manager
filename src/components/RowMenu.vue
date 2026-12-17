<script setup lang="ts">
import { computed, onMounted, onUnmounted } from "vue";

const props = defineProps<{ x: number; y: number }>();
const emit = defineEmits<{ action: [action: string]; close: [] }>();

const MENU_WIDTH = 256;
const MENU_HEIGHT = 324;

type MenuTone =
  | "primary"
  | "target"
  | "source"
  | "copy-target"
  | "copy-source"
  | "check"
  | "warn"
  | "danger";

interface MenuItem {
  action: string;
  label: string;
  tone: MenuTone;
  separatorBefore?: boolean;
}

const ITEMS: MenuItem[] = [
  { action: "edit", label: "编辑链接", tone: "primary" },
  { action: "open-target", label: "打开 Target", tone: "target" },
  { action: "open-source", label: "打开 Source", tone: "source" },
  {
    action: "copy-target",
    label: "复制 Target（链接路径）",
    tone: "copy-target",
    separatorBefore: true,
  },
  { action: "copy-source", label: "复制 Source（源路径）", tone: "copy-source" },
  { action: "refresh", label: "校验 / 刷新", tone: "check" },
  { action: "remove-record", label: "移除条目", tone: "warn", separatorBefore: true },
  { action: "delete", label: "删除链接", tone: "danger" },
];

const TONE_DOT: Record<MenuTone, string> = {
  primary: "bg-sky-400",
  target: "bg-cyan-400",
  source: "bg-emerald-400",
  "copy-target": "bg-cyan-400/70",
  "copy-source": "bg-emerald-400/70",
  check: "bg-amber-400",
  warn: "bg-orange-400",
  danger: "bg-red-400",
};

const TONE_ITEM: Record<MenuTone, string> = {
  primary: "border-l-sky-400 text-sky-100 hover:bg-sky-950/50 focus-visible:bg-sky-950/50",
  target: "border-l-cyan-400 text-cyan-100 hover:bg-cyan-950/45 focus-visible:bg-cyan-950/45",
  source:
    "border-l-emerald-400 text-emerald-100 hover:bg-emerald-950/45 focus-visible:bg-emerald-950/45",
  "copy-target":
    "border-l-transparent text-slate-300 hover:bg-slate-800 hover:text-cyan-100 focus-visible:bg-slate-800 focus-visible:text-cyan-100",
  "copy-source":
    "border-l-transparent text-slate-300 hover:bg-slate-800 hover:text-emerald-100 focus-visible:bg-slate-800 focus-visible:text-emerald-100",
  check: "border-l-amber-400 text-amber-100 hover:bg-amber-950/40 focus-visible:bg-amber-950/40",
  warn: "border-l-orange-400 text-orange-100 hover:bg-orange-950/45 focus-visible:bg-orange-950/45",
  danger: "border-l-red-400 text-red-100 hover:bg-red-950/55 focus-visible:bg-red-950/55",
};

const position = computed(() => ({
  left: Math.min(Math.max(8, props.x), Math.max(8, window.innerWidth - MENU_WIDTH - 8)),
  top: Math.min(Math.max(8, props.y), Math.max(8, window.innerHeight - MENU_HEIGHT - 8)),
}));

function onKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape") emit("close");
}

onMounted(() => window.addEventListener("keydown", onKeydown));
onUnmounted(() => window.removeEventListener("keydown", onKeydown));
</script>

<template>
  <div class="fixed inset-0 z-40" @click="emit('close')" @contextmenu.prevent="emit('close')">
    <div
      role="menu"
      aria-label="链接操作"
      class="absolute w-64 rounded-md border border-slate-700/80 bg-slate-950/95 py-1 shadow-2xl"
      :style="{ left: position.left + 'px', top: position.top + 'px' }"
      @click.stop
    >
      <template v-for="item in ITEMS" :key="item.action">
        <div v-if="item.separatorBefore" role="separator" class="my-1 h-px bg-slate-800"></div>
        <button
          type="button"
          role="menuitem"
          class="flex w-full items-center gap-2 border-l-2 px-3 py-1.5 text-left text-sm transition-colors focus-visible:outline-none"
          :class="TONE_ITEM[item.tone]"
          @click="emit('action', item.action)"
        >
          <span
            class="inline-block h-1.5 w-1.5 shrink-0 rounded-full"
            :class="TONE_DOT[item.tone]"
            aria-hidden="true"
          ></span>
          {{ item.label }}
        </button>
      </template>
    </div>
  </div>
</template>
