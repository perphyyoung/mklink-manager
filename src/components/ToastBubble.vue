<script setup lang="ts">
interface ToastItem {
  id: number;
  message: string;
  tone: "ok" | "error";
}

defineProps<{ toasts: ToastItem[] }>();
</script>

<template>
  <div class="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2">
    <div
      v-for="toast in toasts"
      :key="toast.id"
      role="status"
      class="rounded border px-3 py-1.5 text-sm shadow"
      :class="
        toast.tone === 'error'
          ? 'border-red-700 bg-red-950 text-red-100'
          : 'border-slate-700 bg-slate-900 text-slate-100'
      "
    >
      {{ toast.message }}
    </div>
  </div>
</template>
