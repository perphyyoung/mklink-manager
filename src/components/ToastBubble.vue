<script setup lang="ts">
type ToastTone = "ok" | "warn" | "error" | "info";

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

defineProps<{ toasts: ToastItem[] }>();

const TONE_BOX: Record<ToastTone, string> = {
  ok: "border-emerald-700/80 bg-emerald-950/95 text-emerald-50",
  warn: "border-amber-700/80 bg-amber-950/95 text-amber-50",
  error: "border-red-700/80 bg-red-950/95 text-red-50",
  info: "border-sky-700/80 bg-sky-950/95 text-sky-50",
};

const TONE_BAR: Record<ToastTone, string> = {
  ok: "bg-emerald-400",
  warn: "bg-amber-400",
  error: "bg-red-400",
  info: "bg-sky-400",
};
</script>

<template>
  <div class="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2">
    <div
      v-for="toast in toasts"
      :key="toast.id"
      role="status"
      class="flex items-center gap-2 rounded-md border px-3.5 py-2 text-sm shadow-lg"
      :class="TONE_BOX[toast.tone]"
    >
      <span
        class="h-3.5 w-1 shrink-0 rounded-full"
        :class="TONE_BAR[toast.tone]"
        aria-hidden="true"
      ></span>
      <svg
        v-if="toast.tone === 'ok'"
        class="h-3.5 w-3.5 shrink-0"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M3.5 8.5l3 3 6-7" />
      </svg>
      <svg
        v-else-if="toast.tone === 'warn'"
        class="h-3.5 w-3.5 shrink-0"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M8 2.5l6 10.5H2L8 2.5zM8 6.5v3M8 11.2v.3" />
      </svg>
      <svg
        v-else-if="toast.tone === 'error'"
        class="h-3.5 w-3.5 shrink-0"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M4 4l8 8M12 4l-8 8" />
      </svg>
      <svg
        v-else
        class="h-3.5 w-3.5 shrink-0"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <circle cx="8" cy="8" r="6" />
        <path d="M8 7v4M8 5v.3" />
      </svg>
      <span>{{ toast.message }}</span>
    </div>
  </div>
</template>
