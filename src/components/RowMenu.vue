<script setup lang="ts">
import { computed, onMounted, onUnmounted } from "vue";

const props = defineProps<{ x: number; y: number }>();
const emit = defineEmits<{ action: [action: string]; close: [] }>();

const MENU_WIDTH = 256;
const MENU_HEIGHT = 296;

const ITEMS: { action: string; label: string }[] = [
  { action: "edit", label: "编辑链接" },
  { action: "open-target", label: "打开 Target" },
  { action: "open-source", label: "打开 Source" },
  { action: "copy-target", label: "复制 Target（链接路径）" },
  { action: "copy-source", label: "复制 Source（源路径）" },
  { action: "refresh", label: "校验 / 刷新" },
  { action: "delete", label: "删除链接" },
  { action: "remove-record", label: "移除条目" },
];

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
      class="absolute w-64 rounded border border-slate-700 bg-slate-900 py-1 shadow-xl"
      :style="{ left: position.left + 'px', top: position.top + 'px' }"
      @click.stop
    >
      <button
        v-for="item in ITEMS"
        :key="item.action"
        type="button"
        role="menuitem"
        class="block w-full px-3 py-1.5 text-left text-sm text-slate-200 hover:bg-slate-800"
        @click="emit('action', item.action)"
      >
        {{ item.label }}
      </button>
    </div>
  </div>
</template>
