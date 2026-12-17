# e2e 测试范围

每个文件对应一类场景。两位数字前缀只表示阅读顺序，与执行顺序无关——Playwright 并行跑。

| 文件                             | 覆盖范围                                                                                    |
| -------------------------------- | ------------------------------------------------------------------------------------------- |
| `01-app-shell.spec.ts`           | 窗口骨架、空态、管理员提示、按钮初始状态、添加链接快捷填入、使用说明弹窗页签、对话框宽度    |
| `02-create-and-group.spec.ts`    | 通过界面创建真实 Junction、同 Source 一对多合并（rowspan / 链接数 / 同源预填）、右键菜单    |
| `03-validate-and-delete.spec.ts` | 状态校验、安全删除、`不是链接` 移除条目、移除条目保留实际链接与 Source                      |
| `04-export-import.spec.ts`       | 全量导出与增量导入合并（`MKL_EXPORT_FILE` / `MKL_IMPORT_FILE` 测试缝）、旧格式拒绝          |
| `05-edit-link.spec.ts`           | 双击 / 右键编辑链接：预填、改名与改 Source、目标占用校验                                    |
| `06-edit-rebuild.spec.ts`        | 编辑保存重建：记录不一致时直接保存重建、Target 不变只改 Source 重建                         |
| `07-source-sort.spec.ts`         | 表头全居中、Source 三态排序（仅箭头 / `aria-sort` / `data-sort-state`）、重启恢复与原序删键 |
| `08-target-order.spec.ts`        | 同 Source 内 Target 悬停上下移、边界禁用、不跨组、单 Target 无箭头、重启保留顺序            |

## 01-app-shell.spec.ts

验证启动骨架与空库：

- 加载后显示标题「符号链接管理器」、版本号 `v<package.json.version>`（`data-testid="app-version"`）与空态文案「暂无链接记录，点击“添加链接”创建」
- 管理员提示按环境显示两种固定文案之一；非管理员时 `以管理员身份重启` 按钮存在，管理员时不存在
- 底部不再有 `打开链接` / `删除链接` 按钮；其余按钮可用
- 状态栏显示 `共 0 个 Source · 0 条链接`、正常 0、异常 0
- `使用说明` 打开居中弹窗，宽度为可用宽度 90%，固定高度（`h-[380px] max-h-full`）；5 个横向页签（`快速上手` / `创建链接` / `链接类型` / `注意事项` / `状态说明`），默认选中 `快速上手`，逐个点击切换并显示对应面板，切换时弹窗四边与页签栏位置不变（误差 ≤ 1px），点 `关闭` 后消失
- `添加链接` 对话框：Source 为空时 `填入最后一段` 禁用；填 Source `D:\skills-hub\modern-web-guidance\skills\modern-web-guidance` 点按钮 → 链接名称变 `modern-web-guidance`、完整 Target 预览同步；覆盖已有名称；带引号 / 尾斜杠 / 正斜杠的 Source 同样取最后一段；Source 改为 `D:\` 时按钮禁用；取消关闭不创建记录
- 添加链接对话框宽度为可用宽度（窗口宽度 − 32px）的 90%（误差 ≤ 1.5px）；用 `BrowserWindow.setSize` 拉宽主窗口后宽度同步放大；取消关闭后恢复窗口尺寸
- 点击弹窗外遮罩区域与按 `Escape` 均不关闭添加链接对话框，点 `关闭` 按钮后消失

## 02-create-and-group.spec.ts

验证创建 Junction 与 Source 合并：

- 在 `slot.base` 下建临时 Source 目录与链接父目录，通过 `添加链接` 对话框创建 `link-a`（自动类型 → Junction）
- 行状态 `正常`，类型 `目录联接`；5 个表头计算样式 `text-align` 均为 `center`；Source 列 `rowspan="1"`，不显示链接数徽标
- Source / Target 路径末段仅颜色区分：整段路径连续单行显示；`source-cell` 与 `target-cell` 各有一个 `path-leaf`，文本分别为 `source-a` / `link-a`，完整路径保留在 `title` tooltip；后续 `link-b` 行 Target 末段为 `link-b`
- hover Source 单元格后点右侧 `+` 图标按钮（`title` / `aria-label` 为 `添加同源链接`），Source 预填；再创建 `link-b`
- 两行记录只有一个 Source 单元格（`rowspan="2"`，不显示链接数徽标），状态栏 `共 1 个 Source · 2 条链接`，两行 Target 分别正确
- 右键行弹出菜单，八项按顺序为 `编辑链接` / `打开 Target` / `打开 Source` / `复制 Target（链接路径）` / `复制 Source（源路径）` / `校验 / 刷新` / `移除条目` / `删除链接`，分三组带分隔线，不再有 `在资源管理器中显示链接`，Esc 关闭
- 选中行后按键盘 Delete 不弹出删除确认（键盘快捷键已下线，删除仅走右键菜单）

## 03-validate-and-delete.spec.ts

验证状态变化与安全删除（各用例使用独立临时目录，结束前清理记录）：

- 删除 Source 后刷新 → `目标失效`；恢复 Source 后刷新 → `正常`；手动删除 Target 后刷新 → `链接不存在`；右键行点 `删除链接` 走 ConfirmBubble，确认按钮为 `删除记录`，行消失
- 用普通目录替换 Target（放入标记文件）→ 刷新显示 `不是链接`；右键 `删除链接` → 顶部 Alert 出现 `安全保护`，记录仍在；右键 `移除条目` → ConfirmBubble 标题/按钮为 `移除条目`，确认后行消失，普通目录及标记文件仍在、Source 仍在
- 删除真实 Junction → 行消失、Target 路径不存在、Source 内文件仍在
- 正常链接右键 `移除条目` → 确认后行消失，但真实 Junction 仍在磁盘、Source 内容仍可经链接/源路径读取

## 04-export-import.spec.ts

验证全量导出、增量导入合并与旧格式下线（`MKL_EXPORT_FILE` / `MKL_IMPORT_FILE` 绕过系统对话框）：

- 首轮导入新格式 JSON（三条同 Source 的 Junction 记录）→ 三行、Source 合并 `rowspan="3"`、状态栏 `共 1 个 Source · 3 条链接`
- 点击 `全量导出` → 文件为 `format: mklink-manager-links` / `version: 1`，`links` 为三条登记字段且不含 `id`
- 覆盖导入文件再次 `增量导入`（一致、同源改元数据、同 Target 异源冲突、新 Target、空 Target 无效各一条）→ 四行、两个 Source（`rowspan="3"` + 新 Source）、冲突保留本地并在顶部 Alert 提示
- 旧 `symlinks.json`（`{ symlinks: [...] }`）被拒绝，顶部 Alert 提示「文件格式不受支持」，数据库不变
- 导入 `sourcePath` 为空的记录后右键点 `打开 Source` → 顶部 Alert 提示「没有记录 Source 路径」
- 结束时关闭实例并清理临时目录（手动 launch，不经过 slot）

## 05-edit-link.spec.ts

验证双击行 / 右键「编辑链接」（复用添加链接对话框）：

- 创建真实 Junction（`edit-a`）后双击行：弹窗标题「编辑链接」、提交按钮 `保存`；Source / Target 父文件夹 / 链接名称 / 类型（`junction`）/ 完整 Target 预览均正确预填；点击遮罩与按 `Escape` 均不关闭
- 同时修改 Source 为另一个目录、链接名称改为 `edit-b` 并保存：弹窗关闭、旧 Target 不存在、新 Target 存在、行状态 `正常`、Source 分组显示新 Source
- 再次通过右键首项 `编辑链接` 打开，把链接名称改为已存在的普通目录 `occupied`：弹窗保持打开并显示 `Target 已存在`，取消后原记录与链接不变

## 06-edit-rebuild.spec.ts

验证编辑保存按实际链接状态重建（PowerShell `update` 实际一致性判断）：

- 创建 Junction 后手动把 Target 改指另一 Source → 刷新显示 `记录不一致` → 双击打开编辑弹窗不改字段直接 `保存` → 按记录 Source 重建链接、行恢复 `正常`，从 Target 路径读取到记录 Source 的标记文件内容
- Target 不变只把 Source 改为另一目录并保存 → Target 路径不变、行状态 `正常`，从 Target 路径读取到新 Source 的标记文件内容，原 Source 内容保留

## 07-source-sort.spec.ts

验证表头居中与 Source 表头三态循环排序（`MKL_IMPORT_FILE` 测试缝导入多条不同 Source 记录，含空 Source）：

- 初始 `aria-sort="none"`、按钮 `data-sort-state="original"`；按钮文本仅为 `Source（源路径 / 真实数据）`（无状态文字与 `title` 说明）；Source 组按首次出现顺序：`beta` / `alpha\10` / `alpha\2` / 空 Source / `gamma`
- 点 `Source 排序` 按钮 → `aria-sort="ascending"`、`data-sort-state="asc"`，`localStorage["mkl.sourceSort"] === "asc"`；组顺序 `alpha\2` / `alpha\10` / `beta` / `gamma` / 空 Source（数字自然排序，空 Source 最后，`beta` 组 `rowspan="2"` 不变）
- 关闭应用后用同一 `appData` 重启（不再导入）→ 6 行 5 组自动恢复，`aria-sort="ascending"`、`data-sort-state="asc"`、顺序保持升序
- 再点 → `aria-sort="descending"`、`data-sort-state="desc"`；组顺序 `gamma` / `beta` / `alpha\10` / `alpha\2` / 空 Source
- 再点 → `aria-sort="none"`、`data-sort-state="original"`；恢复首次出现顺序，按钮文本仍只有表头名称，`localStorage["mkl.sourceSort"]` 被删除（`null`）

## 08-target-order.spec.ts

验证同一 Source 内 Target 上下移排序（`MKL_IMPORT_FILE` 导入 Source A 三条 Target + Source B 一条 Target）：

- 初始顺序 `alpha` / `beta` / `gamma` / `zeta`，2 个 Source 单元格（Source A `rowspan="3"`，Source B `rowspan="1"`）；单 Target 组 `zeta` 无 `target-actions`
- 悬停 `alpha` 的 Target 单元格前箭头栏 `opacity: 0`，悬停后 `opacity: 1`；首行上移禁用、下移可用
- 点 `alpha` 下移 → 行顺序 `beta` / `alpha` / `gamma` / `zeta`，不弹出编辑弹窗；再悬停 `gamma`（末行）下移禁用、上移可用，点下移 → `beta` / `gamma` / `alpha` / `zeta`
- 合并 Source `rowspan` 保持 `3`，`zeta` 仍无箭头；`localStorage["mkl.targetOrder"]` 为 `{"d:\\order\\source-a":[2,3,1]}`
- 关闭应用后用同一 `appData` 重启 → 自动恢复 `beta` / `gamma` / `alpha` / `zeta`，首行上移仍禁用、`zeta` 仍无箭头

## 约定

- 用例一律 `import { test, expect } from "./fixtures"`：实例按 spec 文件复用，换文件时自动关旧实例并删数据目录
- 启动耗时不计入用例 timeout（slot fixture 自带 15s 预算）
- 需要「关闭再打开」时用 `slot.relaunch()`，不要自己 launch；重启后通过 `slot.page` 取新页面
- 数据建在 `slot.base` 下，随实例销毁自动清理，用例结束不需要手动 rm（手动 launch 的 04 例外，`try / finally` 关闭并清理）
- 用例标题与结果由 fixtures 自动写入 `mkl.log`（`▶` / `✓ 通过` / `✗`）
- 共用函数在 `e2e-helper.ts`（`e2eEnv` / `makeWorkdir` / `launchApp` / `createLinkInUi`），日志在 `e2e-logger.ts`
- 定位器一律语义化，名称用 `exact: true`；动态文案用锚定正则并注释理由
- e2e 以普通权限运行：真实 Junction 必测；符号链接创建需管理员或开发者模式，不作为 e2e 的硬性断言
- 用例覆盖范围变化后，同步更新本文件对应章节
