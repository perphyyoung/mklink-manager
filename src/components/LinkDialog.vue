<script setup lang="ts">
import { computed, ref } from "vue";
import { combinePath, leafNameOfPath, splitParentAndName, validateLinkName } from "../lib/path";
import type { CreateInput, CreateWarning, LinkKindChoice, LinkView } from "../lib/types";

type UiKind = "auto" | "dirSymlink" | "junction" | "fileSymlink";

const props = defineProps<{
  link?: LinkView | null;
  prefillSource?: string | null;
}>();
const emit = defineEmits<{ close: []; saved: [view: LinkView] }>();

function uiKindOf(link: LinkView | null | undefined): UiKind {
  if (!link) return "auto";
  if (link.linkKind === "Junction") return "junction";
  return link.type === "File" ? "fileSymlink" : "dirSymlink";
}

const isEdit = computed(() => Boolean(props.link));
const initialTarget = props.link
  ? splitParentAndName(props.link.targetPath)
  : { parent: "", name: "" };
const sourcePath = ref(props.link?.sourcePath ?? props.prefillSource ?? "");
const targetParent = ref(initialTarget.parent);
const linkName = ref(initialTarget.name);
const uiKind = ref<UiKind>(uiKindOf(props.link));
const errors = ref<string[]>([]);
const warnings = ref<CreateWarning[]>([]);
const busy = ref(false);
const confirmWarnings = ref(false);
const pendingInput = ref<CreateInput | null>(null);
const nameInput = ref<HTMLInputElement | null>(null);

const sourceLeaf = computed(() => leafNameOfPath(sourcePath.value));

const preview = computed(() => {
  const parent = targetParent.value.trim();
  const name = linkName.value.trim();
  if (parent === "" && name === "") return "—";
  const combined = combinePath(parent, name);
  return combined === "" ? "—" : combined;
});

function fillNameFromSource(): void {
  const leaf = sourceLeaf.value;
  if (leaf === "") return;
  linkName.value = leaf;
  nameInput.value?.focus();
}

const typeHint = computed(() => {
  switch (uiKind.value) {
    case "dirSymlink":
      return "目录符号链接：可指向文件夹，通常需要管理员权限或开发者模式。";
    case "junction":
      return "Junction：不需要管理员，兼容性最好，只能链接本地文件夹。";
    case "fileSymlink":
      return "文件符号链接：只能链接文件，通常需要管理员权限或开发者模式。";
    default:
      return "自动：文件夹用 Junction（无需管理员），文件用符号链接。";
  }
});

function toApiKind(kind: UiKind): LinkKindChoice {
  if (kind === "junction") return "Junction";
  if (kind === "dirSymlink" || kind === "fileSymlink") return "SymbolicLink";
  return "auto";
}

function errorText(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  return raw.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, "");
}

function closeDialog(): void {
  if (busy.value) return;
  emit("close");
}

async function pickSource(mode: "sourceDir" | "sourceFile"): Promise<void> {
  try {
    const picked = await window.api.pickPath(mode);
    if (picked) sourcePath.value = picked;
  } catch (error) {
    errors.value = [errorText(error)];
  }
}

async function pickTargetParent(): Promise<void> {
  try {
    const picked = await window.api.pickPath("targetParent");
    if (picked) targetParent.value = picked;
  } catch (error) {
    errors.value = [errorText(error)];
  }
}

async function saveInput(input: CreateInput): Promise<void> {
  const view = props.link
    ? await window.api.updateLink({ ...input, id: props.link.id })
    : await window.api.createLink(input);
  confirmWarnings.value = false;
  warnings.value = [];
  pendingInput.value = null;
  busy.value = false;
  emit("saved", view);
}

async function submit(): Promise<void> {
  if (busy.value) return;
  errors.value = [];
  const source = sourcePath.value.trim();
  const parent = targetParent.value.trim();
  const name = linkName.value.trim();
  const localErrors: string[] = [];
  if (source === "") localErrors.push("Source 不能为空。");
  if (parent === "") localErrors.push("Target 父文件夹不能为空。");
  const nameError = validateLinkName(name);
  if (nameError) localErrors.push(nameError);
  if (localErrors.length > 0) {
    errors.value = localErrors;
    return;
  }

  const input: CreateInput = {
    sourcePath: source,
    targetPath: combinePath(parent, name),
    kind: toApiKind(uiKind.value),
  };

  busy.value = true;
  try {
    const check = props.link
      ? await window.api.checkUpdate({ ...input, id: props.link.id })
      : await window.api.checkCreate(input);
    const nextErrors = [...check.errors];
    if (check.sourceType === "File" && uiKind.value === "dirSymlink") {
      nextErrors.push("目录符号链接只能用于文件夹。");
    }
    if (check.sourceType === "Directory" && uiKind.value === "fileSymlink") {
      nextErrors.push("文件符号链接只能用于文件。");
    }
    if (nextErrors.length > 0) {
      errors.value = nextErrors;
      return;
    }
    if (check.warnings.length > 0) {
      pendingInput.value = input;
      warnings.value = check.warnings;
      confirmWarnings.value = true;
      return;
    }
    await saveInput(input);
  } catch (error) {
    errors.value = [errorText(error)];
  } finally {
    if (!confirmWarnings.value) busy.value = false;
  }
}

function cancelWarnings(): void {
  confirmWarnings.value = false;
  warnings.value = [];
  pendingInput.value = null;
  busy.value = false;
}

async function continueSave(): Promise<void> {
  const input = pendingInput.value;
  if (!input) return;
  try {
    await saveInput(input);
  } catch (error) {
    confirmWarnings.value = false;
    warnings.value = [];
    pendingInput.value = null;
    errors.value = [errorText(error)];
    busy.value = false;
  }
}
</script>

<template>
  <div
    class="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4"
    @click.self="closeDialog"
  >
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="link-dialog-title"
      class="flex w-[90%] flex-col rounded border border-slate-700 bg-slate-900 shadow-xl"
    >
      <header class="flex items-center justify-between border-b border-slate-800 px-4 py-3">
        <h2 id="link-dialog-title" class="text-base font-semibold text-slate-100">
          {{ isEdit ? "编辑链接" : "添加链接" }}
        </h2>
        <button
          type="button"
          class="rounded border border-slate-600 px-2 py-1 text-xs text-slate-200 hover:border-sky-500 disabled:cursor-not-allowed disabled:opacity-40"
          :disabled="busy"
          @click="closeDialog"
        >
          关闭
        </button>
      </header>
      <div class="flex flex-col gap-3 px-4 py-3 text-sm">
        <div class="flex flex-col gap-1">
          <label for="add-source" class="text-xs text-slate-400">Source 路径</label>
          <div class="flex gap-2">
            <input
              id="add-source"
              v-model="sourcePath"
              type="text"
              class="min-w-0 flex-1 rounded border border-slate-600 bg-slate-950 px-2 py-1.5 text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none disabled:opacity-40"
              placeholder="已存在的真实文件 / 文件夹"
              :disabled="busy"
            />
            <button
              type="button"
              class="shrink-0 rounded border border-slate-600 px-2 py-1 text-xs text-slate-200 hover:border-sky-500 disabled:cursor-not-allowed disabled:opacity-40"
              :disabled="busy"
              @click="pickSource('sourceDir')"
            >
              浏览文件夹
            </button>
            <button
              type="button"
              class="shrink-0 rounded border border-slate-600 px-2 py-1 text-xs text-slate-200 hover:border-sky-500 disabled:cursor-not-allowed disabled:opacity-40"
              :disabled="busy"
              @click="pickSource('sourceFile')"
            >
              浏览文件
            </button>
          </div>
        </div>
        <div class="flex flex-col gap-1">
          <label for="add-parent" class="text-xs text-slate-400">Target 父文件夹</label>
          <div class="flex gap-2">
            <input
              id="add-parent"
              v-model="targetParent"
              type="text"
              class="min-w-0 flex-1 rounded border border-slate-600 bg-slate-950 px-2 py-1.5 text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none disabled:opacity-40"
              placeholder="链接建在哪个文件夹里"
              :disabled="busy"
            />
            <button
              type="button"
              class="shrink-0 rounded border border-slate-600 px-2 py-1 text-xs text-slate-200 hover:border-sky-500 disabled:cursor-not-allowed disabled:opacity-40"
              :disabled="busy"
              @click="pickTargetParent"
            >
              浏览
            </button>
          </div>
        </div>
        <div class="flex flex-col gap-1">
          <label for="add-name" class="text-xs text-slate-400">链接名称</label>
          <div class="flex gap-2">
            <input
              id="add-name"
              ref="nameInput"
              v-model="linkName"
              type="text"
              class="min-w-0 flex-1 rounded border border-slate-600 bg-slate-950 px-2 py-1.5 text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none disabled:opacity-40"
              placeholder="最后一段名称"
              :disabled="busy"
            />
            <button
              type="button"
              class="shrink-0 rounded border border-slate-600 px-2 py-1 text-xs text-slate-200 hover:border-sky-500 disabled:cursor-not-allowed disabled:opacity-40"
              :disabled="busy || sourceLeaf === ''"
              :title="
                sourceLeaf === ''
                  ? 'Source 为空或为根目录，无法提取最后一段'
                  : '取 Source 路径最后一段作为链接名称'
              "
              @click="fillNameFromSource"
            >
              填入最后一段
            </button>
          </div>
        </div>
        <p class="text-xs text-slate-400" data-testid="target-preview">
          完整 Target：{{ preview }}
        </p>
        <div class="flex flex-col gap-1">
          <label for="add-kind" class="text-xs text-slate-400">链接类型</label>
          <select
            id="add-kind"
            v-model="uiKind"
            class="rounded border border-slate-600 bg-slate-950 px-2 py-1.5 text-slate-100 focus:border-sky-500 focus:outline-none disabled:opacity-40"
            :disabled="busy"
          >
            <option value="auto">自动（默认）</option>
            <option value="dirSymlink">目录符号链接</option>
            <option value="junction">目录联接 (Junction)</option>
            <option value="fileSymlink">文件符号链接</option>
          </select>
          <p class="text-xs text-slate-500">{{ typeHint }}</p>
        </div>
        <div
          v-if="errors.length > 0"
          role="alert"
          class="rounded border border-red-700 bg-red-950/70 px-3 py-2 text-xs text-red-100"
        >
          <p v-for="(message, index) in errors" :key="index" class="whitespace-pre-line">
            {{ message }}
          </p>
        </div>
      </div>
      <footer class="flex items-center justify-end gap-2 border-t border-slate-800 px-4 py-3">
        <button
          type="button"
          class="rounded border border-slate-600 px-3 py-1.5 text-sm text-slate-200 hover:border-sky-500 disabled:cursor-not-allowed disabled:opacity-40"
          :disabled="busy"
          @click="closeDialog"
        >
          取消
        </button>
        <button
          type="button"
          class="rounded border border-sky-500 bg-sky-900/40 px-3 py-1.5 text-sm text-sky-100 hover:bg-sky-800/50 disabled:cursor-not-allowed disabled:opacity-40"
          :disabled="busy"
          @click="submit"
        >
          {{ isEdit ? "保存" : "创建" }}
        </button>
      </footer>
    </div>
  </div>

  <div
    v-if="confirmWarnings"
    class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
  >
    <div
      role="dialog"
      aria-modal="true"
      :aria-label="isEdit ? '编辑前确认' : '创建前确认'"
      class="flex w-full max-w-lg flex-col rounded border border-slate-700 bg-slate-900 shadow-xl"
    >
      <header class="border-b border-slate-800 px-4 py-3">
        <h2 class="text-base font-semibold text-slate-100">
          {{ isEdit ? "编辑前确认" : "创建前确认" }}
        </h2>
      </header>
      <div class="flex flex-col gap-2 px-4 py-3 text-sm text-slate-300">
        <p
          v-for="warning in warnings"
          :key="warning.code"
          class="whitespace-pre-line rounded border border-amber-700/60 bg-amber-950/30 px-3 py-2 text-xs text-amber-100"
        >
          {{ warning.message }}
        </p>
      </div>
      <footer class="flex items-center justify-end gap-2 border-t border-slate-800 px-4 py-3">
        <button
          type="button"
          class="rounded border border-slate-600 px-3 py-1.5 text-sm text-slate-200 hover:border-sky-500"
          @click="cancelWarnings"
        >
          取消
        </button>
        <button
          type="button"
          class="rounded border border-sky-500 bg-sky-900/40 px-3 py-1.5 text-sm text-sky-100 hover:bg-sky-800/50"
          @click="continueSave"
        >
          {{ isEdit ? "继续保存" : "继续创建" }}
        </button>
      </footer>
    </div>
  </div>
</template>
