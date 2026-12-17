<script setup lang="ts">
import { ref } from "vue";

const emit = defineEmits<{ close: [] }>();

const TABS = [
  { id: "quick", label: "快速上手" },
  { id: "create", label: "创建链接" },
  { id: "kind", label: "链接类型" },
  { id: "notes", label: "注意事项" },
  { id: "states", label: "状态说明" },
] as const;

type TabId = (typeof TABS)[number]["id"];

const activeTab = ref<TabId>("quick");

function selectTab(id: TabId): void {
  activeTab.value = id;
}

function onTabKeydown(event: KeyboardEvent, index: number): void {
  let next = -1;
  if (event.key === "ArrowRight") next = (index + 1) % TABS.length;
  else if (event.key === "ArrowLeft") next = (index - 1 + TABS.length) % TABS.length;
  else if (event.key === "Home") next = 0;
  else if (event.key === "End") next = TABS.length - 1;
  if (next < 0) return;
  event.preventDefault();
  const tab = TABS[next];
  activeTab.value = tab.id;
  const buttons = (event.currentTarget as HTMLElement).parentElement?.querySelectorAll<HTMLElement>(
    '[role="tab"]',
  );
  buttons?.[next]?.focus();
}
</script>

<template>
  <div
    class="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4"
    @click.self="emit('close')"
  >
    <div
      role="dialog"
      aria-modal="true"
      aria-label="使用说明"
      class="flex h-[380px] max-h-full w-[90%] flex-col overflow-hidden rounded border border-slate-700 bg-slate-900 shadow-xl"
    >
      <header
        class="flex shrink-0 items-center justify-between border-b border-slate-800 px-4 py-3"
      >
        <h2 class="text-base font-semibold text-slate-100">使用说明</h2>
        <button
          type="button"
          class="rounded border border-slate-600 px-2 py-1 text-xs text-slate-200 hover:border-sky-500"
          @click="emit('close')"
        >
          关闭
        </button>
      </header>
      <div
        role="tablist"
        aria-label="使用说明章节"
        class="flex shrink-0 items-center gap-1 border-b border-slate-800 px-4"
      >
        <button
          v-for="(tab, index) in TABS"
          :id="`help-tab-${tab.id}`"
          :key="tab.id"
          type="button"
          role="tab"
          :aria-selected="activeTab === tab.id ? 'true' : 'false'"
          :aria-controls="`help-panel-${tab.id}`"
          :tabindex="activeTab === tab.id ? 0 : -1"
          class="-mb-px border-b-2 px-3 py-2 text-sm"
          :class="
            activeTab === tab.id
              ? 'border-sky-500 text-sky-300'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          "
          @click="selectTab(tab.id)"
          @keydown="onTabKeydown($event, index)"
        >
          {{ tab.label }}
        </button>
      </div>
      <section
        v-if="activeTab === 'quick'"
        id="help-panel-quick"
        role="tabpanel"
        aria-labelledby="help-tab-quick"
        tabindex="0"
        class="flex min-h-0 flex-1 flex-col gap-1.5 overflow-auto px-5 py-4 text-sm leading-6 text-slate-300"
      >
        <p>Source（源）是已经存在的真实文件 / 文件夹，数据实际存放的位置。</p>
        <p>Target（目标）是要新建的链接路径，最后一段是链接名称，不能已存在。</p>
        <p>
          方向：Source → Target；双击行会打开编辑链接；右键菜单可打开 Target /
          Source；删除链接不会删除 Source 里的内容。
        </p>
        <p>
          同一个 Source 对应多个 Target 时，表格中的 Source 列合并为一格，行数即链接数；hover
          路径右侧的 + 图标可添加同源链接。
        </p>
      </section>
      <section
        v-if="activeTab === 'create'"
        id="help-panel-create"
        role="tabpanel"
        aria-labelledby="help-tab-create"
        tabindex="0"
        class="flex min-h-0 flex-1 flex-col gap-1.5 overflow-auto px-5 py-4 text-sm leading-6 text-slate-300"
      >
        <p>
          创建前会检查：Source 已存在、Target 的父文件夹存在、Target 还不存在、名称合法（不能含 \ /
          : * ? " &lt; &gt; |，也不能用 CON、PRN 等保留名）。
        </p>
        <p>
          Target 的父文件夹用「浏览」选择，链接名称自己输入；完整 Target = 父文件夹 + 链接名称。
        </p>
        <p>
          管理员权限：目录联接（Junction）不需要管理员；符号链接通常需要管理员或 Windows
          开发者模式。
        </p>
      </section>
      <section
        v-if="activeTab === 'kind'"
        id="help-panel-kind"
        role="tabpanel"
        aria-labelledby="help-tab-kind"
        tabindex="0"
        class="flex min-h-0 flex-1 flex-col gap-1.5 overflow-auto px-5 py-4 text-sm leading-6 text-slate-300"
      >
        <p>目录联接（Junction）：只用于本地文件夹，不需要管理员权限，兼容性最好。</p>
        <p>目录符号链接：可用于文件夹（含网络路径），通常需要管理员权限或开发者模式。</p>
        <p>文件符号链接：只用于文件，通常需要管理员权限或开发者模式。</p>
        <p>自动：文件夹在本地用 Junction、位于网络用目录符号链接；文件用文件符号链接。</p>
      </section>
      <section
        v-if="activeTab === 'notes'"
        id="help-panel-notes"
        role="tabpanel"
        aria-labelledby="help-tab-notes"
        tabindex="0"
        class="flex min-h-0 flex-1 flex-col gap-1.5 overflow-auto px-5 py-4 text-sm leading-6 text-slate-300"
      >
        <p>不要把链接放在 OneDrive、坚果云、百度网盘等同步目录，同步盘可能不保留软链接。</p>
        <p>不要把链接放在网络共享或映射的网络驱动器上。</p>
        <p>
          删除链接只删除链接本身，不会递归删除 Source 内容；普通文件 /
          文件夹与其他重解析点会被拒绝删除。
        </p>
        <p>在资源管理器里手动删掉链接后，工具会显示「链接不存在」，可选中后只删除记录。</p>
      </section>
      <section
        v-if="activeTab === 'states'"
        id="help-panel-states"
        role="tabpanel"
        aria-labelledby="help-tab-states"
        tabindex="0"
        class="flex min-h-0 flex-1 flex-col gap-1.5 overflow-auto px-5 py-4 text-sm leading-6 text-slate-300"
      >
        <p>正常：链接存在，目标可访问。</p>
        <p>目标失效：Source 或其链接目标已不存在。</p>
        <p>链接不存在：链接路径已被手动删除。</p>
        <p>不是链接：路径现在是普通文件 / 文件夹，工具不会删除它。</p>
        <p>链接异常：无法读取链接目标。</p>
        <p>记录不一致：链接仍可用，但实际指向与记录的 Source 不同。</p>
        <p>记录无效：记录里没有 Target 路径。</p>
      </section>
    </div>
  </div>
</template>
