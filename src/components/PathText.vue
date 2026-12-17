<script setup lang="ts">
import { computed } from "vue";
import { splitPathTail } from "../lib/path";

const props = defineProps<{
  text: string;
  tone: "source" | "target" | "muted";
}>();

const parts = computed(() => {
  if (props.tone === "muted") return { prefix: props.text, leaf: "", suffix: "" };
  return splitPathTail(props.text);
});

const leafToneClass = computed(() => {
  if (props.tone === "source") return "text-emerald-200";
  if (props.tone === "target") return "text-cyan-200";
  return "";
});
</script>

<template>
  <span class="block truncate">
    <span :class="tone === 'muted' ? 'text-slate-400' : 'text-slate-300'">{{ parts.prefix }}</span
    ><span v-if="parts.leaf !== ''" :class="leafToneClass" data-testid="path-leaf">{{
      parts.leaf
    }}</span
    ><span v-if="parts.suffix !== ''" class="text-slate-300">{{ parts.suffix }}</span>
  </span>
</template>
