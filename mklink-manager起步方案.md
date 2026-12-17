# mklink-manager 起步方案

## 速览

一句话：Windows 11 下管理 `mklink`（目录联接 Junction 与符号链接）的 Electron 桌面工具；从 PowerShell 版 [SymlinkManager](<https://github.com/kadidalax/SymlinkManager>) 迁移，核心改进是「同一 Source 的记录在表格中合并展示，Source ↔ Target 一对多」。

| 章节 | 内容 | 读它来判断 |
| --- | --- | --- |
| [1 定位](#1-定位) | 与来源 `SymlinkManager` 的关系、核心行为 | 要不要做、与来源的差异 |
| [2 MVP 范围](#2-mvp-范围) | 做 / 不做清单 | 本期交付边界 |
| [3 核心概念与数据模型](#3-核心概念与数据模型) | Source / Target / 一对多分组、SQLite 表、状态模型 | 数据模型是否支撑一对多 |
| [4 链接操作与安全约束](#4-链接操作与安全约束) | 类型与自动规则、创建校验、创建/删除实现、路径规范化 | 安全与实现路线 |
| [5 界面](#5-界面mvp) | 主窗口、合并单元格、添加 / 编辑对话框、弹窗选型 | 交互是否复刻来源并完成改进 |
| [6 存储、IPC 与数据流](#6-存储ipc-与数据流) | 数据目录、IPC、导出与增量导入、数据流 | 主进程 / 渲染进程边界 |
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
- **存储改用 SQLite**：按 [electron 起步指南](../pbp/electron项目起步指南.md) 第 6 节使用 Node 内置 `node:sqlite`；记录支持全量导出为版本化 JSON 与增量合并导入。
- **深色界面与统一交互规范**：按 [../pbp/design.md](../pbp/design.md) 选择弹窗类型、字体与字号、状态反馈。

典型场景（来源现有配置）：

```text
Source（真实数据，已存在）            Target（新建的链接路径，不能已存在）
D:\skills-hub\modern-web-guidance\skills\modern-web-guidance
                                  ├─► C:\Users\py\.trae-cn\skills\modern-web-guidance
                                  └─► C:\Users\py\.codebuddy\skills\modern-web-guidance
```

两个 Target 共用同一个 Source，合并为一格显示；双击任一 Target 行打开编辑链接对话框，右键菜单可打开 Target / Source；删除链接不影响 Source 数据。

## 2. MVP 范围

做：

- 启动加载已登记链接并校验状态（7 种状态沿用来源：正常 / 目标失效 / 链接不存在 / 不是链接 / 链接异常 / 记录不一致 / 记录无效）
- **同 Source 合并展示**：按规范化 `sourcePath` 分组，Source 列合并为一个单元格（跨组内全部 Target 行）；行数本身表达链接数，不显示链接数徽标；路径右侧 hover / 聚焦时显示 `+` 图标按钮（`title` / `aria-label` 为「添加同源链接」）作为添加入口
- 同 Source 内 Target 排序：组内多个 Target 时，悬停 Target 单元格右侧显示上移 / 下移箭头，只允许同组相邻交换（首行上移、末行下移禁用）；顺序保存到 `localStorage` 键 `mkl.targetOrder`，重启保留
- 添加链接：Source（输入或浏览文件夹 / 文件）、Target 父文件夹 + 链接名称（或完整 Target）、类型选择（自动 / 目录符号链接 / 目录联接 / 文件符号链接）；创建前校验与警告确认
- 编辑链接：右键菜单首项打开与添加链接相同的弹窗，预填 Source / Target 父文件夹 + 名称 / 类型；保存时同步移动或重建实际链接并更新记录；`NotLink` / `BadLink` 拒绝编辑，`Missing` / `Invalid` 按新值创建
- 删除链接：只删链接本身（安全判定同来源）；链接不存在时确认后只删记录；普通路径与其他重解析点拒绝删除
- 移除条目：所有状态均可使用，只删除本应用数据库记录、不再追踪；不调用磁盘删除，不触碰实际链接 / 普通路径 / Source 内容
- 打开 Target（右键菜单）、打开 Source（右键菜单）、双击行编辑链接、右键菜单复制 Target / Source 路径、校验·刷新、右键菜单「删除链接」；底部不提供「打开链接」「删除链接」按钮；行 Enter / Delete 不触发打开或删除
- 校验 / 刷新（实时重新读取每条链接的状态，不落库）
- 管理员状态提示（顶部）、以管理员身份重启
- 使用说明（居中弹窗，宽 90% 可用宽度，固定高度 `h-[380px] max-h-full`，切换页签时头部与页签栏固定、仅下方内容区切换/滚动；5 个横向页签：快速上手 / 创建链接 / 链接类型 / 注意事项 / 状态说明）
- 全量导出 / 增量导入：将全部已登记记录导出为版本化 JSON（`mklink-manager-links` v1，不含 `id` 与运行时校验状态）；从同格式文件增量导入，按 Target 合并（新增、更新元数据、跳过一致、冲突保留本地、无效跳过）；不删除本地记录、不改动磁盘链接；旧配置导入已下线
- 底部统计：Source 数、链接条数、正常 / 异常数、配置（数据库）路径
- 工程配套：日志 `mkl.log`、Vitest 单测、Playwright e2e、electron-builder NSIS x64 打包

不做（留后续）：

- 硬链接（`mklink /H`）、目录挂载点、`/X` 等其他 mklink 形式（来源也只支持 Junction 与符号链接）
- 批量选择 / 批量删除 / 组级删除、搜索、其它列排序（Source 列三态排序已支持）、组折叠、拖拽
- 自动发现未登记的链接、文件系统监听自动刷新
- 一键修复「记录不一致」（按实际指向自动重绑记录）
- 长路径（> 259）与用户输入 `\\?\` 前缀（内部读取链接目标时的前缀归一仍保留）
- 托盘常驻、开机自启、全局热键、多窗口、多语言、主题切换
- 兼容旧 `symlinks.json` 导入（已下线，仅接受本应用导出的 `mklink-manager-links` v1 格式）；注册表 / 系统级迁移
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

分组键规范化：`sourcePath` 取绝对路径、统一反斜杠、去掉尾斜杠（盘符根除外）、比较时忽略大小写（Windows 路径大小写不敏感）；展示用组内首次写入的原样路径。`sourcePath` 为空的记录（历史数据可能缺失）单独成一组，界面显示「（未记录 Source）」，状态判定跳过「记录不一致」比对（与来源一致）。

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
- `target_path` 唯一（`COLLATE NOCASE`，Windows 路径大小写不敏感），防止同一 Target 被登记两次；`source_path` 允许为空字符串（历史数据缺 Source），分组在展示层做。
- 不存链接的实时状态、不存「组」表、不存备注等后续字段；`meta` 先放 `schema_version`，后续设置 / 迁移加键。
- 迁移机制起步就建好：启动时读 `meta.schema_version`，按版本顺序执行未应用的迁移并写回；迁移放在事务里。
- 写入与删除放事务；创建链接成功但写库失败时不静默——界面提示「链接已创建，但记录保存失败」并写日志（沿用来源行为）。

### 3.3 状态模型

每条记录对应一个状态；文案 / 含义沿用来源 `Get-LinkState` 与 `Get-KindText`；状态配色统一见 [design.md 颜色约定](design.md#颜色约定)：

| Code | 显示文案 | 判定（沿用来源） | 处理 |
| --- | --- | --- | --- |
| `Ok` | 正常 | Target 存在、是重解析点、沿目标链（最多 16 层）最终目标存在、实际指向与记录的 `sourcePath` 一致（忽略大小写与尾斜杠） | 正常展示 |
| `Broken` | 目标失效 | Target 是链接但实际指向（含嵌套链接链）不存在 | 提示 Source 或其链接目标已不存在 |
| `Missing` | 链接不存在 | Target 路径已不存在（被手工删除或移动） | 可确认后只删记录 |
| `NotLink` | 不是链接 | Target 现在是普通文件 / 文件夹（不是重解析点） | 工具不删除该路径 |
| `BadLink` | 链接异常 | 是重解析点但读不到链接目标 | 提示无法读取链接目标 |
| `Mismatch` | 记录不一致 | 链接实际指向与记录的 `sourcePath` 不一致（链接仍可用，记录过期） | tooltip 显示实际指向与记录值 |
| 记录无效 | 记录无效 | `targetPath` 为空（旧导入兜底；正常库受约束不会出现） | — |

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

### 4.3 创建、编辑、删除与列表读取实现

- **统一由主进程的链接操作模块调用系统 `powershell.exe`** 完成 OS 层操作：批量读取状态、创建链接、安全删除判定与执行、管理员检测、以管理员重启。实现方式：脚本经 `?raw` 导入并随主进程打包，运行时写入 `%TEMP%/mkl-link-ops-<pid>.ps1`（UTF-8 BOM），以 `powershell.exe -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File <临时脚本>` 执行（脚本体积超过命令行上限，不能用 `-EncodedCommand`）；请求 JSON 以 base64 经 stdin 传入，结果输出单行 base64 编码的 UTF-8 JSON（外层 `{ ok, result | error }`），进程退出时清理临时脚本。
  - 选 PowerShell 的理由：复用来源已验证的语义——`Get-Item` 的 `LinkType`（精确区分 `SymbolicLink` / `Junction` / 其他重解析点如云占位符）、`Target` 读取（含 UNC / 扩展前缀归一）、嵌套链接链检查、安全删除判定；Node 的 `lstat` 无法区分其他重解析点，做不到同等删除保护；不引入 `koffi` 等原生依赖。program-groups 已有「主进程通过 powershell.exe 子进程批量取图标」的先例。
  - 批量化：`refresh` 一次 PowerShell 调用批量校验全部记录并返回数组（单条约几百 KB 的数据量无压力）；不会为每条记录起一次进程。
- **创建**：`New-Item -ItemType Junction|SymbolicLink -Path <target> -Target <source> -ErrorAction Stop`（与来源 `New-Link` 一致）；创建后确认 Target 是重解析点；再写库。写库失败时提示「链接已创建但记录保存失败」（不删除已创建的链接）。
- **编辑**：`links:checkUpdate` / `links:update`。校验复用创建规则，但旧 Target 自身允许存在；旧 Target 存在时必须是可读目标的 `SymbolicLink` / `Junction`（`NotLink` / `BadLink` 拒绝），无旧 Target（`Missing` / `Invalid`）按新值创建。PowerShell `update` 先校验再调整磁盘链接：旧 Target 缺失则直接在新 Target 创建；目标不变（改 Source 或类型）时先在父目录创建临时链接、校验、安全删除旧链接、再把临时链接改名到目标（`Directory.Move` / `File.Move` 只改链接条目）；目标变化时先在新 Target 创建链接，再安全删除旧 Target，失败时清理新链接并尝试恢复旧链接。磁盘成功后更新数据库并保留原 `createTime`；写库失败尝试将磁盘回滚到旧记录。保存时始终以实际链接状态为准（主进程不再仅凭数据库字段相等跳过）：只有 Target 相同、旧 Target 存在且为可安全处理的链接、实际指向与期望 Source 一致（忽略大小写与尾斜杠）且实际 LinkType 与期望类型一致时才跳过磁盘操作；记录字段未变但实际指向已变化（记录不一致）、Target 缺失，或 Target 不变而 Source 改变时均按新值重建 / 创建链接。新 Target 已被文件占用或被其他记录登记时拒绝；符号链接相关修改沿用管理员/开发者模式警告与失败提示。安全删除判定抽取为共用函数（`Get-SafeRemovableLink` / `Remove-ReparsePoint`）。
- **删除**：主进程只接受记录 `id`（不接受 renderer 传任意路径），从库读出 `targetPath` 后校验：必须是完整绝对路径（不以相对路径解析、不展开环境变量，防数据库被篡改导致误删）→ 存在 → 是重解析点 → `LinkType` ∈ {`SymbolicLink`, `Junction`} 且能读到目标 → 目录用非递归目录删除（`Directory.Delete(path, false)`）、文件用 `File.Delete(path)` → 确认路径已消失。
  - 普通文件 / 普通文件夹 / 云占位符等其他重解析点：拒绝并提示（不删、不删记录）。
  - 链接已不存在（Target 缺失）：确认后只删数据库记录。
  - 删除链接成功后删数据库记录；删除失败不删记录。
- **移除条目**：`links:remove-record` 只接受记录 `id`，查库存在后仅调用 `db.deleteLink(id)` 删除数据库记录并写日志 `[links] remove-record`；不调用 PowerShell / `shell` / 文件删除。对所有状态可用（包括正常链接、`NotLink`、`Missing` 等）：实际链接或普通路径留在磁盘上，仅停止追踪；与 `links:delete` 分离，`links:delete` 对 `NotLink` 仍报安全错误，保证删除链接路径不会误删普通路径。
- **打开 Target / 打开 Source**：`links:open` 查库后用 `shell.openPath(targetPath)` 打开 Target 链接；`links:open-source` 用 `shell.openPath(sourcePath)` 直接打开 Source，记录未记录 Source（空字符串）时抛可读错误。两者都只接受 `id`；不再提供「在资源管理器中显示链接」。
- **管理员检测**：`link-ops.inspect` 同一批返回 `isAdmin`（`WindowsPrincipal.IsInRole(Administrator)`，同来源 `Test-Admin`）。
- **以管理员身份重启**：`app:elevate` 用 PowerShell `Start-Process -Verb RunAs` 重新启动当前应用（release：`process.execPath`；dev：`process.execPath` + 项目路径 `app.getAppPath()`），成功后 `app.quit()`；用户取消 UAC 时保持当前实例并提示。e2e 下不执行该操作。UAC 提升后的新进程不继承自定义环境变量，因此启动时显式转发 `--mkl-data-dir=<当前数据目录>`；新进程用 `process.defaultApp === true` 兜底判 dev，并解析该参数恢复数据目录。不转发 dev server 地址：`electron-vite dev` 在旧 Electron 退出时会直接退出并关闭 dev server，dev 下提权后的新进程按无 devUrl 分支加载已构建的 `out/renderer/index.html`（无 HMR）；release 加载内置产物，提权重启已验证正常。
- **文件路径选择**：Source 的「浏览文件夹 / 浏览文件」与 Target 父目录的「浏览」由主进程 `dialog.showOpenDialog` 完成（`openDirectory` / `openFile` 两种模式）；全量导出用 `dialog.showSaveDialog` 选保存路径，增量导入用 `dialog.showOpenDialog` 选 JSON 文件（e2e 用测试缝绕过，见第 6.4 节）。
- **并发**：MVP 单窗口、操作串行；刷新 / 创建 / 删除进行中禁用对应按钮，避免同一时刻重叠执行。

### 4.4 路径与名称纯函数

放 `src/lib/` 的纯函数模块（不依赖 Node / Electron，主进程与 renderer 共用，Vitest 覆盖）：

- 输入规范化：trim、去首尾引号、展开环境变量、`path.win32` 归一、去尾斜杠（根除外）、判断绝对路径（`X:\...` 或 `\\...`）。
- 编辑预填拆分：`splitParentAndName` 把 Target 完整路径拆成父目录与最后一段名称（兼容正斜杠、尾斜杠、盘符根与 UNC）。
- 表格显示拆分：`splitPathTail` 保留原始字符拆出 prefix / leaf / suffix（尾分隔符归 suffix，盘符根与空串无 leaf），供 Source / Target 最后一段仅按颜色区分使用（整段路径连续单行显示）。
- 名称校验（见 4.2 第 4 条）。
- 分组键：小写化 + 统一分隔符 + 去尾斜杠。
- Source 排序：`nextSourceSort` 三态循环 `original → asc → desc → original`；`sortSourceGroups` 按 `sourcePath` 自然排序（`localeCompare("zh-CN", { numeric: true, sensitivity: "base" })`），空 Source 组在升 / 降序固定最后，组内 `links` 顺序不变，入参不修改；偏好读写：`SOURCE_SORT_STORAGE_KEY = "mkl.sourceSort"`、`parseSourceSortMode`（仅接受 `asc` / `desc`，其余回退 `original`）、`serializeSourceSortMode`（`original` 返回 `null` 用于删键）。
- Target 组内排序：`TARGET_ORDER_STORAGE_KEY = "mkl.targetOrder"`；`parseTargetOrder` 只接受 `Record<string, 正整数数组>`（过滤非法条目，忽略 `__proto__` 等危险键）；`serializeTargetOrder` 省略空数组，全空返回 `null`；`applyTargetOrder` 按存储 id 顺序排列、新 id 追加末尾、失效 id 忽略且不修改入参；`moveLinkInGroup` 只交换组内相邻项，边界 / 未知 id 返回 `null`。
- 包含判定：`isInside(child, parent)`（大小写不敏感、按路径段比较，避免 `C:\ab` 误判为 `C:\a` 的子路径）。
- 读取到的链接目标前缀归一（`\\?\`、`\??\`、`UNC\`，来源 `Get-LinkTargetPath` 规则）。

## 5. 界面（MVP）

单窗口（初始约 1000×680，最小 900×600；不记忆窗口状态），不设应用菜单，关闭即退出。深色主题（`color-scheme: dark`、中文优先字体栈、字号 / 对比度 / 弹窗规范遵循 [../pbp/design.md](../pbp/design.md)）。

### 5.1 主窗口（自上而下）

1. **顶部 header**：左侧标题「符号链接管理器」与版本号 `v<version>`（紧跟标题右侧，`text-xs text-slate-400`，无边框徽标，构建期 `APP_VERSION` 注入）；右侧管理员状态：非管理员显示 `● 未以管理员运行：目录联接可用，其他类型链接可能需要提升`，管理员显示 `● 已以管理员身份运行`（配色见 [design.md 颜色约定](design.md#颜色约定)）。标题下方副标题：`Source（源）= 已存在的真实文件/文件夹 → Target（目标）= 要新建的链接路径（不能已存在）`。副标题沿用来源，管理员提示按本方案文案。
2. **链接表格**（唯一滚动容器，表头 sticky）：
   - 列顺序沿用来源：`状态 | Source（源路径 / 真实数据） | Target（链接路径 / 新建） | 类型 | 创建时间`；表头全部左右居中（数据行仍仅状态 / 类型居中）。
   - **Source 列按组纵向合并**：同一 Source 组在表格中展开为 `tbody`；组内第一行的 Source 单元格设置 `rowSpan = 组内记录数`，其余行不渲染 Source 单元格。合并单元格内容：Source 路径（整段连续单行末尾省略，仅末段用颜色区分 emerald-200，完整路径放 tooltip）与右侧 24px `+` 图标按钮（默认透明占位，hover 或键盘聚焦显示；`title` / `aria-label` 为 `添加同源链接`，点击打开添加对话框并预填该 Source）；空 Source 组不显示按钮，占位「（未记录 Source）」弱色不高亮；不显示链接数徽标。
   - **Source 表头三态循环排序**：Source 表头内居中排序按钮（`aria-label="Source 排序"`，仅显示方向箭头：原序双向箭头灰色，升序向上箭头 / 降序向下箭头 `sky-300`，不显示状态文字与 `title` 说明；`th` 带 `aria-sort`，按钮带 `data-sort-state`）；点击按 `原序 → 升序 → 降序 → 原序` 循环；仅重排 Source 合并组，组内 Target 行顺序不变；升 / 降序按 Source 路径忽略大小写 + 数字自然排序，空 Source 组固定最后；偏好持久化到 `localStorage` 键 `mkl.sourceSort`（仅存 `asc` / `desc`，原序删键，非法值回退原序），`LinkTable` setup 同步读取避免首帧跳序，读写 `try/catch` 失败保留会话排序；不写库、不参与导出 / 导入。
   - **Target 组内上下移**：仅组内 Target 数量 > 1 时，Target 单元格右侧预留约 52px 箭头栏（两个 24px 按钮：`aria-label` 为 `上移 Target` / `下移 Target`，`data-testid` 为 `move-target-up` / `move-target-down`，14px 内联箭头，无 `title` 说明）；默认 `opacity-0 pointer-events-none`，悬停 Target 单元格（`group/target`）或键盘焦点进入（`group-focus-within/target`）时显示；单 Target 组不渲染；首行上移禁用、末行下移禁用（`disabled:opacity-30`）；`@click.stop` 且阻止双击冒泡，不选中行、不打开编辑弹窗；只交换同组相邻项，不跨组。顺序持久化到 `localStorage` 键 `mkl.targetOrder`（JSON `{ groupKey: [linkId...] }`），setup 同步读取，非法结构回退 `{}`；新链接追加末尾、失效 id 忽略、改 Target 名保留位置、改 Source 换组追加；不写库、不参与导出 / 导入。
   - 组内各行：状态（色点 + 文案；tooltip 显示检测详情，左右居中）、Target 路径（整段连续单行末尾省略，仅末段用颜色区分 cyan-200，完整路径放 tooltip；右侧悬停箭头栏）、类型文案（只显示中文，最长 6 字：`目录联接` / `目录符号链接` / `文件符号链接` / `未知链接`，左右居中）、创建时间（`yyyy-MM-dd HH:mm:ss`）。
   - 分隔线：表头与数据行每列之间有竖向列线（`slate-800`），组间线与表头底线为 `slate-700`，组内行线为 `slate-800`；最后一行下方也显示行线；类型列宽按最长 6 字设计（`w-32`）。
   - 组间用分隔线或交替底色区分；组内行间细线；合并单元格顶部对齐。
   - 行交互：单击选中 Target 行；双击打开编辑链接；右键弹出菜单；键盘 Enter / Delete 不触发打开或删除。点击合并的 Source 单元格不改变 Target 选中状态。
   - 空态：表格区域居中显示「暂无链接记录，点击“添加链接”创建」。
   - 列宽：状态约 96px、Source / Target 弹性（最小宽度约 180px）、类型约 150px、创建时间约 150px。
3. **底部操作栏**（按钮沿用来源并补导出 / 导入，已下线「打开链接」「删除链接」）：左侧主操作组 `添加链接` / `校验 / 刷新` / `全量导出`、`增量导入`；右侧工具组 `使用说明` / `以管理员身份重启`（已管理员时隐藏或禁用，顶部显示管理员状态）。删除仅通过右键菜单。按钮配色与分组见 [design.md 颜色约定](design.md#颜色约定)。
4. **底部状态栏**：`共 2 个 Source · 3 条链接　|　正常 2　|　异常 1　|　配置：<data>\mkl.db`。空库时除「添加链接 / 校验·刷新 / 使用说明 / 全量导出 / 增量导入」外禁用。
5. **右键菜单**（行上，八项，所有状态相同，分三组带分隔线）：`编辑链接` / `打开 Target` / `打开 Source` ｜ `复制 Target（链接路径）` / `复制 Source（源路径）` / `校验 / 刷新` ｜ `移除条目` / `删除链接`；`编辑链接` 在首项，打开 Target / Source 相邻，不再提供「在资源管理器中显示链接」；`复制` 通过主进程 `clipboard:write` 写剪贴板。菜单配色、色点与左色条见 [design.md 颜色约定](design.md#颜色约定)。
6. **反馈**：成功 / 失败轻提示用 Toast（1.5 秒自动消失，位于底部按钮上方），tone 与配色见 [design.md 颜色约定](design.md#颜色约定)；数据库损坏、配置保存失败等用顶部常驻 Alert（可逐条关闭）。

### 5.2 链接对话框（Modal，添加 / 编辑复用）

`LinkDialog` 复用于「添加链接」与「编辑链接」，字段与布局沿用来源 `Show-AddDialog`：

- **模式**：`link` 为空 = 添加（标题「添加链接」，按钮 `创建`，警告确认「创建前确认」/ `继续创建`）；`link` 为当前行 = 编辑（标题「编辑链接」，按钮 `保存`，警告确认「编辑前确认」/ `继续保存`）。
- **编辑预填**：Source = `link.sourcePath`；Target 父文件夹与链接名称由 `splitParentAndName(link.targetPath)` 拆出；类型按 `link.linkKind` / `link.type` 映射为 `目录联接` / `目录符号链接` / `文件符号链接`；`createTime` 不展示，保存时保留原值。
- **Source**：文本框（支持粘贴路径）+ `浏览文件夹` / `浏览文件` 按钮；已通过「添加同源链接」打开时预填 Source。
- **Target**：父文件夹文本框 + `浏览` 按钮（只能选文件夹）+ 链接名称输入；下方显示 `完整 Target：<父目录>\<名称>` 预览。
- **链接名称快捷填入**：链接名称输入框右侧有 `填入最后一段` 按钮（样式同「浏览」）；取当前 Source 路径最后一段覆盖写入链接名称并聚焦输入框，`完整 Target` 预览同步更新；兼容尾斜杠 / 正斜杠 / 成对引号；Source 为空或为根目录（如 `D:\`）时按钮禁用。
- **宽度**：链接对话框与使用说明弹窗宽度为可用宽度（遮罩内容区，窗口宽度 − 32px）的 90%，随主窗口宽度变化；警告确认弹窗保持原宽度上限。
- **类型**：下拉四选一——`自动（默认）` / `目录符号链接` / `目录联接 (Junction)` / `文件符号链接`；下方随选择显示说明（自动：文件夹用 Junction、文件用符号链接）。编辑模式预填当前记录的链接类型。
- **错误区**：主进程 / 纯函数校验错误显示在表单内，不弹多个 MessageBox。
- **提交**：添加先调 `links:checkCreate`，确认后调 `links:create`；编辑先调 `links:checkUpdate`，确认后调 `links:update`。有 `errors` 留在表单显示；有 `warnings` 弹警告确认 Modal（列出全部警告原因）；成功关闭对话框并更新列表（添加并入同 Source 组，编辑替换原行并保持选中，Toast 分别为 `已创建链接` / `已更新链接`）；失败保留表单并显示错误。
- 编辑保存按第 4.3 节规则同步调整实际链接与数据库记录；不修改 `createTime`。
- 按钮随模式为 `创建` / `保存` 或 `取消`；点击遮罩与按 Esc 均不关闭，只能显式点击 `关闭` / `取消`（或保存成功后自动关闭）。

### 5.3 弹窗与反馈选型（按 design.md）

| 场景 | 组件 | 要点 |
| --- | --- | --- |
| 添加 / 编辑链接表单 | Modal | 复用 `LinkDialog`；集中输入字段后提交；编辑预填当前值 |
| 创建 / 编辑前警告确认（权限 / 同步盘 / 网络 Source） | Modal | 一次列出全部警告；按钮 `取消` / `继续创建` 或 `继续保存` |
| 删除链接确认 | ConfirmBubble | 锚定右键触发位置；文案「只删除链接本身，不会删除 Source 内容」；链接不存在时改为「链接已不存在，是否只删除这条记录？」 |
| 移除条目确认 | ConfirmBubble | 所有状态可用；标题与按钮为 `移除条目`，`aria-label` 为 `移除条目`；文案说明只删除本应用记录，不删除实际链接 / Target 路径上的任何内容 / Source 内容 |
| 使用说明 | 居中弹窗（Modal） | 与添加链接同宽（可用宽度 90%），固定高度 `h-[380px] max-h-full`；5 个横向页签：快速上手 / 创建链接 / 链接类型 / 注意事项 / 状态说明；默认快速上手，支持点击与左右方向键切换；切换时弹窗位置与头部 / 页签栏固定，仅下方内容区切换并独立滚动 |
| 成功 / 警告 / 失败轻提示 | Toast | 1.5 秒自动消失，位于底部按钮上方；tone 与配色见 [design.md 颜色约定](design.md#颜色约定)；导入有冲突或无效条目时用 `warn` |
| 数据库损坏 / 记录保存失败 / 刷新失败 | 顶部 Alert | 常驻可关闭，不自动消失 |

按钮文案写动作本身（`继续创建` / `继续保存` / `取消`、`删除链接` / `取消`），不用「是 / 否」。

### 5.4 添加对话框的预填与校验提示

- 从组内「添加同源链接」打开：Source 预填该组值，Target 为空，光标落在父文件夹输入。
- Source 变更时若命中已有组，界面可在表单内提示「将加入已有 Source 组（当前 N 条链接）」——仅提示，不阻止新建（最终是否同组按规范化路径决定）。
- 类型下拉的「自动」项对文件 Source 仍为符号链接；主进程返回的 `resolvedKind` 可在错误区上方提示「将创建：目录联接 (Junction)」。

## 6. 存储、IPC 与数据流

### 6.1 数据目录、日志与环境

| 环境 | 数据目录 | 判定 |
| --- | --- | --- |
| dev | 项目根 `mkl-data/` | `process.defaultApp === true` 或 `process.env.ELECTRON_RENDERER_URL` 存在 |
| release | `app.getPath("userData")`（`%APPDATA%\mklink-manager`） | 否则 |
| e2e | `E2E=1` + `MKL_DATA_DIR` 指定的临时目录 | 主进程在 ready 前 `app.setPath("userData", dir)` |

- 数据目录优先级：`MKL_DATA_DIR` 环境变量 > 提权重启转发的 `--mkl-data-dir` 参数 > 默认规则；命令行参数只接受 Windows 绝对路径（盘符或 UNC）。
- 提权重启参数转发：`app:elevate` 必传 `--mkl-data-dir`（环境变量 `MKL_DATA_DIR` 优先），见第 4.3 节；UAC 提升后的进程不继承自定义环境变量，`ELECTRON_RENDERER_URL` 会丢失，dev 判定不能只看环境变量。不转发 dev server 地址：旧实例退出会带动 `electron-vite` 退出并关闭 dev server；dev 下提权后的新进程按无 devUrl 分支加载已构建的 `out/renderer/index.html`（无 HMR，需要先构建过），调试 dev 提权请直接用管理员终端启动 `pnpm dev`。
- 启动时数据库打开失败（如提权账号对原数据目录无写权限）：弹错误框显示数据目录、数据库路径与原因后退出，避免静默空列表。
- 短前缀 `mkl`：数据目录 `mkl-data/`、环境变量 `MKL_DATA_DIR`、数据库 `mkl.db`、日志 `mkl.log`、忽略规则 `mkl-data*/`。`package.json` 的 `name` 仍为 `mklink-manager`（用模板 `--name mklink-manager` 生成后，把模板的数据目录 / 日志 / 环境变量三处占位符结果改为 `mkl` 前缀，并同步所有引用处：忽略规则、ESLint 忽略项、日志器、主进程入口、e2e 启动辅助、AGENTS 与日志说明）。
- 数据库 `<data>/mkl.db`（WAL，会带 `-wal` / `-shm` 伴生文件）；e2e 额外测试缝 `MKL_EXPORT_FILE` / `MKL_IMPORT_FILE`（指定路径时导出 / 导入不弹系统对话框）。
- 日志（electron-log 5.4.4）：dev 与 e2e 写项目根 `mkl.log`（`app.getAppPath()/mkl.log`，不依赖 `process.cwd()`，提权后 cwd 可能变化）；release 写 `userData/mkl.log`；级别 dev/release `info`、e2e `debug`；console 非 e2e 只留 `warn`、e2e 静音。主进程前缀：`[start]`（含 data / db / log 路径）、`[quit]`、`[ipc <通道>]`、`[link-ops]`、`[db]`、`[transfer]`、`[preload]`、`[renderer gone]`；渲染进程走 `window.api.log(level, message)` 加 `[renderer]`；e2e 标题与结果自动进同一份 `mkl.log`。清空日志用 `Clear-Content mkl.log`，不删除文件。
- dev 也把 `userData` 指向 `mkl-data/`（按 electron 起步指南第 5 节建议，与 dsync 一致），Chromium 数据不污染真实用户配置。

### 6.2 IPC

| 通道 | 入参 | 返回 |
| --- | --- | --- |
| `app:info` | — | `{ isAdmin: boolean; dataDir: string; dbPath: string; logPath: string; version: string }` |
| `links:refresh` | — | `LinkView[]`（每条记录 + `state` / `stateText` / `message` / `actualTarget`；同时返回最新 `isAdmin` 可选） |
| `links:checkCreate` | `{ sourcePath: string; targetPath: string; kind: LinkKindChoice }` | `{ ok: boolean; errors: string[]; warnings: { code: string; message: string }[]; resolvedKind?: LinkKind; sourceType?: "Directory" \| "File" }` |
| `links:create` | `{ sourcePath: string; targetPath: string; kind: LinkKindChoice }` | `LinkView`（主进程重跑校验、创建链接、写库并返回该校验后的视图） |
| `links:checkUpdate` | `{ id: number; sourcePath: string; targetPath: string; kind: LinkKindChoice }` | `CreateCheckResult`（允许旧 Target 自身存在；旧 Target 为 `NotLink` / `BadLink` 时报错） |
| `links:update` | `{ id: number; sourcePath: string; targetPath: string; kind: LinkKindChoice }` | `LinkView`（重校验 → 按规则移动或重建实际链接 → 写库并返回新视图） |
| `links:delete` | `{ id: number }` | `{ removed: "link" \| "record" }`（链接不存在时只删记录为 `record`；拒绝或失败时抛错且不删记录） |
| `links:remove-record` | `{ id: number }` | `void`（只删除数据库记录，不触碰磁盘；记录不存在时抛错） |
| `links:open` | `{ id: number }` | `void`（打开 Target） |
| `links:open-source` | `{ id: number }` | `void`（打开 Source；记录无 Source 路径时抛错） |
| `clipboard:write` | `text: string` | `void` |
| `dialog:pick` | `mode: "sourceDir" \| "sourceFile" \| "targetParent"` | `string \| null` |
| `links:export` | —（e2e 用 `MKL_EXPORT_FILE` 直通） | `{ cancelled: true } \| { exported: number; path: string }` |
| `links:import` | —（e2e 用 `MKL_IMPORT_FILE` 直通） | `{ cancelled: true } \| { added: number; updated: number; unchanged: number; conflicts: number; invalid: number; warnings: string[] }` |
| `app:elevate` | — | `void`（以管理员身份重启；用户取消或失败时抛错，当前实例保持） |
| `log:renderer` | `level, message` | `void` |

类型定义：`LinkRecord`、`LinkView`、`LinkStateCode`、`LinkKind`、`LinkKindChoice`（`"auto" | "Junction" | "SymbolicLink"`）、`LinkType`（`"Directory" | "File"`）放 `src/lib/` 的共享类型模块；`src/types/` 下声明 `Window.api`（与 preload 一一对应）。

约定：

- 所有入参在主进程校验：`id` 必须是数字且存在于库；`kind` 在枚举白名单；路径必须是字符串且长度上限合理（如 4096）；`text` 为字符串并限长。
- 打开 / 编辑 / 删除只接受 `id`，不接受任意路径（防 renderer 侧被误用去打开或删除任意文件）。
- `links:refresh` 一次批量返回全部状态；MVP 无事件推送（数据量小）；后续如需进度再加事件。
- 失败统一抛出带中文原因的错误；主进程记录 `[ipc <通道>]` error 日志，渲染层显示在表单 / Toast / Alert。

### 6.3 数据流

```text
启动 → 打开 mkl.db（失败则备份 .broken-* 并从空库启动 + Alert）
     → links:refresh（link-ops 批量校验，含 isAdmin）
     → 渲染按规范化 source 分组 → 合并 Source 单元格

添加：组内「添加同源链接」/「添加链接」→ 表单 → links:checkCreate → 有错误留在表单；有警告弹确认
     → links:create（重校验 → 创建链接 → 写库）→ 关闭对话框 → 刷新视图（新行并入同 Source 组）

编辑：右键「编辑链接」→ 复用表单（预填当前值）→ links:checkUpdate → 有错误留在表单；有警告弹确认
     → links:update（重校验 → 移动或重建实际链接 → 写库）→ 关闭对话框 → 替换行并保持选中

刷新：links:refresh → 更新各行状态与底部统计

删除：选中 Target 行 → 确认 → links:delete → 删链接（安全判定）→ 删记录 → 刷新
     链接不存在时确认 → 只删记录
移除条目：右键「移除条目」→ 确认 → links:remove-record → 只删数据库记录（不触碰磁盘）→ 刷新

导出：links:export → 选保存路径 → 读取全部记录组装版本化 JSON → 写文件
导入：links:import → 选 JSON → 解析 / 校验格式 → 按 Target 合并（新增 / 更新 / 跳过 / 冲突 / 无效）→ 刷新
```

### 6.4 全量导出与增量导入（`mklink-manager-links`）

导出文件格式（UTF-8，缩进 2 空格，文件名默认 `mklink-manager-links-<yyyyMMdd-HHmmss>.json`）：

```json
{
  "format": "mklink-manager-links",
  "version": 1,
  "exportedAt": "2026-12-16 22:40:00",
  "links": [
    {
      "sourcePath": "D:\\src\\a",
      "targetPath": "C:\\Links\\a",
      "type": "Directory",
      "linkKind": "Junction",
      "createTime": "2026-12-15 15:34:33"
    }
  ]
}
```

- 全量导出读取 `links` 全部记录（不按界面状态筛选，包含失效 / 缺失记录），只写登记字段；不导出数据库自增 `id` 与 `state` / `message` / `actualTarget` 等实时校验结果。空库可导出 `links: []`。
- 解析校验：JSON 可解析、`format` 为 `mklink-manager-links`、`version` 为 1（更高版本提示升级应用），`links` 为数组；否则整体拒绝，不动数据库。不再接受旧 `symlinks.json`（`{ symlinks: [...] }` 或旧数组）。
- 单条记录非法（非对象、`targetPath` 为空、`type` 非 `Directory`/`File`、`linkKind` 非 `Junction`/`SymbolicLink`）计入 `invalid` 并跳过，详情写入 `warnings`（最多列 20 条并汇总）；`sourcePath` 允许空字符串；`createTime` 缺省或为空时用导入时间。
- 合并规则：以 `targetPath` 为唯一键（与库中 `UNIQUE COLLATE NOCASE` 一致），`sourcePath` 比较复用规范化（统一分隔符、去尾斜杠、忽略大小写）。整个合并在单个 SQLite 事务内完成，异常回滚：

| 情况 | 处理 | 计数 |
| --- | --- | --- |
| 本地无该 Target | 插入 | `added` |
| 本地有，Source 相同且类型 / 链接类型 / 创建时间一致 | 不改 | `unchanged` |
| 本地有，Source 相同但元数据不同 | 更新类型 / 链接类型 / 创建时间（保留本地 Source 写法） | `updated` |
| 本地 Source 为空、导入非空 | 补全 Source 与元数据 | `updated` |
| 本地 Source 非空、导入为空 | 保留本地不动 | `unchanged` |
| 两侧 Source 均非空且规范化后不同 | 保留本地，不覆盖，记录冲突 | `conflicts` |

- 增量语义：不删除本地已有但导入文件中没有的记录；不创建 / 删除 / 修改磁盘上的真实链接，只合并登记记录；导入后刷新校验状态。
- 界面入口：底部 `全量导出` → `dialog.showSaveDialog` → Toast「已导出 N 条到 <路径>」；`增量导入` → `dialog.showOpenDialog` → Toast「导入完成：新增 X，更新 Y，跳过 Z，冲突 C，无效 I」，冲突 / 无效详情用顶部常驻 Alert 展示，随后刷新列表。e2e 分别用 `MKL_EXPORT_FILE` / `MKL_IMPORT_FILE` 直通，不弹系统对话框。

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
- 应用标识：`name` = `mklink-manager`、`productName` = `Mklink Manager`、`appId` = `com.mklink-manager.perphyyoung`、版本 `0.1.0`（版本号唯一来源 `package.json.version`）；窗口标题「符号链接管理器 — Mklink Manager」；NSIS x64、输出 `release/`、卸载不删除 userData（electron 起步指南第 13 节）。
- 图标 `resources/icon.png` 512×512 RGBA（模板占位图标需替换）。`resources/icon.png` 的 dev / 打包后路径分支沿用模板。

## 8. 目录与分层原则

起步方案不列具体文件 / 目录树（随实现演进很快过期），只定不变量：

- 按 [electron 起步指南](../pbp/electron项目起步指南.md) 的框架定位分层：主进程与 Electron 相关代码放 `electron/`；渲染进程入口与样式放 `src/` 顶层；纯逻辑放 `src/lib/`（不 import `node:` 与 Electron，主进程与 renderer 共用，Vitest 在 node 环境覆盖）；`Window.api` 类型声明放 `src/types/`（与 preload 一一对应）。
- 职责边界：所有文件系统、SQLite、PowerShell 子进程、系统对话框、剪贴板与 shell 操作在主进程；renderer 只经 `window.api` 访问；纯函数（路径规范化、名称校验、分组与状态文案、导出 / 导入格式解析与合并比较）与界面组件按职责拆分，具体文件与组件数量在实现时决定。
- 测试：单元测试与源文件平铺 `*.test.ts`；e2e 在 `e2e/` 按场景拆分（两位数字前缀 spec），改 e2e 同步 `e2e/e2e-readme.md`；数据库模块不 import Electron / logger，保证可直接单测（需要时把主进程可测模块纳入 vitest include，参照 program-groups 的做法）。
- PowerShell 交互脚本经 `?raw` 内嵌进主进程 TS 代码并随主进程打包，不依赖工作目录相对路径的 `.ps1` 资源；运行时写入系统临时目录的 `.ps1`（UTF-8 BOM）用 `-File` 执行，进程退出时清理。
- 顶层配置文件、`resources/icon.png`、`scripts/`、文档与 dev 数据目录（`mkl-data/`，不入库）沿用模板与指南约定，不在此重复列出。

## 9. 实施步骤

1. 用模板生成项目：`node templates/scaffold.mjs ../mklink-manager --name mklink-manager --title "Mklink Manager" --app-id com.mklink-manager.perphyyoung`（在 `pbp` 目录执行；注意目标目录已有本方案文档，可用临时目录生成后拷入）；按第 6.1 节把数据目录 / 日志 / 环境变量前缀改为 `mkl`；清理模板的示例 IPC、示例纯函数与对应 e2e 断言；跑通 `pnpm dev`、`pnpm check`、`pnpm e2e`。
2. OS 探针：在 Windows 11 实测 `powershell.exe` 对 Junction、目录符号链接、文件符号链接、嵌套链接、断链、普通目录、云占位符（如有）的 `LinkType` / `Target` / 链解析输出与错误文本；验证非管理员下 Junction 可创建、符号链接被拒的报错；确定链接操作模块的请求 / 响应 JSON 协议（单次 `inspect` 批量；`create` / `delete` / `elevate` 独立动作）。探针脚本评估后有用就放 `scripts/` 并登记 `scripts-readme.md`，否则留 `temp/`。
3. `src/lib` 纯函数与 Vitest 单测：路径规范化、名称校验、包含判定、自动类型、分组计数、状态文案、导出 / 导入格式解析与合并比较、Target 路径拆分（编辑预填）。
4. 主进程数据库模块：建表 / 迁移 / 增删查 / 编辑记录 / 删记录 / 合并导入事务 / 损坏备份；配临时库单测。
5. 主进程链接操作模块：批量读取状态 / 创建 / 编辑（校验、移动或重建实际链接、失败清理与回滚）/ 安全删除 / 管理员检测 / 提权重启；用真实临时目录测试 Junction（无需管理员）；符号链接视环境权限验证。
6. IPC + preload + `Window.api` 类型声明（第 6.2 节全部通道与参数校验），串起主进程能力；`dialog:pick`、`clipboard:write`、`links:export`、`links:import` 的测试缝（`MKL_EXPORT_FILE` / `MKL_IMPORT_FILE`）。
7. 界面：主表格（分组与合并单元格）、添加 / 编辑复用对话框、确认气泡、右键菜单、使用说明弹窗、Toast / Alert、状态栏。
8. e2e：fixture 创建临时 source / target 目录与真实 Junction（Node `fs.symlinkSync(source, target, "junction")` 创建 fixture 链接，`MKL_DATA_DIR` 隔离）；按场景覆盖窗口骨架与空态、创建 Junction 与同源一对多合并（rowSpan / hover + 图标添加同源链接）、状态校验与安全删除、全量导出与增量导入合并（`MKL_EXPORT_FILE` / `MKL_IMPORT_FILE`）、右键编辑链接（预填 / 改名改 Source / 目标占用校验）。e2e 固定以普通权限运行，符号链接用例按当前环境能否创建决定跳过或不在 e2e 覆盖。
9. `pnpm check` 全绿、`pnpm e2e` 通过；`pnpm release` 打 NSIS 包（由用户手动执行），本机安装验证管理员提示、UAC 重启与数据目录分离。

## 10. 验收标准

- 首次启动空库：表格空态提示；顶部管理员提示正确（非管理员显示未提权文案且 `以管理员身份重启` 可见；管理员显示已提权文案、按钮隐藏/禁用；配色见 [design.md 颜色约定](design.md#颜色约定)）；状态栏「共 0 个 Source · 0 条链接 | 正常 0 | 异常 0 | 配置：<mkl.db 路径>」。
- 非管理员下添加目录链接（类型自动）：Source 选已有目录、Target 父目录 + 名称提交 → 创建 Junction 成功；列表出现一行，状态「正常」（列内居中），类型「目录联接」（纯中文、列内居中）；每列之间有列线，最后一行下方有行线；资源管理器可访问链接内容；重启应用后记录仍在。
- **一对多合并**：对同一 Source 再添加第二个 Target（或使用组内 `+` 图标预填 Source）→ 表格中该 Source 在 Source 列合并为一个单元格（跨 2 行），组内 2 行各自显示状态、Target、类型、创建时间；Source 单元格不显示链接数徽标，路径右侧 hover / 聚焦显示 `+` 图标（`title` / `aria-label` 为 `添加同源链接`）；底部显示 `共 1 个 Source · 2 条链接`。
- 添加文件符号链接（管理员或开发者模式；非管理员时出现权限警告确认）：创建成功，类型「文件符号链接」；删除后源文件仍在。
- 添加链接对话框快捷填入：Source 为空或为根目录（如 `D:\`）时 `填入最后一段` 禁用；Source 填 `D:\skills-hub\modern-web-guidance\skills\modern-web-guidance` 点按钮 → 链接名称填入 `modern-web-guidance`、`完整 Target` 预览同步；已有名称被覆盖；带引号 / 尾斜杠 / 正斜杠的 Source 同样取最后一段。
- 添加链接对话框宽度：为可用宽度（窗口宽度 − 32px）的 90%（误差 ≤ 1.5px）；用 `BrowserWindow.setSize` 拉宽主窗口后对话框同步放大。
- 非法创建被拒并在表单内显示原因：Source 不存在、父目录不存在、Target 已存在、名称为 `bad:name` / `CON` / 末尾句点、Target 与 Source 相同、Target 位于 Source 内部、Target 在非 NTFS 盘或网络共享、Junction 指向文件或网络 Source。
- 同步盘或网络路径警告出现：取消则不创建且无记录；继续创建成功。
- 校验 / 刷新：手工删除 Source → 对应行「目标失效」；恢复 Source → 回到「正常」；手工删除 Target → 「链接不存在」；用普通目录替换 Target → 「不是链接」且删除被拒；手工把链接改指另一目录 → 「记录不一致」，tooltip 显示实际指向与记录值；嵌套链接链内层失效 → 「目标失效」。
- 删除：确认后只删除链接本身，Source 内容不变；链接不存在时确认后只删记录；Target 为普通文件 / 文件夹 / 其他重解析点时 `删除链接` 拒绝并提示；删除失败不删记录。
- 移除条目：所有状态右键菜单都有 `移除条目`；确认气泡标题与按钮为 `移除条目`，说明不删除实际链接 / Target 路径 / Source 内容；确认后仅数据库记录移除、行消失；真实链接或普通目录及其中的文件仍留在磁盘，Source 内容不变。
- 右键菜单八项（`编辑链接` / `打开 Target` / `打开 Source` / 复制 Target / 复制 Source / 校验·刷新 / 移除条目 / 删除链接，分三组带分隔线）、双击行打开编辑链接、右键菜单复制路径、删除与移除均可用；底部无「打开链接」「删除链接」按钮；行 Enter 不打开 Target、Delete 不触发删除；「打开 Source」对空 Source 记录提示无法打开。
- Target 组内排序：同一 Source 组内多个 Target 悬停 Target 单元格时右侧显示上下箭头，单 Target 组无箭头；首行上移、末行下移禁用；点击上下移只在同 Source 组内交换相邻行，Source 合并单元格 `rowSpan`、Source 分组、状态栏计数不变，不选中行、不打开编辑弹窗；不能跨 Source 组移动；顺序写入 `localStorage["mkl.targetOrder"]`，重启后恢复；新增链接追加末尾、失效 id 忽略。
- 表头与排序：5 个表头全部左右居中；Source 表头点击按 `原序 → 升序 → 降序 → 原序` 循环，仅用方向箭头区分（原序双向、升序向上、降序向下），不显示状态文字与 `title` 说明；`aria-sort` / `data-sort-state` 与 `aria-label="Source 排序"` 保留供无障碍与测试；升 / 降序按 Source 路径忽略大小写 + 数字自然排序，空 Source 组固定最后，合并组 `rowSpan` 与组内行顺序不变；刷新 / 增删 / 编辑后保持当前排序；重启后从 `localStorage` 键 `mkl.sourceSort` 恢复排序（缺失 / 非法值回退原序），切回原序时删除该键；存储不可用不影响当前会话排序。
- 路径末段着色：Source 与 Target 路径最后一段仅用颜色区分（emerald-200 / cyan-200），前缀与尾分隔符 slate-300；整段路径连续单行显示、末尾统一省略，不拆分布局、不改变字重；完整路径仍在 `title` tooltip；空 Source 占位「（未记录 Source）」弱色不高亮。
- 版本号：左上角标题右侧显示 `v<package.json.version>`（当前 `v0.1.1`，格式 `vx.x.x`），使用构建期 `APP_VERSION` 首屏同步显示、不等待 `app:info`、不硬编码；e2e 与 `package.json.version` 对齐。
- 界面配色：右键菜单、底部按钮、Toast、弹窗、确认气泡、Alert 与状态色遵循 [design.md 颜色约定](design.md#颜色约定)（色点 / 色条 / 图标 / 文字多重编码、focus-visible ring、对比度 ≥ 4.5:1）。
- 编辑链接：双击行或右键首项打开「编辑链接」弹窗，Source / Target 父文件夹与名称 / 类型 / 完整 Target 预览正确预填；修改链接名称或 Source 保存后实际链接移动到新 Target 或重新指向新 Source，列表行与 Source 分组更新、状态正常、原 `createTime` 保留；目标被其他文件占用或与其他记录冲突时拒绝并留在表单显示错误；`NotLink` / `BadLink` 记录编辑被拒绝；取消编辑磁盘与记录不变；`Missing` / `Invalid` 记录保存后按新值创建链接。
- 编辑重建：Target 不变只改 Source 保存后实际链接指向新 Source（从 Target 可读到新 Source 内容）、状态正常；记录不一致（实际指向与记录 Source 不同）时双击编辑不改字段直接保存，会按记录 Source 重建实际链接并恢复「正常」；字段未改且实际已一致时保存不破坏链接。
- 使用说明弹窗可打开 / 关闭：居中、宽度为可用宽度 90%、固定高度 `h-[380px] max-h-full`，5 个横向页签（快速上手 / 创建链接 / 链接类型 / 注意事项 / 状态说明），默认快速上手，支持点击与左右方向键切换，包含相同 Source 合并显示说明；切换页签时弹窗位置、头部与页签栏不动，仅下方内容区切换、内容超出高度时内部滚动。
- 全量导出：点击后选保存路径生成 JSON，`format` 为 `mklink-manager-links`、`version` 为 1，`links` 包含全部登记字段且不含 `id` / 状态字段；空库导出 `links: []`。
- 增量导入：首轮导入新格式文件后记录合并展示（同 Source 合并行）；再次导入含一致、同源改元数据、同 Target 异源冲突、新增、无效条目时计数正确：新增入库、元数据更新、一致跳过、异源冲突保留本地并在顶部 Alert 提示、无效跳过；导入不删除本地已有记录、不触碰磁盘链接；坏 JSON / 旧 `symlinks.json` / 版本过高给出错误且不影响现有数据。
- 以管理员身份重启：非管理员点击触发 UAC 并以管理员身份重启（手动验证）；新窗口仍读取原数据目录（dev 为项目根 `mkl-data/mkl.db`、release 为 `%APPDATA%\mklink-manager\mkl.db`）并显示之前已添加的链接；dev 下提权后加载已构建的 `out/renderer`（无 HMR，需要先构建过）、日志仍写项目根 `mkl.log`；release 提权重启正常加载内置界面（已手动验证）；取消 UAC 保持当前实例并提示；e2e 不触发。
- 数据库损坏：启动备份为 `mkl.db.broken-*` 并从空库启动，顶部 Alert 提示备份路径；创建链接成功但写库失败时给出「链接已创建但记录保存失败」提示。
- 数据与日志位置：dev 写项目根 `mkl-data/mkl.db` 与 `mkl.log`；release 写 `%APPDATA%\mklink-manager\`；e2e 用 `E2E=1` + `MKL_DATA_DIR` 隔离，运行后项目内无数据残留；`mkl.log` 含 `[start]`（含 data / db / log）与 `[ipc <通道>]` 失败日志。
- 界面符合 design.md（含 [颜色约定](design.md#颜色约定)）：深色主题、中文优先字体、按钮文案为动作、删除走 ConfirmBubble、警告确认走 Modal、Toast 1.5 秒自动消失、常驻问题走 Alert。
- `pnpm check` 全绿；`pnpm e2e` 通过；`pnpm release` 可打出 `release/Mklink Manager Setup x.y.z.exe`（本机安装验证由用户手动执行）。

## 11. 决策记录

| 编号 | 议题 | 结论 | 日期 |
| --- | --- | --- | --- |
| D1 | 来源与重写方式 | 以 Electron + Vue 重写 `SymlinkManager.ps1`（PowerShell + WinForms）；旧脚本只作行为参考，不保留为运行时依赖；沿用其 Source/Target 语义、链接类型、状态文案与安全护栏 | 2026-12-15 |
| D2 | 一对多数据模型 | 数据层仍一 Target 一条记录；分组是按规范化 `sourcePath` 的派生视图，不建组表；展示层 Source 列 `rowSpan` 合并 | 2026-12-15 |
| D3 | 存储 | 用 `node:sqlite` 的 `mkl.db`（`meta` + `links`，WAL）；记录支持全量导出与增量合并导入；旧 `symlinks.json` 不作为运行时存储，导入已下线 | 2026-12-15 |
| D4 | OS 链接操作实现 | 主进程经 `powershell.exe`（`-EncodedCommand` + stdin JSON + 单行 JSON 输出）完成状态读取、创建、删除判定与管理员检测；不引 koffi，不用 Node `lstat` 做删除资格判定（无法区分其他重解析点） | 2026-12-15 |
| D5 | 删除规则 | 只删 `SymbolicLink` / `Junction` 重解析点且必须能读到目标；非递归；删除与打开只接受记录 id；链接不存在时确认后只删记录；普通路径 / 云占位符等其他重解析点拒绝 | 2026-12-15 |
| D6 | 校验与警告分层 | 安全校验（存在性、名称、长度、盘类型、防循环、Junction 限制）强制拒绝；非管理员符号链接、同步盘、网络 Source 为警告，确认后继续（沿用来源） | 2026-12-15 |
| D7 | 路径长度 | 保留来源的 259 字符上限；长路径与 `\\?\` 用户输入留后续（读取链接目标时的扩展 / UNC 前缀归一保留） | 2026-12-15 |
| D8 | 项目标识与短前缀 | `name=mklink-manager`、`productName=Mklink Manager`、`appId=com.mklink-manager.perphyyoung`；数据 / 日志 / 环境变量短前缀 `mkl`（`mkl-data/`、`mkl.log`、`mkl.db`、`MKL_DATA_DIR`） | 2026-12-15 |
| D9 | 界面与弹窗 | 深色主题；添加表单 Modal、警告确认 Modal、删除 ConfirmBubble、使用说明居中弹窗（可用宽度 90%，5 个横向页签）、Toast / 顶部 Alert（按 pbp/design.md） | 2026-12-15 |
| D10 | 旧配置导入（已由 D16 取代） | 支持 `{symlinks:[...]}` 与旧数组；缺字段按现有链接推断；重复 target 跳过、坏文件报错不改库；e2e 用 `MKL_LEGACY_IMPORT` 绕过系统对话框 | 2026-12-15 |
| D11 | 数据库损坏 | 打开 / 迁移失败时备份为 `mkl.db.broken-<时间戳>`，从空库启动并经顶部 Alert 告知；不做 `integrity_check` | 2026-12-15 |
| D12 | mklink 类型范围 | 仅目录联接 Junction 与符号链接（目录 / 文件）；不做硬链接、挂载点、`/X`；仅 Windows 11 | 2026-12-15 |
| D13 | e2e 权限边界 | e2e 以普通权限运行，真实 Junction 全覆盖；符号链接按环境能否创建决定跳过；管理员重启仅手动验证 | 2026-12-15 |
| D14 | 非 MVP 能力 | 搜索、其它列排序、批量操作、组级删除、折叠、自动发现、文件监听、修复记录不一致等一律留后续（Source 列三态排序见 D25） | 2026-12-15 |
| D15 | 提权重启保持数据目录与 dev 判定一致 | 保留整进程提权方案；UAC 提升后的进程不继承自定义环境变量；dev 判定改为 `process.defaultApp === true \|\| ELECTRON_RENDERER_URL`；`app:elevate` 只转发 `--mkl-data-dir`（必传），不转发 dev URL（`electron-vite dev` 随旧实例退出会关闭 dev server，转发会导致新窗口白屏）；日志 dev / e2e 路径改用 `app.getAppPath()`；数据库打开失败弹错误框并退出；release 提权重启已手动验证正常 | 2026-12-16 |
| D16 | 下线旧配置导入，改为全量导出 + 增量导入 | 移除 `legacy:import`、`parseLegacyConfig` 与旧 `symlinks.json` 兼容；导出全部登记记录为 `mklink-manager-links` v1 JSON（不含 `id` 与运行时状态）；增量导入按 Target 合并：新增 / 同源元数据更新 / 补空 Source / 一致跳过 / 异源冲突保留本地 / 无效跳过；本地缺失记录不删、不触碰磁盘链接；e2e 用 `MKL_EXPORT_FILE` / `MKL_IMPORT_FILE` | 2026-12-16 |
| D17 | 右键菜单改为打开 Target / 打开 Source，下线底部打开按钮（双击已由 D21 改为编辑链接） | 右键前两项相邻：`打开 Target`（`links:open` → `shell.openPath(targetPath)`）与 `打开 Source`（`links:open-source` → `shell.openPath(sourcePath)`，空 Source 报错）；移除「在资源管理器中显示链接」与 `links:reveal`；下线底部「打开链接」按钮 | 2026-12-16 |
| D18 | 下线底部删除按钮与行 Enter 打开（键盘 Delete 已由 D19 下线） | 底部操作栏移除「删除链接」，删除统一走右键菜单；删除确认气泡锚定右键点击位置；行 Enter 不再打开 Target，双击保留 | 2026-12-16 |
| D19 | 下线行 Delete 键盘删除 | 移除全局 keydown 监听与选中行删除逻辑，删除唯一的显式入口是右键菜单「删除链接」；确认气泡只锚定右键点击位置 | 2026-12-16 |
| D20 | 右键首项新增编辑链接，复用链接对话框并同步磁盘 | 右键首项 `编辑链接` 复用 `LinkDialog`（编辑预填 Source / Target 拆分 / 类型；标题「编辑链接」、按钮「保存」）；`links:checkUpdate` / `links:update` 校验允许旧 Target 自身存在，`NotLink` / `BadLink` 拒绝编辑；PowerShell `update` 按目标是否变化先建新或临时链接再安全删旧，失败清理与回滚；DB `updateLink` 保留 `createTime` 并检查 Target 唯一；磁盘成功写库失败尝试回滚磁盘 | 2026-12-16 |
| D21 | 行双击改为编辑链接 | `LinkTable` 行双击发出 `edit`（原 `open`），`App` 绑定到 `openEditDialog`，与右键首项「编辑链接」共用弹窗；打开 Target / Source 仅保留右键菜单入口；单击选中与右键菜单不变 | 2026-12-16 |
| D22 | 编辑保存以实际链接状态为准，不一致或 Source 变更即重建 | 移除主进程仅按数据库字段相等跳过的逻辑；PowerShell `update` 对比实际 Target、实际指向与 LinkType，只有全部与期望一致才跳过磁盘操作；Source 变更（含 Target 不变）、记录不一致或 Target 缺失均重建 / 创建；字段未改且实际已一致时避免无意义删建 | 2026-12-16 |
| D23 | 所有状态提供「移除条目」，只删记录不触碰磁盘 | 右键菜单固定八项，`移除条目` 与 `删除链接` 并存（所有状态可见，后续配色时并入末尾操作组）；新增 `links:remove-record` 只删除 SQLite 记录，不调用 PowerShell / shell / 文件删除；`links:delete` 安全规则不变（`NotLink` / `BadLink` 仍报错）；ConfirmBubble 区分 `delete` / `remove-record` 模式，`移除条目` 标题与按钮为 `移除条目` 并说明不删除实际链接、Target 路径或 Source；e2e 覆盖 `NotLink` 与正常链接移除条目后磁盘内容保留 | 2026-12-16 |
| D24 | 右键菜单 / 底部按钮 / Toast 按动作意图配色与分组 | 配色与组件落点统一收敛到 [design.md 颜色约定](design.md#颜色约定)；右键菜单分三组、`移除条目` 在 `删除链接` 前，底部按钮分左右两组，Toast 扩为 `ok` / `warn` / `error` / `info` 四态，所有交互元素加 focus-visible ring；具体色值不再在其他文档重复 | 2026-12-16 |
| D25 | 表头全居中，Source 列三态循环排序（持久化见 D26） | 5 个表头统一 `text-center`；Source 表头内居中按钮仅显示方向箭头（`aria-label="Source 排序"`，原序双向箭头、升序向上、降序向下，`th` 带 `aria-sort`，无状态文字与 `title` 说明）点击按 `原序 → 升序 → 降序 → 原序` 循环；`sortSourceGroups` 按 Source 路径自然排序，空 Source 组在升 / 降序固定最后，组内行顺序不变；仅重排合并组，不写库 | 2026-12-16 |
| D26 | Source 排序偏好持久化到 `localStorage` | 键 `mkl.sourceSort`，仅存 `asc` / `desc`，原序删键；无键 / 非法值回退原序；`LinkTable` setup 同步读取避免首帧跳序；读写 `try/catch` 失败保留会话排序；不写库 / 不参与导出导入；单窗口应用不做 `storage` 事件同步；e2e 07 验证重启恢复与切回原序清除键 | 2026-12-16 |
| D27 | 同 Source 内 Target 支持悬停上下移并持久化 | 仅组内 Target > 1 时 Target 单元格右侧预留约 52px 箭头栏（上移 / 下移按钮，无 `title` 说明），悬停 Target 单元格或键盘焦点进入显示；首末项禁用，点击 / 双击阻止冒泡，不跨组；顺序存 `localStorage` 键 `mkl.targetOrder`（JSON `{ groupKey: [linkId...] }`），setup 同步读取、`try/catch`、非法回退 `{}`；新项末尾、失效 id 忽略、改 Target 名保位、改 Source 换组追加；不写库 / 不参与导出导入；e2e 08 验证边界、跨组、单 Target 无箭头与重启恢复 | 2026-12-16 |
| D28 | 左上角显示版本号 `vx.x.x` | 来源 `package.json.version`，`electron.vite.config.ts` 通过 `define` 注入 `APP_VERSION`，`App.vue` 渲染 `v${APP_VERSION}`，首屏立即显示、不等待 `app:info`、不硬编码、不新增 IPC；位置在顶部标题右侧，`text-xs font-normal text-slate-400`，无边框徽标；e2e 01 断言与 `package.json.version` 一致 | 2026-12-17 |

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
- 管理员重启：dev 模式是 `electron.exe` + 项目路径，release 是安装后的 exe；dev 下参数必须带 `app.getAppPath()`；`Start-Process -Verb RunAs` 提升后的进程不继承自定义环境变量（`ELECTRON_RENDERER_URL` 丢失，曾导致 dev 实例误判为 release 去读 `%APPDATA%\mklink-manager` 的旧库），dev 判定用 `process.defaultApp === true` 兜底，并显式转发 `--mkl-data-dir`；提权后 cwd 可能变成 `System32`，日志与数据路径不要依赖 `process.cwd()`（日志用 `app.getAppPath()`，数据用 `app.getAppPath()/mkl-data` 或转发的数据目录）；**不要转发 dev server 地址**：`electron-vite dev` 在旧 Electron 退出时直接 `process.exit` 并关闭 dev server，转发 `--mkl-renderer-url` 会让新窗口加载已关闭的地址而白屏；UAC 取消会抛错，需捕获并提示，不要退出当前实例；e2e 下跳过。
- `startupWarning` / 数据库损坏提示要在首屏渲染后弹出，不要阻塞窗口创建；数据目录、配置文件路径在 `[start]` 日志首行完整打印。
- 日志清空用 `Clear-Content mkl.log`，不要删除正在写入的文件（主进程持有句柄）。
- e2e：普通权限可创建 Junction（Node `fs.symlinkSync(src, dst, "junction")` 也可作为 fixture 与断言工具）；文件符号链接在无管理员且未开开发者模式的机器会失败，对应用例不能写死必须成功；系统对话框（打开文件 / 选目录 / 保存文件）不能用 Playwright 驱动，e2e 用输入路径与 `MKL_EXPORT_FILE` / `MKL_IMPORT_FILE` 测试缝绕开。
- SQLite WAL 会生成 `mkl.db-wal` / `mkl.db-shm`，备份与清理损坏库时一并处理；数据库与日志都不入库（`mkl-data*/`、`*.log` 已进 `.gitignore`）。
- PowerShell 脚本较长时不能走 `-EncodedCommand`：脚本 base64 后超过 Windows 命令行长度上限，Node 直接报 `spawn ENAMETOOLONG`。改为 `?raw` 导入、运行时写 UTF-8 BOM 临时 `.ps1`、用 `-File` 执行；请求/响应都走 base64 经 stdin/stdout，避开 PowerShell 控制台编码问题。
- Windows PowerShell 5.1 的 `Split-Path -LiteralPath` 不能与 `-Parent` / `-Leaf` 同时使用（报 `Parameter set cannot be resolved using the specified named parameters`）：父目录与文件名改用 `[IO.Path]::GetDirectoryName` / `[IO.Path]::GetFileName`。
- 来源 `.ps1` 文件头带 BOM，读来源参考行为时注意；本应用无需解析 `.ps1`。

## 13. 与来源功能对照

| 能力 | 来源 `SymlinkManager.ps1` | mklink-manager MVP |
| --- | --- | --- |
| 主列表 | DataGridView 逐行平铺（同 Source 重复显示） | 同 Source 合并 Source 单元格（一对多）；其余列每 Target 一行 |
| Source 排序 | 无 | 新增 Source 表头三态循环排序（原序 / 升序 / 降序），表头全部居中，空 Source 组固定最后 |
| Target 组内排序 | 无 | 同一 Source 多 Target 悬停右侧上下箭头调整顺序，仅组内交换，localStorage 持久化 |
| Source / Target 语义与方向 | 明确标注并在帮助中解释 | 保留（副标题、表头、帮助文案沿用） |
| 添加链接 | 模态对话框、Source 文件夹 / 文件选择、Target 父目录 + 名称、4 种类型、校验、权限 / 同步盘 / 网络警告 | 保留；新增「添加同源链接」预填 Source；错误在表单内展示；警告一次确认 |
| 编辑链接 | 无（需删除后重新添加） | 新增：右键首项复用链接对话框，预填当前值；同步移动或重建实际链接并更新记录 |
| 校验 / 刷新 | `Get-LinkState` 7 种状态与 tooltip 详情 | 保留（主进程批量 PowerShell 校验） |
| 类型显示 | `目录联接 (Junction)` / `目录符号链接` / `文件符号链接` / 未知 | 表格类型列改纯中文（`目录联接` / `目录符号链接` / `文件符号链接` / `未知链接`），最长 6 字、列内居中 |
| 删除 / 移除条目 | 只删重解析点，拒绝普通路径 / 其他重解析点；链接不存在时只删记录 | 保留安全删除规则；新增所有状态可用的 `移除条目`（只删记录、不触碰磁盘） |
| 打开 / 复制 / 定位 / 双击 / Enter / Delete / 右键菜单 | 有 | 保留打开、复制、右键菜单；双击改为打开编辑链接；右键含 `打开 Target` / `打开 Source`（相邻），下线「在资源管理器中显示链接」、底部「打开链接」「删除链接」按钮与行 Enter / Delete 快捷键 |
| 管理员提示与以管理员身份重启 | 有 | 保留（顶部状态 + 底部按钮 / UAC 重启） |
| 使用说明 | 4 标签弹窗（快速上手 / 创建链接 / 链接类型 / 注意事项 + 状态说明） | 居中弹窗承载同样内容 + 合并显示说明，5 个横向页签，宽度 90% 可用宽度 |
| 配置存储 | `symlinks.json`（优先脚本目录，可写失败回退 LOCALAPPDATA/TEMP） | `mkl.db`（SQLite，dev `mkl-data/`、release `userData`）；支持全量导出 / 增量导入 JSON 合并；旧 `symlinks.json` 导入已下线 |
| 配置容错 | JSON 损坏备份 `.broken-时间戳` 并空列表启动 + 提示 | 数据库打开失败备份 `.broken-时间戳` 并空库启动 + Alert |
| 日志 | `symlink-manager.log` 自写文件 | `mkl.log`（electron-log，dev / release / e2e 同一套约定） |
| 自检 | `-SelfTest` 内置自检 | 由 Vitest 单测 + Playwright e2e 替代 |
| 界面 | WinForms 浅色、无分组 | Electron + Vue 3 + Tailwind 4 深色、Source 分组合并 |

不保留的：WinForms 界面、脚本同目录级数据路径回退逻辑（改为应用数据目录）、`-SelfTest` 参数、PowerShell 版 GUI 入口脚本（`start.bat`）。

## 14. 后续细化

- 硬链接（`/H`）与挂载点等其他 mklink 形式
- 长路径（>259）与用户输入 `\\?\` 前缀支持
- 批量选择、批量删除（带二次确认）、组级删除
- 搜索、其它列排序（Target / 创建时间 / 状态；Source 列三态排序已实现）、组折叠、拖拽排序
- 自动发现目录下未登记的链接（扫描并提示「添加为记录」）
- 文件系统监听自动刷新状态
- 「记录不一致」一键修复（把记录的 Source 重绑为实际指向，或忽略）
- 开发者模式 / 符号链接权限更细检测与提示
- 浅色主题切换、窗口状态记忆
- 组备注、最近使用排序
- 导入前预览（先展示将新增 / 更新 / 冲突清单再确认）与自动备份
- 托盘常驻、开机自启（若确认需要）

## 15. 实现状态

MVP 已实现（2026-12-15）。

验证结果：

- `pnpm check`：format / oxlint / eslint / vue-tsc / vitest / electron-vite build 全绿
- `pnpm e2e`：全部通过（01 窗口骨架与空态、添加链接快捷填入 Source 最后一段、使用说明弹窗、添加链接对话框宽度随主窗口变化；02 创建 Junction 与同源一对多合并、表头全居中；03 状态校验、安全删除、`不是链接` 移除条目、移除条目保留实际链接与 Source；04 全量导出与增量导入合并、旧格式拒绝；05 双击 / 右键编辑链接预填、改名改 Source 与目标占用校验；06 记录不一致直接编辑保存重建、只改 Source 重建；07 Source 表头三态循环排序、重启后恢复且原序清除存储；08 同 Source 内 Target 悬停上下移、边界禁用、不跨组、单 Target 无箭头、重启保留顺序）
- 未执行：`pnpm release` 打包（由用户手动执行）；管理员模式下的符号链接创建与「以管理员身份重启」为手动验收项（当前环境非管理员且未开开发者模式）；`pnpm dev` 未单独冒烟（e2e 以构建产物启动真实 Electron）

落地备注：

- PowerShell 交互脚本用 `?raw` 内嵌，运行时写入临时 `.ps1` 用 `-File` 执行（`-EncodedCommand` 会触发 `spawn ENAMETOOLONG`）；请求/响应均为 base64 JSON，走 stdin/stdout。
- Windows PowerShell 5.1 下 `Split-Path -LiteralPath` 不能与 `-Parent` / `-Leaf` 同用，已改用 `[IO.Path]::GetDirectoryName` / `GetFileName`。
- e2e 通过界面创建真实 Junction（自动类型 → `Junction`），并覆盖目标失效 / 恢复正常 / 链接不存在 / 不是链接拒绝删除 / 删除链接保留 Source / 全量导出与增量导入合并 / 旧格式拒绝 / 编辑链接；`MKL_EXPORT_FILE` / `MKL_IMPORT_FILE` 测试缝绕过系统文件对话框。
- 编辑链接：`LinkDialog` 复用添加 / 编辑两种模式；PowerShell `checkUpdate` / `update` 使用 `Get-SafeRemovableLink` / `Remove-ReparsePoint` 共用安全判定，原地改 Source/类型时用临时链接 `Directory.Move`（已实测 Junction 只改目录项、不搬内容）；`NotLink` / `BadLink` 拒绝编辑，`Missing` / `Invalid` 按新值创建；目标被占用或与其他记录冲突时拒绝；写库失败尝试磁盘回滚；保存时以实际链接状态为准，Source 变更（含 Target 不变）、记录不一致或 Target 缺失都会重建 / 创建，实际已一致才跳过磁盘操作。
- 移除条目：所有状态右键菜单均有 `移除条目`，走 `links:remove-record` 仅删除数据库记录；`links:delete` 安全规则不变，`NotLink` 仍报安全错误；ConfirmBubble 按 `mode` 区分删除与移除文案/按钮，e2e 验证移除条目后实际 Junction 或普通目录及其中文件均保留。
- Source 排序：表头全部居中，Source 表头按钮三态循环（原序 → 升序 → 降序 → 原序），仅方向箭头无说明文字；排序纯函数 `sortSourceGroups` 单测覆盖数字自然序、空 Source 组末尾与组内顺序不变；偏好存 `localStorage` 键 `mkl.sourceSort`（`parseSourceSortMode` / `serializeSourceSortMode` 单测覆盖）；e2e `07` 用 `MKL_IMPORT_FILE` 导入多个 Source 组验证 `aria-sort`、`data-sort-state`、`rowspan` 分组，关闭后以同一 `appData` 重启恢复升序，最后切回原序并验证存储键被删除。
- Target 排序：`group.ts` 的 `parseTargetOrder` / `serializeTargetOrder` / `applyTargetOrder` / `moveLinkInGroup` 单测覆盖非法值、失效 id、新 id 追加与边界；e2e `08` 用 `MKL_IMPORT_FILE` 导入同 Source 三条 + 另一 Source 一条，验证悬停显示箭头（`opacity 0→1`）、首末禁用、上下移只改组内顺序、不触发编辑弹窗、单 Target 无箭头，`localStorage["mkl.targetOrder"]` 写入并在重启后恢复顺序。
- 版本号：`electron.vite.config.ts` 的 renderer `define` 注入 `APP_VERSION`（来源 `package.json.version`），`src/types/env.d.ts` 声明全局常量，`App.vue` 在标题右侧渲染 `v${APP_VERSION}`；e2e `01` 读取 `package.json.version` 断言 `app-version` 文本为 `v0.1.1`。
- 依赖按模板 manifest 保留 `^` 范围，实际锁定版本以 `pnpm-lock.yaml` 为准。
- 提权重启保持数据目录：UAC 提升后 `ELECTRON_RENDERER_URL` 丢失曾把 dev 实例误判为 release；改用 `process.defaultApp` 判 dev、通过 `--mkl-data-dir` 转发数据目录，日志路径改基于 `app.getAppPath()`，数据库打开失败显示错误框；不转发 dev server 地址（旧实例退出后 dev server 关闭，转发会白屏）；release 提权重启已手动验证正常，dev 下提权后加载已构建的 `out/renderer`（需先构建过）。
