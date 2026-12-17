<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import type { LinkView } from "../lib/types";

const props = defineProps<{
  link: LinkView;
  x: number;
  y: number;
  mode: "delete" | "remove-record";
}>();
const emit = defineEmits<{ cancel: []; confirm: [] }>();

const BUBBLE_WIDTH = 384;
const BUBBLE_HEIGHT = 280;
const cancelRef = ref<HTMLButtonElement | null>(null);

const isRemoveRecord = computed(() => props.mode === "remove-record");
const isMissing = computed(() => props.link.state === "Missing");
const title = computed(() => {
  if (isRemoveRecord.value) return "移除条目";
  return isMissing.value ? "链接已不存在" : "确认删除";
});
const message = computed(() => {
  if (isRemoveRecord.value) {
    return `移除条目只会删除本应用中的记录，不会删除实际链接、Target 路径上的任何内容，也不会删除 Source。\n\nTarget：${props.link.targetPath}\nSource：${props.link.sourcePath || "（未记录 Source）"}\n\n移除后本应用不再追踪这条记录。`;
  }
  return isMissing.value
    ? `链接已经不存在：\n${props.link.targetPath}\n\n是否只删除这条记录？`
    : `确定删除这个链接吗？\n\nTarget：${props.link.targetPath}\nSource：${props.link.sourcePath || "（未记录 Source）"}\n\n只会删除链接本身，不会删除 Source 里的任何内容。`;
});
const confirmLabel = computed(() => {
  if (isRemoveRecord.value) return "移除条目";
  return isMissing.value ? "删除记录" : "删除链接";
});

const position = computed(() => ({
  left: Math.min(Math.max(8, props.x), Math.max(8, window.innerWidth - BUBBLE_WIDTH - 8)),
  top: Math.min(Math.max(8, props.y + 8), Math.max(8, window.innerHeight - BUBBLE_HEIGHT - 8)),
}));

function onKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape") emit("cancel");
}

onMounted(() => {
  window.addEventListener("keydown", onKeydown);
  cancelRef.value?.focus();
});

onUnmounted(() => window.removeEventListener("keydown", onKeydown));
</script>

<template>
  <div class="fixed inset-0 z-50" @click.self="emit('cancel')">
    <div
      role="alertdialog"
      :aria-label="isRemoveRecord ? '移除条目' : '确认删除'"
      class="absolute w-96 rounded border border-slate-700 bg-slate-900 p-3 shadow-xl"
      :style="{ left: position.left + 'px', top: position.top + 'px' }"
    >
      <h2 class="text-sm font-semibold text-slate-100">{{ title }}</h2>
      <p class="mt-2 whitespace-pre-line text-xs text-slate-300">{{ message }}</p>
      <div class="mt-3 flex justify-end gap-2">
        <button
          ref="cancelRef"
          type="button"
          class="rounded border border-slate-600 px-3 py-1 text-xs text-slate-200 hover:border-sky-500"
          @click="emit('cancel')"
        >
          取消
        </button>
        <button
          type="button"
          class="rounded border border-red-600 bg-red-950/60 px-3 py-1 text-xs text-red-100 hover:bg-red-900/60"
          @click="emit('confirm')"
        >
          {{ confirmLabel }}
        </button>
      </div>
    </div>
  </div>
</template>
