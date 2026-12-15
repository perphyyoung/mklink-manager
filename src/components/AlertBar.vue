<script setup lang="ts">
interface AlertItem {
  id: number;
  message: string;
}

defineProps<{ alerts: AlertItem[] }>();
const emit = defineEmits<{ dismiss: [id: number] }>();
</script>

<template>
  <div
    class="pointer-events-none fixed inset-x-0 top-2 z-40 mx-auto flex max-w-2xl flex-col gap-2 px-4"
  >
    <div
      v-for="alert in alerts"
      :key="alert.id"
      role="alert"
      class="pointer-events-auto flex items-start gap-3 rounded border border-red-700 bg-red-950/95 px-3 py-2 text-sm text-red-100 shadow-lg"
    >
      <p class="min-w-0 flex-1 whitespace-pre-line">{{ alert.message }}</p>
      <button
        type="button"
        class="shrink-0 rounded border border-red-600 px-2 py-0.5 text-xs text-red-100 hover:border-red-400"
        @click="emit('dismiss', alert.id)"
      >
        关闭
      </button>
    </div>
  </div>
</template>
