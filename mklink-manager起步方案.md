# mklink-manager 起步方案

## 速览

一句话：Windows 11 下管理 `mklink`（目录联接 Junction 与符号链接）的 Electron 桌面工具；从 PowerShell 版 [SymlinkManager](<https://github.com/kadidalax/SymlinkManager>) 迁移，核心改进是「同一 Source 的记录在表格中合并展示，Source ↔ Target 一对多」。

| 章节 | 内容 | 读它来判断 |
| --- | --- | --- |
| [1 定位](#1-定位) | 与来源 `SymlinkManager` 的关系、核心行为 | 要不要做、与来源的差异 |
| [2 MVP 范围](#2-mvp-范围) | 做 / 不做清单 | 本期交付边界 |
| [3 核心概念与数据模型](#3-核心概念与数据模型) | Source / Target / 一对多分组、SQLite 表、状态模型 | 数据模型是否支撑一对多 |
| [4 链接操作与安全约束](#4-链接操作与安全约束) | 类型与自动规则、创建校验、创建/删除实现、路径规范化 | 安全与实现路线 |
| [5 界面](#5-界面mvp) | 主窗口、合并单元格、添加对话框、弹窗选型 | 交互是否复刻来源并完成改进 |
| [6 存储、IPC 与数据流](#6-存储ipc-与数据流) | 数据目录、IPC、旧配置导入、数据流 | 主进程 / 渲染进程边界 |
| [7 技术选型](#7-技术选型) | 与 electron 起步指南对齐的依赖 | 技术栈是否一致 |
| [8 目录与分层原则](#8-目录与分层原则) | 分层与职责边界（不列具体文件） | 文件怎么分层 |
| [9 实施步骤](#9-实施步骤) | 从模板生成到打包的顺序 | 落地路径 |
| [10 验收标准](#10-验收标准) | 可验证的行为清单 | 什么算完成 |
| [11 决策记录](#11-决策记录) | 关键取舍及原因 | 为什么这么定 |
| [12 落地已知坑](#12-落地已知坑) | 环境、PowerShell、路径与 e2e 的坑 | 避免重复踩坑 |
| [13 与来源功能对照](#13-与来源功能对照) | 保留 / 改进 / 替代 / 不做 | 迁移时是否丢功能 |
| [14 后续细化](#14-后续细化) | 功能路线 | 后续排期 |
| [15 实现状态](#15-实现状态) | 当前做到哪一步 | 状态 |

阅读顺序建议：1–2 看边界，3–6 看模型与实现，7–10 看技术栈与验收，11–15 看决策、坑、对照与后续。

工程约定（目录分层、数据目录、日志、e2e、质量门、打包）遵循 [../pbp/electron项目起步指南.md](../pbp/electron项目起步指南.md)；新项目从 [../pbp/templates/electron/](../pbp/templates/electron/) 模板生成（[../pbp/templates/README.md](../pbp/templates/README.md)）。

## 1. 定位

Windows 11 桌面链接管理工具：维护一份「Source（真实数据）→ Target（链接路径）」的记录，负责创建链接、校验链接状态、安全删除链接与记录、打开/定位链接。

来源为 `D:\code\git\SymlinkManager`（`SymlinkManager.ps1`，1805 行，PowerShell 5.1 + WinForms；配置 `symlinks.json`、日志 `symlink-manager.log`、内置 `-SelfTest`）。本方案把它重写为 Electron 桌面应用，界面与行为以来源为基线，并做三项改动：

- **一对多合并展示（核心改进）**：同一个 Source 对应多个 Target 时，表格中的 Source 列合并为一个单元格（`rowSpan`），其下多行 Target 各自显示状态、类型、创建时间；数据层仍是一条记录对应一个 Target。
- **存储改用 SQLite**：按 [electron 起步指南](../pbp/electron项目起步指南.md) 第 6 节使用 Node 内置 `node:sqlite`，提供从旧 `symlinks.json` 的一次性导入。
- **深色界面与统一交互规范**：按 [../pbp/design.md](../pbp/design.md) 选择弹窗类型、字体与字号、状态反馈。

典型场景（来源现有配置）：

```text
Source（真实数据，已存在）            Target（新建的链接路径，不能已存在）
D:\skills-hub\modern-web-guidance\skills\modern-web-guidance
                                  ├─► C:\Users\py\.trae-cn\skills\modern-web-guidance
                                  └─► C:\Users\py\.codebuddy\skills\modern-web-guidance
```

两个 Target 共用同一个 Source，合并为一格显示；双击任一 Target 等效打开 Source 的真实内容；删除链接不影响 Source 数据。

## 2. MVP 范围

做：

- 启动加载已登记链接并校验状态（7 种状态沿用来源：正常 / 目标失效 / 链接不存在 / 不是链接 / 链接异常 / 记录不一致 / 记录无效）
- **同 Source 合并展示**：按规范化 `sourcePath` 分组，Source 列合并为一个单元格（跨组内全部 Target 行），显示组内链接数与「添加同源链接」入口
- 添加链接：Source（输入或浏览文件夹 / 文件）、Target 父文件夹 + 链接名称（或完整 Target）、类型选择（自动 / 目录符号链接 / 目录联接 / 文件符号链接）；创建前校验与警告确认
- 删除链接：只删链接本身（安全判定同来源）；链接不存在时确认后只删记录；普通路径与其他重解析点拒绝删除
- 打开链接（双击、Enter、按钮）、右键菜单（打开链接 / 复制 Target / 复制 Source / 在资源管理器中显示 / 校验·刷新 / 删除链接）、Delete 删除
- 校验 / 刷新（实时重新读取每条链接的状态，不落库）
- 管理员状态提示（顶部）、以管理员身份重启
- 使用说明（抽屉，四个部分 + 状态说明，补充一对多分组的说明）
- 导入旧配置：从 `SymlinkManager` 的 `symlinks.json` 一次性导入（兼容 `{ symlinks: [...] }` 与旧数组格式）
- 底部统计：Source 数、链接条数、正常 / 异常数、配置（数据库）路径
- 工程配套：日志 `mkl.log`、Vitest 单测、Playwright e2e、electron-builder NSIS x64 打包

不做（留后续）：

- 硬链接（`mklink /H`）、目录挂载点、`/X` 等其他 mklink 形式（来源也只支持 Junction 与符号链接）
- 批量选择 / 批量删除 / 组级删除、搜索、排序、组折叠、拖拽
- 自动发现未登记的链接、文件系统监听自动刷新
- 编辑记录、一键修复「记录不一致」（重新绑定 Source）
- 长路径（> 259）与用户输入 `\\?\` 前缀（内部读取链接目标时的前缀归一仍保留）
- 托盘常驻、开机自启、全局热键、多窗口、多语言、主题切换
- 配置导出（只做旧配置导入）；注册表 / 系统级迁移
- 跨平台（MVP 仅 Windows 11，依赖 NTFS/ReFS 重解析点与系统自带 Windows PowerShell 5.1）

## 3. 核心概念与数据模型

### 3.1 术语

- **Source（源）**：已经存在的真实文件 / 文件夹，数据实际所在位置。
- **Target（目标 / 链接）**：要新建的链接路径，最后一段是链接名称，**不能已存在**。
- **LinkKind**：`Junction`（目录联接，仅本地文件夹，不需要管理员）或 `SymbolicLink`（符号链接，文件或目录，通常需要管理员或开发者模式）。
- **Type**：`Directory` | `File`，表示 Source 的类型（与 `LinkKind` 组合出界面「类型」文案）。
- **记录（LinkRecord）**：一个 `(sourcePath, targetPath, type, linkKind, createTime)` 组合——数据层一个 Target 一条记录。
- **组（Group）**：同一规范化 `sourcePath` 的记录的集合，是展示层的派生视图，不落库；「未分组」「组级状态」这类独立实体都不存在。
- **一对多**：一个 Source 组包含 1..n 条记录（n 个 Target）；一个 Target 只能属于一条记录（`target_path` 唯一）。

分组键规范化：`sourcePath` 取绝对路径、统一反斜杠、去掉尾斜杠（盘符根除外）、比较时忽略大小写（Windows 路径大小写不敏感）；展示用组内首次写入的原样路径。`sourcePath` 为空的记录（旧配置可能缺失）单独成一组，界面显示「（未记录 Source）」，状态判定跳过「记录不一致」比对（与来源一致）。

### 3.2 SQLite 表

数据库 `<data>/mkl.db`，`node:sqlite` 的 `DatabaseSync`，启动时建表 / 迁移，`will-quit` 时关闭：

```sql
CREATE TABLE meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
-- meta.schema_version 当前为 "1"

CREATE TABLE links (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  source_path TEXT NOT NULL DEFAULT '',
  target_path TEXT NOT NULL COLLATE NOCASE UNIQUE,
  type        TEXT NOT NULL CHECK (type IN ('Directory', 'File')),
  link_kind   TEXT NOT NULL CHECK (link_kind IN ('Junction', 'SymbolicLink')),
  created_at  TEXT NOT NULL              -- 'yyyy-MM-dd HH:mm:ss'（本地时间）
);

CREATE INDEX idx_links_source ON links(source_path);
CREATE INDEX idx_links_target ON links(target_path);
```

约定：

- `PRAGMA journal_mode = WAL`、`PRAGMA foreign_keys = ON`（与 cycle-note / program-groups 一致）。
- **状态不落库**：状态由 `links:refresh` 实时校验得出；数据库只存用户登记的事实。
- `target_path` 唯一（`COLLATE NOCASE`，Windows 路径大小写不敏感），防止同一 Target 被登记两次；`source_path` 允许为空字符串（旧配置缺 Source），分组在展示层做。
- 不存链接的实时状态、不存「组」表、不存备注等后续字段；`meta` 先放 `schema_version`，后续设置 / 迁移加键。
- 迁移机制起步就建好：启动时读 `meta.schema_version`，按版本顺序执行未应用的迁移并写回；迁移放在事务里。
- 写入与删除放事务；创建链接成功但写库失败时不静默——界面提示「链接已创建，但记录保存失败」并写日志（沿用来源行为）。

### 3.3 状态模型

每条记录对应一个状态；文案 / 颜色 / 含义沿用来源 `Get-LinkState` 与 `Get-KindText`（颜色在深色主题下按 design.md 对比度要求调整）：

| Code | 显示文案 | 判定（沿用来源） | 处理 |
| --- | --- | --- | --- |
| `Ok` | 正常 | Target 存在、是重解析点、沿目标链（最多 16 层）最终目标存在、实际指向与记录的 `sourcePath` 一致（忽略大小写与尾斜杠） | 正常显示为绿色 |
| `Broken` | 目标失效 | Target 是链接但实际指向（含嵌套链接链）不存在 | 橙色；提示 Source 或其链接目标已不存在 |
| `Missing` | 链接不存在 | Target 路径已不存在（被手工删除或移动） | 红色；可确认后只删记录 |
| `NotLink` | 不是链接 | Target 现在是普通文件 / 文件夹（不是重解析点） | 红色；工具不删除该路径 |
| `BadLink` | 链接异常 | 是重解析点但读不到链接目标 | 橙色；提示无法读取链接目标 |
| `Mismatch` | 记录不一致 | 链接实际指向与记录的 `sourcePath` 不一致（链接仍可用，记录过期） | 橙色；tooltip 显示实际指向与记录值 |
| 记录无效 | 记录无效 | `targetPath` 为空（旧导入兜底；正常库受约束不会出现） | 红色 |

- 链解析（嵌套链接检查）与目标前缀归一（`\\?\`、`\??\`、`UNC\`）沿用来源的 `Test-TargetChainExists` / `Get-LinkTargetPath`，由主进程 `link-ops` 的 PowerShell 批量接口实现。
- 状态判定遇到权限不足 / 读取失败不抛错中断整次刷新：该条记为异常并带 `message`。
- 界面每行显示「状态 · Target · 类型 · 创建时间」；Source 合并单元格只承载路径与组操作，不承载单行状态。
- 底部统计：`正常 X | 异常 Y` 按记录（Target 行）计数；`共 N 个 Source · M 条链接` 分别统计组数与记录数。

## 4. 链接操作与安全约束

### 4.1 类型与自动规则

| 类型 | LinkKind | 适用 Source | 管理员 | 说明 |
| --- | --- | --- | --- | --- |
| 目录联接 (Junction) | `Junction` | 本地文件夹 | 不需要 | 兼容性最好，默认用于本地文件夹 |
| 目录符号链接 | `SymbolicLink` + `Directory` | 文件夹（含网络路径） | 通常需要（或 Windows 开发者模式） | 可跨盘、可指向 UNC |
| 文件符号链接 | `SymbolicLink` + `File` | 文件 | 通常需要（或 Windows 开发者模式） | 用于单个文件 |

「自动」规则（来源 `Resolve-Kind`）：Source 是文件夹 → 本地路径用 Junction、网络路径（UNC 或映射网络驱动器）用目录符号链接；Source 是文件 → 文件符号链接。显式类型与 Source 形态不匹配时拒绝（如 Junction 用于文件、文件符号链接用于文件夹、Junction 指向网络路径）。

### 4.2 创建前校验

主进程强制校验（任一不通过拒绝）：

1. Source 是完整路径且存在（文件或文件夹均可）。
2. Target 是完整路径（`X:\` 或 `\\` 开头；展开环境变量、去首尾引号与尾斜杠，沿用来源输入处理），父目录存在且是文件夹。
3. Target 本身不存在（任何已存在路径——文件、目录、链接——都拒绝，不覆盖）。
4. 链接名称合法：非空、首尾无空格、不含 `\ / : * ? " < > |`、不是 `.` / `..`、不以句点结尾、不是 Windows 保留名（`CON`、`PRN`、`AUX`、`NUL`、`COM1`–`COM9`、`LPT1`–`LPT9`，按第一个 `.` 前的主名判）。
5. 长度：Target 路径 ≤ 259 字符（沿用来源，长路径留后续）。
6. Target 位置：不能是网络共享 / 映射网络驱动器；所在卷文件系统必须是 NTFS 或 ReFS。
7. 防循环：按解析链接链后的物理路径比较，Target 不能与 Source 相同，Target 不能位于 Source 文件夹内部。
8. Junction 限制：Source 必须是文件夹且不能是网络路径。

警告（非阻断，用户确认后继续，沿用来源）：

- **非管理员创建符号链接**：弹警告确认（提示文件夹可改 Junction、文件链接需管理员或无开发者模式可能失败）；Junction 不警告。
- **同步盘**：Source 或 Target 位于 OneDrive / Dropbox / Google Drive / iCloud / 坚果云 / 百度网盘 / MEGA 等同步目录（来源 `Get-CloudProvider` 的环境变量与路径关键词判定）。
- **Source 为网络路径**：提示资源管理器对指向网络的符号链接支持有限。

校验分两层：`src/lib` 的纯函数做格式 / 名称 / 静态包含关系检查（renderer 可用于表单即时提示）；主进程 `links:checkCreate` 做文件系统、盘类型、链接链等完整校验并返回 `errors` / `warnings` / `resolvedKind`；`links:create` 创建前重跑全部校验（防 TOCTOU）。

### 4.3 创建、删除与列表读取实现

- **统一由主进程的链接操作模块调用系统 `powershell.exe`** 完成 OS 层操作：批量读取状态、创建链接、安全删除判定与执行、管理员检测、以管理员重启。调用方式：`powershell.exe -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand <UTF-16LE base64>`，内嵌脚本字符串存放于 `electron/` 内（不依赖打包后额外资源路径）；参数通过 stdin 的 JSON 传入、结果输出单行 JSON（UTF-8，脚本开头设置 `[Console]::OutputEncoding`）。
  - 选 PowerShell 的理由：复用来源已验证的语义——`Get-Item` 的 `LinkType`（精确区分 `SymbolicLink` / `Junction` / 其他重解析点如云占位符）、`Target` 读取（含 UNC / 扩展前缀归一）、嵌套链接链检查、安全删除判定；Node 的 `lstat` 无法区分其他重解析点，做不到同等删除保护；不引入 `koffi` 等原生依赖。program-groups 已有「主进程通过 powershell.exe 子进程批量取图标」的先例。
  - 批量化：`refresh` 一次 PowerShell 调用批量校验全部记录并返回数组（单条约几百 KB 的数据量无压力）；不会为每条记录起一次进程。
- **创建**：`New-Item -ItemType Junction|SymbolicLink -Path <target> -Target <source> -ErrorAction Stop`（与来源 `New-Link` 一致）；创建后确认 Target 是重解析点；再写库。写库失败时提示「链接已创建但记录保存失败」（不删除已创建的链接）。
- **删除**：主进程只接受记录 `id`（不接受 renderer 传任意路径），从库读出 `targetPath` 后校验：必须是完整绝对路径（不以相对路径解析、不展开环境变量，防数据库被篡改导致误删）→ 存在 → 是重解析点 → `LinkType` ∈ {`SymbolicLink`, `Junction`} 且能读到目标 → 目录用非递归目录删除（`Directory.Delete(path, false)`）、文件用 `File.Delete(path)` → 确认路径已消失。
  - 普通文件 / 普通文件夹 / 云占位符等其他重解析点：拒绝并提示（不删、不删记录）。
  - 链接已不存在（Target 缺失）：确认后只删数据库记录。
  - 删除链接成功后删数据库记录；删除失败不删记录。
- **打开 / 定位**：`links:open` 查库后用 `shell.openPath(targetPath)` 打开 Target 链接（等效打开 Source）；`links:reveal` 用 `shell.showItemInFolder(targetPath)` 在资源管理器中定位。两者都只接受 `id`。
- **管理员检测**：`link-ops.inspect` 同一批返回 `isAdmin`（`WindowsPrincipal.IsInRole(Administrator)`，同来源 `Test-Admin`）。
- **以管理员身份重启**：`app:elevate` 用 PowerShell `Start-Process -Verb RunAs` 重新启动当前应用（release：`process.execPath`；dev：`process.execPath` + 项目路径 `app.getAppPath()`），成功后 `app.quit()`；用户取消 UAC 时保持当前实例并提示。e2e 下不执行该操作。
- **文件路径选择**：Source 的「浏览文件夹 / 浏览文件」与 Target 父目录的「浏览」由主进程 `dialog.showOpenDialog` 完成（`openDirectory` / `openFile` 两种模式）；旧配置导入用 `dialog.showOpenDialog` 选 `symlinks.json`（e2e 用测试缝绕过，见第 6.4 节）。
- **并发**：MVP 单窗口、操作串行；刷新 / 创建 / 删除进行中禁用对应按钮，避免同一时刻重叠执行。

### 4.4 路径与名称纯函数

放 `src/lib/` 的纯函数模块（不依赖 Node / Electron，主进程与 renderer 共用，Vitest 覆盖）：

- 输入规范化：trim、去首尾引号、展开环境变量、`path.win32` 归一、去尾斜杠（根除外）、判断绝对路径（`X:\...` 或 `\\...`）。
- 名称校验（见 4.2 第 4 条）。
- 分组键：小写化 + 统一分隔符 + 去尾斜杠。
- 包含判定：`isInside(child, parent)`（大小写不敏感、按路径段比较，避免 `C:\ab` 误判为 `C:\a` 的子路径）。
- 读取到的链接目标前缀归一（`\\?\`、`\??\`、`UNC\`，来源 `Get-LinkTargetPath` 规则）。

## 5. 界面（MVP）

单窗口（初始约 1000×680，最小 900×600；不记忆窗口状态），不设应用菜单，关闭即退出。深色主题（`color-scheme: dark`、中文优先字体栈、字号 / 对比度 / 弹窗规范遵循 [../pbp/design.md](../pbp/design.md)）。

### 5.1 主窗口（自上而下）

1. **顶部 header**：左侧标题「软链接管理器」；右侧管理员状态：非管理员显示橙色 `● 未以管理员运行：Junction 可用，符号链接可能需要提升`，管理员显示绿色 `● 已以管理员身份运行`。标题下方副标题：`Source（源）= 已存在的真实文件/文件夹 → Target（目标）= 要新建的链接路径（不能已存在）`。文案沿用来源。
2. **链接表格**（唯一滚动容器，表头 sticky）：
   - 列顺序沿用来源：`状态 | Source（源路径 / 真实数据） | Target（链接路径 / 新建） | 类型 | 创建时间`。
   - **Source 列按组纵向合并**：同一 Source 组在表格中展开为 `tbody`；组内第一行的 Source 单元格设置 `rowSpan = 组内记录数`，其余行不渲染 Source 单元格。合并单元格内容：Source 路径（单行省略，hover 显示完整路径）、组内链接数标识（如 `2 条链接`）、`添加同源链接` 按钮（点击打开添加对话框并预填该 Source）。
   - 组内各行：状态（色点 + 文案；tooltip 显示检测详情）、Target 路径（省略 + tooltip）、类型文案（`目录联接 (Junction)` / `目录符号链接` / `文件符号链接` / `链接（类型未知）`）、创建时间（`yyyy-MM-dd HH:mm:ss`）。
   - 组间用分隔线或交替底色区分；组内行间细线；合并单元格顶部对齐。
   - 行交互：单击选中 Target 行；双击或 Enter 打开链接；Delete 删除（走确认）；右键弹出菜单。点击合并的 Source 单元格不改变 Target 选中状态。
   - 空态：表格区域居中显示「暂无链接记录，点击“添加链接”创建」。
   - 列宽：状态约 96px、Source / Target 弹性（最小宽度约 180px）、类型约 150px、创建时间约 150px。
3. **底部操作栏**（按钮沿用来源并补一项）：`添加链接` / `打开链接` / `校验 / 刷新` / `删除链接` / `使用说明` / `导入旧配置` / `以管理员身份重启`（已管理员时隐藏或禁用，顶部显示绿色状态）。
4. **底部状态栏**：`共 2 个 Source · 3 条链接　|　正常 2　|　异常 1　|　配置：<data>\mkl.db`。未选中行时「打开链接 / 删除链接」禁用；空库时除「添加链接 / 校验·刷新 / 使用说明 / 导入旧配置」外禁用。
5. **右键菜单**（行上，六项沿用来源）：`打开链接` / `复制 Target（链接路径）` / `复制 Source（源路径）` / `在资源管理器中显示链接` / `校验 / 刷新` / `删除链接`。`复制` 通过主进程 `clipboard:write` 写剪贴板。
6. **反馈**：成功 / 失败轻提示用 Toast（1.5 秒自动消失）；数据库损坏、配置保存失败等用顶部常驻 Alert（可逐条关闭）。

### 5.2 添加链接对话框（Modal）

字段与布局沿用来源 `Show-AddDialog`：

- **Source**：文本框（支持粘贴路径）+ `浏览文件夹` / `浏览文件` 按钮；已通过「添加同源链接」打开时预填 Source。
- **Target**：父文件夹文本框 + `浏览` 按钮（只能选文件夹）+ 链接名称输入；下方显示 `完整 Target：<父目录>\<名称>` 预览。
- **类型**：下拉四选一——`自动（默认）` / `目录符号链接` / `目录联接 (Junction)` / `文件符号链接`；下方随选择显示说明（自动：文件夹用 Junction、文件用符号链接）。
- **错误区**：主进程 / 纯函数校验错误显示在表单内，不弹多个 MessageBox。
- **提交**：先调 `links:checkCreate`；有 `errors` 留在表单显示；有 `warnings` 弹警告确认 Modal（列出全部警告原因，按钮 `取消` / `继续创建`）；确认后调 `links:create`；成功关闭对话框并刷新列表（同 Source 的新记录并入已有 Source 组，新 Source 新建一组）；失败保留表单并显示错误。
- 按钮 `创建` / `取消`；点击遮罩不关闭；Esc 等同取消。

### 5.3 弹窗与反馈选型（按 design.md）

| 场景 | 组件 | 要点 |
| --- | --- | --- |
| 添加链接表单 | Modal | 集中输入三项后提交；内容不长、必须处理 |
| 创建前警告确认（权限 / 同步盘 / 网络 Source） | Modal | 一次列出全部警告；按钮 `取消` / `继续创建` |
| 删除链接确认 | ConfirmBubble | 锚定触发按钮（右键项 / 底部「删除链接」/ 行尾）；文案「只删除链接本身，不会删除 Source 内容」；链接不存在时改为「链接已不存在，是否只删除这条记录？」 |
| 使用说明 | 右侧抽屉（Drawer） | 四个部分：快速上手 / 创建链接 / 链接类型 / 注意事项；另加「状态说明」与「相同 Source 合并显示」说明；独立滚动 |
| 成功 / 失败轻提示 | Toast | 1.5 秒自动消失；失败 Toast 文案可读 |
| 数据库损坏 / 记录保存失败 / 刷新失败 | 顶部 Alert | 常驻可关闭，不自动消失 |

按钮文案写动作本身（`继续创建` / `取消`、`删除链接` / `取消`），不用「是 / 否」。

### 5.4 添加对话框的预填与校验提示

- 从组内「添加同源链接」打开：Source 预填该组值，Target 为空，光标落在父文件夹输入。
- Source 变更时若命中已有组，界面可在表单内提示「将加入已有 Source 组（当前 N 条链接）」——仅提示，不阻止新建（最终是否同组按规范化路径决定）。
- 类型下拉的「自动」项对文件 Source 仍为符号链接；主进程返回的 `resolvedKind` 可在错误区上方提示「将创建：目录联接 (Junction)」。

## 6. 存储、IPC 与数据流

### 6.1 数据目录、日志与环境

| 环境 | 数据目录 | 判定 |
| --- | --- | --- |
| dev | 项目根 `mkl-data/` | `process.env.ELECTRON_RENDERER_URL` 存在 |
| release | `app.getPath("userData")`（`%APPDATA%\mklink-manager`） | 否则 |
| e2e | `E2E=1` + `MKL_DATA_DIR` 指定的临时目录 | 主进程在 ready 前 `app.setPath("userData", dir)` |

- 短前缀 `mkl`：数据目录 `mkl-data/`、环境变量 `MKL_DATA_DIR`、数据库 `mkl.db`、日志 `mkl.log`、忽略规则 `mkl-data*/`。`package.json` 的 `name` 仍为 `mklink-manager`（用模板 `--name mklink-manager` 生成后，把模板的数据目录 / 日志 / 环境变量三处占位符结果改为 `mkl` 前缀，并同步所有引用处：忽略规则、ESLint 忽略项、日志器、主进程入口、e2e 启动辅助、AGENTS 与日志说明）。
- 数据库 `<data>/mkl.db`（WAL，会带 `-wal` / `-shm` 伴生文件）；e2e 额外测试缝 `MKL_LEGACY_IMPORT`（指定旧配置路径时导入不弹系统对话框）。
- 日志（electron-log 5.4.4）：dev 与 e2e 写项目根 `mkl.log`；release 写 `userData/mkl.log`；级别 dev/release `info`、e2e `debug`；console 非 e2e 只留 `warn`、e2e 静音。主进程前缀：`[start]`（含 data / db / log 路径、isAdmin）、`[quit]`、`[ipc <通道>]`、`[link-ops]`、`[db]`、`[legacy]`、`[preload]`、`[renderer gone]`；渲染进程走 `window.api.log(level, message)` 加 `[renderer]`；e2e 标题与结果自动进同一份 `mkl.log`。清空日志用 `Clear-Content mkl.log`，不删除文件。
- dev 也把 `userData` 指向 `mkl-data/`（按 electron 起步指南第 5 节建议，与 dsync 一致），Chromium 数据不污染真实用户配置。

### 6.2 IPC

| 通道 | 入参 | 返回 |
| --- | --- | --- |
| `app:info` | — | `{ isAdmin: boolean; dataDir: string; dbPath: string; logPath: string; version: string }` |
| `links:refresh` | — | `LinkView[]`（每条记录 + `state` / `stateText` / `message` / `actualTarget`；同时返回最新 `isAdmin` 可选） |
| `links:checkCreate` | `{ sourcePath: string; targetPath: string; kind: LinkKindChoice }` | `{ ok: boolean; errors: string[]; warnings: { code: string; message: string }[]; resolvedKind?: LinkKind; sourceType?: "Directory" \| "File" }` |
| `links:create` | `{ sourcePath: string; targetPath: string; kind: LinkKindChoice }` | `LinkView`（主进程重跑校验、创建链接、写库并返回该校验后的视图） |
| `links:delete` | `{ id: number }` | `{ removed: "link" \| "record" }`（链接不存在时只删记录为 `record`；拒绝或失败时抛错且不删记录） |
| `links:open` | `{ id: number }` | `void`（打开 Target 链接） |
| `links:reveal` | `{ id: number }` | `void`（资源管理器中定位 Target） |
| `clipboard:write` | `text: string` | `void` |
| `dialog:pick` | `mode: "sourceDir" \| "sourceFile" \| "targetParent"` | `string \| null` |
| `legacy:import` | —（或 `{ filePath?: string }`，e2e 用 `MKL_LEGACY_IMPORT`） | `{ cancelled: true } \| { imported: number; skipped: number; invalid: number; warnings: string[] }` |
| `app:elevate` | — | `void`（以管理员身份重启；用户取消或失败时抛错，当前实例保持） |
| `log:renderer` | `level, message` | `void` |

类型定义：`LinkRecord`、`LinkView`、`LinkStateCode`、`LinkKind`、`LinkKindChoice`（`"auto" | "Junction" | "SymbolicLink"`）、`LinkType`（`"Directory" | "File"`）放 `src/lib/` 的共享类型模块；`src/types/` 下声明 `Window.api`（与 preload 一一对应）。

约定：

- 所有入参在主进程校验：`id` 必须是数字且存在于库；`kind` 在枚举白名单；路径必须是字符串且长度上限合理（如 4096）；`text` 为字符串并限长。
- 打开 / 定位 / 删除只接受 `id`，不接受任意路径（防 renderer 侧被误用去打开或删除任意文件）。
- `links:refresh` 一次批量返回全部状态；MVP 无事件推送（数据量小）；后续如需进度再加事件。
- 失败统一抛出带中文原因的错误；主进程记录 `[ipc <通道>]` error 日志，渲染层显示在表单 / Toast / Alert。

### 6.3 数据流

```text
启动 → 打开 mkl.db（失败则备份 .broken-* 并从空库启动 + Alert）
     → links:refresh（link-ops 批量校验，含 isAdmin）
     → 渲染按规范化 source 分组 → 合并 Source 单元格

添加：组内「添加同源链接」/「添加链接」→ 表单 → links:checkCreate → 有错误留在表单；有警告弹确认
     → links:create（重校验 → 创建链接 → 写库）→ 关闭对话框 → 刷新视图（新行并入同 Source 组）

刷新：links:refresh → 更新各行状态与底部统计

删除：选中 Target 行 → 确认 → links:delete → 删链接（安全判定）→ 删记录 → 刷新
     链接不存在时确认 → 只删记录

导入：legacy:import → 选 symlinks.json → 解析 / 校验 / 重复跳过 → 事务写库 → 刷新
```

### 6.4 旧配置导入（symlinks.json）

- 格式兼容来源 `Read-Records`：`{ "symlinks": [ ... ] }` 或旧版直接数组；字段 `sourcePath`、`targetPath`、`type`、`linkKind`、`createTime`。
- 解析规则：`targetPath` 为空的记录丢弃计入 `invalid`；`targetPath` 大小写不敏感重复（与库中已有或文件内重复）跳过计入 `skipped`；`sourcePath` 缺失保留为空字符串（显示「（未记录 Source）」，不参与记录不一致判定）；`linkKind` / `type` 缺失时先用 `link-ops` 读取现有链接的实际类型推断，读不到时 `linkKind` 默认 `SymbolicLink`、`type` 默认 `Directory`（与来源 `Get-KindText` 回退表现接近），并在结果 `warnings` 中汇总推断条数。
- 导入在单个事务内写入；文件读取 / JSON 解析失败时返回可读错误（不动现有数据）；`createTime` 为空时用当前时间。
- 界面入口：底部「导入旧配置」按钮 → 主进程弹系统打开对话框（e2e 设了 `MKL_LEGACY_IMPORT` 时直接读该路径）→ 结果用 Toast 汇报「导入 N 条，跳过 M 条，无效 K 条」并刷新列表。
- 旧配置文件不复制也不修改；导入后本应用只读写 `mkl.db`。

### 6.5 数据库损坏处理

- 启动打开 / PRAGMA / 迁移抛错：关闭连接，把 `mkl.db`（若存在 `mkl.db-wal`、`mkl.db-shm` 一并）重命名为 `mkl.db.broken-<yyyyMMdd-HHmmss>`（备份失败则记日志并继续），新建空库，返回 `startupWarning`，界面用顶部常驻 Alert 提示「数据库读取失败，已备份到 …，从空列表开始」。
- 不跑 `PRAGMA integrity_check`（打开 / 查询抛错已覆盖大多数损坏，参照 dsync 的取舍）。
- 记录写入失败：事务回滚，抛出可读错误，写日志；创建链接成功但写库失败时界面单独提示（不删除已创建链接）。

## 7. 技术选型

对齐 [electron 起步指南](../pbp/electron项目起步指南.md) 的版本基线；项目从 [../pbp/templates/electron/](../pbp/templates/electron/) 模板生成：

| 层 | 选型 | 版本 |
| --- | --- | --- |
| 桌面壳 | Electron | 45.2.3 |
| 构建 | electron-vite + Vite | ^6.0.0 + ^8.3.6 |
| 前端 | Vue + TypeScript + vue-tsc | ^3.5.45 + ~6.0.3 + ^3.3.14 |
| Vue 插件 | @vitejs/plugin-vue | ^6.0.10 |
| 样式 | Tailwind CSS + @tailwindcss/vite | ^4.3.4 |
| 打包 | electron-builder（NSIS x64） | ^26.18.0 |
| 测试 | Vitest（node 环境） | ^5.1.0 |
| e2e | @playwright/test | ^1.65.0 |
| 日志 | electron-log | ^5.4.4 |
| 质量 | oxlint + oxfmt + ESLint | ^1.91.0 / ^0.76.0 / ^10.14.0 |
| Node 类型 | @types/node | ^24.12.2 |
| 包管理 | pnpm | 12.18.0（packageManager 固定） |

- 存储用 Node 内置 `node:sqlite`（Electron 45 自带 Node 24），**无原生依赖、不需要 electron-rebuild**（指南第 6 节）。
- OS 层（读取链接状态、创建、安全删除判定、管理员检测、UAC 重启）通过主进程调用系统自带 `powershell.exe` 完成，不引 `koffi` 或其他原生模块、不引外部库。
- 不引路由、Pinia、组件库：单窗口单页，状态用 `reactive` / composable；纯函数放 `src/lib`。
- 应用标识：`name` = `mklink-manager`、`productName` = `Mklink Manager`、`appId` = `com.mklink-manager.perphyyoung`、版本 `0.1.0`（版本号唯一来源 `package.json.version`）；窗口标题「软链接管理器 — Mklink Manager」；NSIS x64、输出 `release/`、卸载不删除 userData（electron 起步指南第 13 节）。
- 图标 `resources/icon.png` 512×512 RGBA（模板占位图标需替换）。`resources/icon.png` 的 dev / 打包后路径分支沿用模板。

## 8. 目录与分层原则

起步方案不列具体文件 / 目录树（随实现演进很快过期），只定不变量：

- 按 [electron 起步指南](../pbp/electron项目起步指南.md) 的框架定位分层：主进程与 Electron 相关代码放 `electron/`；渲染进程入口与样式放 `src/` 顶层；纯逻辑放 `src/lib/`（不 import `node:` 与 Electron，主进程与 renderer 共用，Vitest 在 node 环境覆盖）；`Window.api` 类型声明放 `src/types/`（与 preload 一一对应）。
- 职责边界：所有文件系统、SQLite、PowerShell 子进程、系统对话框、剪贴板与 shell 操作在主进程；renderer 只经 `window.api` 访问；纯函数（路径规范化、名称校验、分组与状态文案、旧配置解析）与界面组件按职责拆分，具体文件与组件数量在实现时决定。
- 测试：单元测试与源文件平铺 `*.test.ts`；e2e 在 `e2e/` 按场景拆分（两位数字前缀 spec），改 e2e 同步 `e2e/e2e-readme.md`；数据库模块不 import Electron / logger，保证可直接单测（需要时把主进程可测模块纳入 vitest include，参照 program-groups 的做法）。
- PowerShell 交互脚本内嵌在主进程 TS 代码中（字符串或 `?raw` 导入），随主进程打包，不依赖工作目录相对路径的 `.ps1` 资源。
- 顶层配置文件、`resources/icon.png`、`scripts/`、文档与 dev 数据目录（`mkl-data/`，不入库）沿用模板与指南约定，不在此重复列出。

## 9. 实施步骤

1. 用模板生成项目：`node templates/scaffold.mjs ../mklink-manager --name mklink-manager --title "Mklink Manager" --app-id com.mklink-manager.perphyyoung`（在 `pbp` 目录执行；注意目标目录已有本方案文档，可用临时目录生成后拷入）；按第 6.1 节把数据目录 / 日志 / 环境变量前缀改为 `mkl`；清理模板的示例 IPC、示例纯函数与对应 e2e 断言；跑通 `pnpm dev`、`pnpm check`、`pnpm e2e`。
2. OS 探针：在 Windows 11 实测 `powershell.exe` 对 Junction、目录符号链接、文件符号链接、嵌套链接、断链、普通目录、云占位符（如有）的 `LinkType` / `Target` / 链解析输出与错误文本；验证非管理员下 Junction 可创建、符号链接被拒的报错；确定链接操作模块的请求 / 响应 JSON 协议（单次 `inspect` 批量；`create` / `delete` / `elevate` 独立动作）。探针脚本评估后有用就放 `scripts/` 并登记 `scripts-readme.md`，否则留 `temp/`。
3. `src/lib` 纯函数与 Vitest 单测：路径规范化、名称校验、包含判定、自动类型、分组计数、状态文案、旧配置解析。
4. 主进程数据库模块：建表 / 迁移 / 增删查 / 删记录 / 导入事务 / 损坏备份；配临时库单测。
5. 主进程链接操作模块：批量读取状态 / 创建 / 安全删除 / 管理员检测 / 提权重启；用真实临时目录测试 Junction（无需管理员）；符号链接视环境权限验证。
6. IPC + preload + `Window.api` 类型声明（第 6.2 节全部通道与参数校验），串起主进程能力；`dialog:pick`、`clipboard:write`、`legacy:import` 的测试缝。
7. 界面：主表格（分组与合并单元格）、添加对话框、确认气泡、右键菜单、帮助抽屉、Toast / Alert、状态栏。
8. e2e：fixture 创建临时 source / target 目录与真实 Junction（Node `fs.symlinkSync(source, target, "junction")` 创建 fixture 链接，`MKL_DATA_DIR` 隔离）；按场景覆盖窗口骨架与空态、创建 Junction 与同源一对多合并（rowSpan / 组内链接数 / 添加同源链接）、状态校验与安全删除、旧配置导入（`MKL_LEGACY_IMPORT`）。e2e 固定以普通权限运行，符号链接用例按当前环境能否创建决定跳过或不在 e2e 覆盖。
9. `pnpm check` 全绿、`pnpm e2e` 通过；`pnpm release` 打 NSIS 包（由用户手动执行），本机安装验证管理员提示、UAC 重启与数据目录分离。

## 10. 验收标准

- 首次启动空库：表格空态提示；顶部管理员提示正确（非管理员橙色 + `以管理员身份重启` 可见；管理员绿色、按钮隐藏/禁用）；状态栏「共 0 个 Source · 0 条链接 | 正常 0 | 异常 0 | 配置：<mkl.db 路径>」。
- 非管理员下添加目录链接（类型自动）：Source 选已有目录、Target 父目录 + 名称提交 → 创建 Junction 成功；列表出现一行，状态「正常」，类型「目录联接 (Junction)」；资源管理器可访问链接内容；重启应用后记录仍在。
- **一对多合并**：对同一 Source 再添加第二个 Target（或使用组内「添加同源链接」预填 Source）→ 表格中该 Source 在 Source 列合并为一个单元格（跨 2 行），组内 2 行各自显示状态、Target、类型、创建时间；Source 单元格显示 `2 条链接`；底部显示 `共 1 个 Source · 2 条链接`。
- 添加文件符号链接（管理员或开发者模式；非管理员时出现权限警告确认）：创建成功，类型「文件符号链接」；删除后源文件仍在。
- 非法创建被拒并在表单内显示原因：Source 不存在、父目录不存在、Target 已存在、名称为 `bad:name` / `CON` / 末尾句点、Target 与 Source 相同、Target 位于 Source 内部、Target 在非 NTFS 盘或网络共享、Junction 指向文件或网络 Source。
- 同步盘或网络路径警告出现：取消则不创建且无记录；继续创建成功。
- 校验 / 刷新：手工删除 Source → 对应行「目标失效」；恢复 Source → 回到「正常」；手工删除 Target → 「链接不存在」；用普通目录替换 Target → 「不是链接」且删除被拒；手工把链接改指另一目录 → 「记录不一致」，tooltip 显示实际指向与记录值；嵌套链接链内层失效 → 「目标失效」。
- 删除：确认后只删除链接本身，Source 内容不变；链接不存在时确认后只删记录；Target 为普通文件 / 文件夹 / 其他重解析点时拒绝并提示；删除失败不删记录。
- 右键菜单六项、双击 / Enter 打开链接、Delete 删除、复制 Target / 复制 Source 写剪贴板、资源管理器定位均可用。
- 使用说明抽屉可打开 / 关闭，包含快速上手 / 创建链接 / 链接类型 / 注意事项 / 状态说明，并说明相同 Source 合并显示。
- 导入旧 `symlinks.json`（含两条同 Source 示例记录）：导入后合并为同一组两行；重复导入时已存在的 Target 跳过并提示；坏 JSON 或打开失败给出错误且不影响现有数据。
- 以管理员身份重启：非管理员点击触发 UAC 并以管理员身份重启（手动验证）；取消 UAC 保持当前实例并提示；e2e 不触发。
- 数据库损坏：启动备份为 `mkl.db.broken-*` 并从空库启动，顶部 Alert 提示备份路径；创建链接成功但写库失败时给出「链接已创建但记录保存失败」提示。
- 数据与日志位置：dev 写项目根 `mkl-data/mkl.db` 与 `mkl.log`；release 写 `%APPDATA%\mklink-manager\`；e2e 用 `E2E=1` + `MKL_DATA_DIR` 隔离，运行后项目内无数据残留；`mkl.log` 含 `[start]`（含 data / db / log）与 `[ipc <通道>]` 失败日志。
- 界面符合 design.md：深色主题、中文优先字体、按钮文案为动作、删除走 ConfirmBubble、警告确认走 Modal、Toast 1.5 秒自动消失、常驻问题走 Alert。
- `pnpm check` 全绿；`pnpm e2e` 通过；`pnpm release` 可打出 `release/Mklink Manager Setup x.y.z.exe`（本机安装验证由用户手动执行）。

## 11. 决策记录

| 编号 | 议题 | 结论 | 日期 |
| --- | --- | --- | --- |
| D1 | 来源与重写方式 | 以 Electron + Vue 重写 `SymlinkManager.ps1`（PowerShell + WinForms）；旧脚本只作行为参考，不保留为运行时依赖；沿用其 Source/Target 语义、链接类型、状态文案与安全护栏 | 2026-12-15 |
| D2 | 一对多数据模型 | 数据层仍一 Target 一条记录；分组是按规范化 `sourcePath` 的派生视图，不建组表；展示层 Source 列 `rowSpan` 合并 | 2026-12-15 |
| D3 | 存储 | 用 `node:sqlite` 的 `mkl.db`（`meta` + `links`，WAL）；旧 `symlinks.json` 一次性导入，不作为运行时存储 | 2026-12-15 |
| D4 | OS 链接操作实现 | 主进程经 `powershell.exe`（`-EncodedCommand` + stdin JSON + 单行 JSON 输出）完成状态读取、创建、删除判定与管理员检测；不引 koffi，不用 Node `lstat` 做删除资格判定（无法区分其他重解析点） | 2026-12-15 |
| D5 | 删除规则 | 只删 `SymbolicLink` / `Junction` 重解析点且必须能读到目标；非递归；删除与打开只接受记录 id；链接不存在时确认后只删记录；普通路径 / 云占位符等其他重解析点拒绝 | 2026-12-15 |
| D6 | 校验与警告分层 | 安全校验（存在性、名称、长度、盘类型、防循环、Junction 限制）强制拒绝；非管理员符号链接、同步盘、网络 Source 为警告，确认后继续（沿用来源） | 2026-12-15 |
| D7 | 路径长度 | 保留来源的 259 字符上限；长路径与 `\\?\` 用户输入留后续（读取链接目标时的扩展 / UNC 前缀归一保留） | 2026-12-15 |
| D8 | 项目标识与短前缀 | `name=mklink-manager`、`productName=Mklink Manager`、`appId=com.mklink-manager.perphyyoung`；数据 / 日志 / 环境变量短前缀 `mkl`（`mkl-data/`、`mkl.log`、`mkl.db`、`MKL_DATA_DIR`） | 2026-12-15 |
| D9 | 界面与弹窗 | 深色主题；添加表单 Modal、警告确认 Modal、删除 ConfirmBubble、使用说明右侧抽屉、Toast / 顶部 Alert（按 pbp/design.md） | 2026-12-15 |
| D10 | 旧配置导入 | 支持 `{symlinks:[...]}` 与旧数组；缺字段按现有链接推断；重复 target 跳过、坏文件报错不改库；e2e 用 `MKL_LEGACY_IMPORT` 绕过系统对话框 | 2026-12-15 |
| D11 | 数据库损坏 | 打开 / 迁移失败时备份为 `mkl.db.broken-<时间戳>`，从空库启动并经顶部 Alert 告知；不做 `integrity_check` | 2026-12-15 |
| D12 | mklink 类型范围 | 仅目录联接 Junction 与符号链接（目录 / 文件）；不做硬链接、挂载点、`/X`；仅 Windows 11 | 2026-12-15 |
| D13 | e2e 权限边界 | e2e 以普通权限运行，真实 Junction 全覆盖；符号链接按环境能否创建决定跳过；管理员重启仅手动验证 | 2026-12-15 |
| D14 | 非 MVP 能力 | 搜索、排序、批量操作、组级删除、折叠、自动发现、文件监听、修复记录不一致等一律留后续 | 2026-12-15 |

无待确认项。

## 12. 落地已知坑

- Electron 45 不随 `pnpm install` 下载二进制（指南第 1 节）：`node_modules/electron/dist` 缺失时执行 `pnpm exec install-electron`，国内加 `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/`。
- electron-vite 6 没有默认入口：main / preload / renderer 三端 `rollupOptions.input` 显式指定（模板已带，别删）。
- Playwright 启动 Electron 必须 `args: ["."]`；传 `out/main/main.js` 会让 `app.getAppPath()` 指向 `out/main`，preload 拼错白屏。e2e 启动环境要删除继承的 `ELECTRON_RENDERER_URL`（模板已带）。
- PowerShell 子进程：统一 `-NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand <UTF-16LE base64>`；脚本内设 `[Console]::OutputEncoding = [Text.Encoding]::UTF8` 与输出编码，否则中文路径乱码；参数一律经 stdin JSON 传，不要把用户路径拼进命令行字符串（含空格、`&`、`'`、`$` 的路径）。
- Windows 路径大小写不敏感、尾斜杠不固定；分组键与路径比较要按第 4.4 节规范化；`C:\a` 与 `C:\ab` 不能用字符串前缀判断包含。
- `Get-Item.Target` 在不同环节可能返回 `\\?\C:\...`、`\??\C:\...`、`UNC\server\share`、带尾斜杠或为空（云占位符）；读取结果必须经归一函数再比较与展示（来源 `Get-LinkTargetPath` 已处理，移植时不要丢）。
- 嵌套链接：判断目标是否存在要沿重解析链逐层检查（上限 16 层防环），不能直接用 `Test-Path` / `existsSync`（对断链可能返回假阳性）。
- 删除链接绝不能递归：目录链接用 `Directory.Delete(path, false)`（或等价非递归删除），文件用 `File.Delete`；对 Junction 使用递归删除会跟随删除 Source 内容。删除前先确认 `LinkType ∈ {SymbolicLink, Junction}` 且能读到目标。
- 创建链接成功但写库失败：不要回滚删除链接（用户资产已建立），明确提示并记日志。
- 管理员重启：dev 模式是 `electron.exe` + 项目路径，release 是安装后的 exe；dev 下参数必须带 `app.getAppPath()`；UAC 取消会抛错，需捕获并提示，不要退出当前实例；e2e 下跳过。
- `startupWarning` / 数据库损坏提示要在首屏渲染后弹出，不要阻塞窗口创建；数据目录、配置文件路径在 `[start]` 日志首行完整打印。
- 日志清空用 `Clear-Content mkl.log`，不要删除正在写入的文件（主进程持有句柄）。
- e2e：普通权限可创建 Junction（Node `fs.symlinkSync(src, dst, "junction")` 也可作为 fixture 与断言工具）；文件符号链接在无管理员且未开开发者模式的机器会失败，对应用例不能写死必须成功；系统对话框（打开文件 / 选目录）不能用 Playwright 驱动，e2e 用输入路径与 `MKL_LEGACY_IMPORT` 测试缝绕开。
- SQLite WAL 会生成 `mkl.db-wal` / `mkl.db-shm`，备份与清理损坏库时一并处理；数据库与日志都不入库（`mkl-data*/`、`*.log` 已进 `.gitignore`）。
- 来源 `.ps1` 文件头带 BOM，读来源参考行为时注意；本应用无需解析 `.ps1`。

## 13. 与来源功能对照

| 能力 | 来源 `SymlinkManager.ps1` | mklink-manager MVP |
| --- | --- | --- |
| 主列表 | DataGridView 逐行平铺（同 Source 重复显示） | 同 Source 合并 Source 单元格（一对多）；其余列每 Target 一行 |
| Source / Target 语义与方向 | 明确标注并在帮助中解释 | 保留（副标题、表头、帮助文案沿用） |
| 添加链接 | 模态对话框、Source 文件夹 / 文件选择、Target 父目录 + 名称、4 种类型、校验、权限 / 同步盘 / 网络警告 | 保留；新增「添加同源链接」预填 Source；错误在表单内展示；警告一次确认 |
| 校验 / 刷新 | `Get-LinkState` 7 种状态与 tooltip 详情 | 保留（主进程批量 PowerShell 校验） |
| 类型显示 | `目录联接 (Junction)` / `目录符号链接` / `文件符号链接` / 未知 | 保留，文案一致 |
| 删除 | 只删重解析点，拒绝普通路径 / 其他重解析点；链接不存在时只删记录 | 保留（Safety 规则与文案一致）；确认交互改为 ConfirmBubble |
| 打开 / 复制 / 定位 / 双击 / Enter / Delete / 右键菜单 | 有 | 保留 |
| 管理员提示与以管理员身份重启 | 有 | 保留（顶部状态 + 底部按钮 / UAC 重启） |
| 使用说明 | 4 标签弹窗（快速上手 / 创建链接 / 链接类型 / 注意事项 + 状态说明） | 右侧抽屉承载同样内容 + 合并显示说明 |
| 配置存储 | `symlinks.json`（优先脚本目录，可写失败回退 LOCALAPPDATA/TEMP） | `mkl.db`（SQLite，dev `mkl-data/`、release `userData`）；旧 `symlinks.json` 导入 |
| 配置容错 | JSON 损坏备份 `.broken-时间戳` 并空列表启动 + 提示 | 数据库打开失败备份 `.broken-时间戳` 并空库启动 + Alert |
| 日志 | `symlink-manager.log` 自写文件 | `mkl.log`（electron-log，dev / release / e2e 同一套约定） |
| 自检 | `-SelfTest` 内置自检 | 由 Vitest 单测 + Playwright e2e 替代 |
| 界面 | WinForms 浅色、无分组 | Electron + Vue 3 + Tailwind 4 深色、Source 分组合并 |

不保留的：WinForms 界面、脚本同目录级数据路径回退逻辑（改为应用数据目录）、`-SelfTest` 参数、PowerShell 版 GUI 入口脚本（`start.bat`）。

## 14. 后续细化

- 硬链接（`/H`）与挂载点等其他 mklink 形式
- 长路径（>259）与用户输入 `\\?\` 前缀支持
- 批量选择、批量删除（带二次确认）、组级删除
- 搜索、排序（Source / Target / 创建时间 / 状态）、组折叠、拖拽排序
- 自动发现目录下未登记的链接（扫描并提示「添加为记录」）
- 文件系统监听自动刷新状态
- 「记录不一致」一键修复（把记录的 Source 重绑为实际指向，或忽略）
- 开发者模式 / 符号链接权限更细检测与提示
- 浅色主题切换、窗口状态记忆
- 组备注、最近使用排序
- 全量配置导出 / 备份
- 托盘常驻、开机自启（若确认需要）

## 15. 实现状态

方案阶段，未开始实现。
