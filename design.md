# design.md

界面与交互规范继承 [../pbp/design.md](../pbp/design.md)（弹窗选型、字体与字号、深色界面）。本项目特有的界面规则写在这里；新增交互决策先改本文件。

## 颜色约定

统一深色主题，沿用 slate 表面与边框基线。颜色只表达动作意图或状态；必须配合色点、色条、图标或文案，不能只靠颜色区分。

### 基础色

| 用途 | Tailwind / 值 | 说明 |
| --- | --- | --- |
| 页面背景 | `body` 背景 `#0b0d12`（`src/style.css`） | 主窗口底色 |
| 面板 / 浮层 | `bg-slate-900`、`bg-slate-950`、`bg-slate-950/95` | 表格、弹窗、右键菜单 |
| 边框 / 分隔 | `border-slate-700/80`、`border-slate-700`、`border-slate-800`、`border-slate-600` | 浮层边框、表格组间线 / 行线、控件边框 |
| 主文本 | `text-slate-100`、`text-slate-200` | 标题、输入值、主要操作按钮 |
| 次要文本 | `text-slate-300`、`text-slate-400` | 菜单弱项、表头 / 说明、幽灵按钮 |
| 辅助文本 | `text-slate-500` | placeholder、类型提示 |
| 选中 / 焦点 | `bg-sky-950/60`（选中行）、`border-sky-500`、`ring-sky-400`（焦点环） | 表格选中行；输入框 / 页签焦点；按钮 `focus-visible` ring |

### 语义色

| 语义 | 色系 | 典型用法 |
| --- | --- | --- |
| 主操作 / 编辑 | `sky`（`sky-400` / `sky-500`） | `添加链接` 实心主按钮（`bg-sky-400 text-slate-950`）；右键 `编辑链接`；LinkDialog 主按钮 `border-sky-500 bg-sky-900/40 text-sky-100`；表格行选中、输入框 focus、页签 active、Source 排序激活态（`text-sky-300`） |
| Target / 打开 Target | `cyan`（`cyan-400` / `cyan-200`） | 右键 `打开 Target`；`复制 Target` 用弱色文字 + `bg-cyan-400/70` 细圆点；表格 Target 路径末段高亮 `text-cyan-200` |
| Source / 成功 / 数据导入导出 | `emerald`（`emerald-400` / `emerald-700` / `emerald-200`） | 右键 `打开 Source`；`复制 Source` 细圆点；表格 Source 路径末段高亮 `text-emerald-200`；底部 `全量导出` / `增量导入`（emerald 描边）；`ok` Toast；状态「正常」；管理员已提权提示 |
| 检查 / 提权 / 警告 | `amber`（`amber-400` / `amber-600` / `amber-700`） | 右键 `校验 / 刷新`；底部 `校验 / 刷新`、`以管理员身份重启`（amber 描边）；警告确认框；`warn` Toast；状态「目标失效 / 链接异常 / 记录不一致」；非管理员提示 |
| 仅删记录 / 移除条目 | `orange`（`orange-400`） | 右键 `移除条目`（只删数据库记录，不触碰磁盘） |
| 破坏性 / 失败 | `red`（`red-400` / `red-600` / `red-700`） | 右键 `删除链接`；删除确认按钮；`error` Toast；顶部 AlertBar；表单错误区；状态「链接不存在 / 不是链接 / 记录无效」 |
| 弱操作 / 复制 | `slate`（`slate-300` / `slate-400`） | 右键 `复制 Target` / `复制 Source` 文案；底部 `使用说明` 幽灵按钮 |

### 组件落点

- **右键菜单（`RowMenu.vue`）**：固定三组，组间 `role="separator"`（`h-px bg-slate-800`）：`编辑链接` / `打开 Target` / `打开 Source` ｜ `复制 Target` / `复制 Source` / `校验 / 刷新` ｜ `移除条目` / `删除链接`。每项为 `border-l-2` 左色条 + 6px 圆点 + 语义色文字；悬停 / 键盘聚焦用同色深底（`sky-950/50`、`cyan-950/45`、`emerald-950/45`、`amber-950/40`、`orange-950/45`、`red-950/55`、`slate-800`）。`复制` 两项为弱色文字 + 细圆点，无左色条。`移除条目` 在 `删除链接` 之上，危险操作 `删除链接` 固定最后。面板 `bg-slate-950/95 border-slate-700/80 shadow-2xl`。
- **底部按钮（`App.vue`）**：`buttonBase` + 五个语义类，左右分组。左组：`添加链接`（`border-sky-400 bg-sky-400 font-medium text-slate-950 hover:bg-sky-300`）、`校验 / 刷新`（`border-sky-700/70 bg-sky-950/30 text-sky-100 hover:border-sky-400 hover:bg-sky-950/50`）、`全量导出` / `增量导入`（`border-emerald-700/70 bg-emerald-950/30 text-emerald-100 hover:border-emerald-400 hover:bg-emerald-950/55`）。右组：`使用说明`（`border-transparent text-slate-400 hover:border-slate-700 hover:bg-slate-800/60 hover:text-slate-100`）、`以管理员身份重启`（`border-amber-600/70 bg-amber-950/30 text-amber-100 hover:border-amber-400 hover:bg-amber-950/55`，仅非管理员）。`buttonBase` 统一带 `focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900` 与禁用态 `disabled:opacity-40 disabled:cursor-not-allowed`。
- **Toast（`ToastBubble.vue`）**：`tone` 为 `ok` / `warn` / `error` / `info`；对应 box：`emerald` / `amber` / `red` / `sky` 的 `border-*-700/80 bg-*-950/95 text-*-50`。左侧 4px 竖条 `bg-*-400` + 线性 SVG 图标 + 文案；位置 `bottom-20`，1.5 秒自动消失。成功 / 复制 / 刷新 / 导出 / 移除条目用 `ok`；导入结果有 `conflicts > 0 || invalid > 0` 时用 `warn`；失败用 `error`。
- **弹窗（`LinkDialog.vue`）**：普通按钮 `border-slate-600 text-slate-200 hover:border-sky-500`；主按钮 `border-sky-500 bg-sky-900/40 text-sky-100 hover:bg-sky-800/50`；错误区 `border-red-700 bg-red-950/70 text-red-100`；警告区 `border-amber-700/60 bg-amber-950/30 text-amber-100`。
- **确认气泡（`ConfirmBubble.vue`）**：取消按钮 `border-slate-600 text-slate-200 hover:border-sky-500`；确认按钮（删除链接 / 删除记录 / 移除条目共用）`border-red-600 bg-red-950/60 text-red-100 hover:bg-red-900/60`。
- **顶部 Alert（`AlertBar.vue`）**：`border-red-700 bg-red-950/95 text-red-100`；关闭按钮 `border-red-600 hover:border-red-400`。
- **表格状态（`LinkTable.vue`）**：正常 `emerald-400`；目标失效 / 链接异常 / 记录不一致 `amber-400`；链接不存在 / 不是链接 / 记录无效 `red-400`；状态用圆点 + 文案双重编码。
- **路径文本（`PathText.vue`）**：整段路径连续单行显示、末尾统一省略，不拆分布局、不改变字重；仅用颜色区分最后一段：prefix / suffix `text-slate-300`，leaf Source `text-emerald-200` / Target `text-cyan-200`，muted（空 Source 占位）整段 `text-slate-400` 不高亮；完整原路径放 `title` tooltip；`data-testid="path-leaf"`。

### 规则

1. 新颜色先归入上述语义色系，不新增同义色系；确需新语义时先更新本文件。
2. 相反操作不得同色：`删除链接` red、`移除条目` orange、导入导出 emerald、校验 / 提权 amber。
3. 状态与动作不能只靠颜色：必须同时有文案；Toast 加图标 / 色条；菜单加色点 / 左色条；按钮有 hover / focus / disabled 状态。
4. 文本与背景对比度 ≥ 4.5:1；可交互元素统一 `focus-visible` ring（`sky-400` + `slate-900` offset）。
5. 悬停只使用同色 `*-950/40–55` 或 `slate-800` 深底，不做大面积高饱和填充。
6. 禁止用 emerald 表达删除 / 失败，禁止用 red 表达正常 / 成功，禁止用 sky / cyan 混标同一语义。

## 本项目约定

- 单窗口（约 1000×680，最小 900×600）；顶部 header + 中间表格（唯一滚动容器，表头 sticky）+ 底部操作栏与状态栏。
- 顶部 header 左上角：标题「符号链接管理器」右侧紧跟版本号 `v<package.json version>`（`text-xs font-normal text-slate-400`，无边框 / 徽标，与标题 `items-center gap-2`；版本在构建期由 `APP_VERSION` 注入，不硬编码，首屏同步显示）。
- 表格列顺序沿用来源：`状态 | Source（源路径 / 真实数据） | Target（链接路径 / 新建） | 类型 | 创建时间`；同一 Source 的记录合并 Source 单元格（`rowSpan`，行数本身表达链接数，不显示 `N 条链接` 徽标）；Source 路径右侧保留 24px 图标位，hover 或键盘聚焦时显示 `+` 图标按钮（`title` / `aria-label` 为 `添加同源链接`），点击预填该 Source 打开添加链接对话框；空 Source 组不显示。Source 与 Target 路径最后一段仅用颜色区分（Source `emerald-200` / Target `cyan-200`），整段路径连续单行末尾省略；空 Source 占位「（未记录 Source）」弱色不高亮。
- Source 排序：表头全部左右居中；Source 表头内为居中排序按钮（`aria-label="Source 排序"`，仅显示方向箭头，不显示状态文字与 `title` 说明；`th` 带 `aria-sort`，按钮带 `data-sort-state="original|asc|desc"`）。原序为上下双向箭头 `text-slate-500`；升序为向上单箭头、降序为向下单箭头，激活态 `text-sky-300`。点击按 `原序 → 升序 → 降序 → 原序` 循环；仅重排 Source 合并组，组内 Target 行顺序（创建时间升序、同时间 id）不变；升 / 降序按 Source 路径忽略大小写 + 数字自然排序，空 Source 组固定最后；按钮 hover `text-slate-200`，focus-visible ring `sky-400/70`。排序偏好持久化到 `localStorage` 键 `mkl.sourceSort`：仅存 `"asc"` / `"desc"`，切回原序删除键；无键 / 非法值回退原序；组件 setup 同步读取避免首帧跳序；读 / 写 `try/catch`，存储不可用时保留本次会话排序；不写库、不参与导出 / 导入；单窗口应用不做 `storage` 事件同步。
- Target 组内排序：仅当同一 Source 组内 Target 数量 > 1 时，Target 单元格右侧显示箭头栏（约 52px，两个 24px 按钮：`aria-label` 为 `上移 Target` / `下移 Target`，`data-testid` 为 `move-target-up` / `move-target-down`，14px 内联上下箭头，无 `title` 说明）。箭头栏固定占位避免悬停抖动，默认 `opacity-0 pointer-events-none`，悬停 Target 单元格（`group/target`）或键盘焦点进入（`group-focus-within/target`）时显示；单 Target 组不渲染箭头栏。首行上移按钮禁用、末行下移按钮禁用（`disabled:opacity-30`）；箭头沿用现有配色：默认 `text-slate-400`，hover `bg-slate-800 text-sky-300`，`focus-visible:outline-sky-500`。点击箭头 `@click.stop` 且阻止双击冒泡，不改变选中行、不触发编辑弹窗；只交换同一 Source 组内相邻项，不跨组。手动顺序持久化到 `localStorage` 键 `mkl.targetOrder`：JSON `{ "<group.key>": [linkId...] }`，setup 同步读取，读写 `try/catch`，非法结构回退 `{}`；新链接追加末尾，失效 id 忽略，组内改 Target 名保留位置，改 Source 换组后在末尾追加；不写库、不参与导出 / 导入；单窗口应用不做 `storage` 事件同步。
- 表格分隔线与对齐：表头和各数据行每列之间有竖向列线（`slate-800`），组间线与表头底线为 `slate-700`，组内行线为 `slate-800`；最后一行下方也显示行线；表头全部左右居中，数据行状态列与类型列左右居中；类型列只显示中文（`目录联接` / `目录符号链接` / `文件符号链接` / `未知链接`，最长 6 字），列宽按 6 字设计（`w-32`）。
- 状态色与操作色：统一遵循 [颜色约定](#颜色约定)（含状态色、底部按钮、右键菜单、Toast、弹窗、Alert 与焦点样式），不另起色系；悬停状态显示检测详情（tooltip）。
- 链接表单（添加 / 编辑）用 Modal（点击遮罩不关闭、Esc 不关闭，只能显式点击 `关闭` / `取消` 按钮，保存成功后自动关闭）；创建 / 编辑前警告确认用 Modal（`取消` / `继续创建` 或 `继续保存`）；删除确认用 ConfirmBubble（锚定触发点；链接不存在时文案改为只删除记录）；移除条目用 ConfirmBubble（所有状态可用，标题与按钮为 `移除条目`，文案说明只删除本应用记录、不删除实际链接 / Target 路径 / Source 内容）；使用说明用居中弹窗（固定高度 `h-[380px] max-h-full`，宽度与链接表单一致，5 个横向页签：快速上手 / 创建链接 / 链接类型 / 注意事项 / 状态说明；默认快速上手，支持点击与左右方向键切换；页签切换时弹窗位置、头部与页签栏固定，仅下方内容区切换/滚动）；轻反馈用 Toast（1.5 秒自动消失）；数据库损坏 / 操作失败等用顶部常驻 Alert（可关闭）。
- 链接表单与使用说明弹窗宽度为可用宽度（遮罩内容区，窗口宽度 − 32px）的 90%，随主窗口宽度变化；使用说明页签栏位于弹窗头部下方横向排布，内容区按当前页签显示单面板并独立滚动；创建 / 编辑前警告确认弹窗保持原宽度上限。
- 按钮文案写动作本身（`继续创建` / `取消`、`删除链接` / `移除条目` / `取消`），不用「是 / 否」。
- 底部操作栏分左右两组：左侧 `添加链接` / `校验 / 刷新` / `全量导出`、`增量导入`；右侧 `使用说明` / `以管理员身份重启`（仅非管理员显示）；配色见 [颜色约定](#颜色约定)。右键菜单分三组以分隔线隔开，危险操作 `删除链接` 固定最后，`移除条目` 在其上。Toast 位于底部按钮上方（`bottom-20`），1.5 秒自动消失。
- 长路径在单元格内省略显示（单行截断，末尾省略）；完整路径放 `title`。
