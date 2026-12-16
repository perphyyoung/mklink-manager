# AGENTS.md

[跨项目通用规则.md](../pbp/跨项目通用规则.md)，通读并理解后，输出：“已通读并理解了跨项目通用规则，后续严格遵守。”

## 项目规则

- 当前项目的框架为 electron，跨项目通用规则中的 tauri/rust 部分可忽略
- 只操作应用自己登记并确认的链接：创建/删除/验收一律在临时目录进行，不动用户真实链接与来源配置
- 不要自动执行 `pnpm release`

## 技术栈

Electron 45 · electron-vite 6 · Vue 3 + TypeScript 6 · Tailwind CSS 4 · node:sqlite · Vitest · Playwright · oxlint · oxfmt · ESLint

## 命令

| 命令 | 用途 |
| --- | --- |
| `pnpm dev` | 开发模式启动，数据写 `mkl-data/` |
| `pnpm test` | Vitest 单元测试，跑 `src/**/*.test.ts` 与 `electron/**/*.test.ts` |
| `pnpm e2e` | 先 build 再跑 Playwright e2e |
| `pnpm check` | 质量门（format → lint → type-check → test → build） |
| `pnpm fix` | 格式化 + lint 自动修复 |
| `pnpm build` | 构建三端产物到 `out/` |
| `pnpm release` | 打 Windows NSIS 安装包到 `release/` |

- `pnpm check` 顺序：`format → lint:oxlint → lint:eslint → type-check → test → build`；第一步 `format` 会直接重排文件。
- e2e 不在 `check` 内，交付前单独跑 `pnpm e2e`。
- 清空 `node_modules` 后必须执行 `pnpm exec install-electron`：Electron 45 不再通过 postinstall 下载二进制；国内需带 `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/`。
- `release` 用 `cross-env` 内置 npmmirror 镜像，不依赖系统环境变量。
- 新增源码目录或配置文件时，同步更新 `format` / `lint:oxlint` / `tsconfig.json` 的覆盖范围。

## 数据

- dev：`mkl-data/`（项目根）
- release：`userData`，即 `%APPDATA%\mklink-manager\`
- e2e：`E2E=1` + `MKL_DATA_DIR` 指定的临时目录；主进程在 ready 前 `app.setPath("userData", ...)`
- dev / e2e 的 Chromium 数据（localStorage 等）也落在应用数据目录：dev 判定看 `process.defaultApp === true` 或 `ELECTRON_RENDERER_URL`（electron-vite 注入），不能用 `app.isPackaged`（dev 下也可能为 true）
- 提权重启：UAC 提升后的新进程不继承自定义环境变量；`app:elevate` 通过命令行参数转发当前数据目录 `--mkl-data-dir`，新进程靠 `process.defaultApp` 兜底判 dev
- dev 下提权重启：旧实例退出会带动 `electron-vite` 退出并关闭 dev server，新进程不转发 dev URL，按无 devUrl 分支加载已构建的 `out/renderer/index.html`（需先构建过；无 HMR）。要在 dev 下以管理员页面调试，直接用管理员终端启动 `pnpm dev`；release 提权重启正常加载应用
- 数据目录优先级：`MKL_DATA_DIR` 环境变量 > `--mkl-data-dir` 参数 > dev 项目 `mkl-data/` 或 release `userData`；数据库打开失败时弹错误框（含数据目录与数据库路径）后退出
- 数据库：`<data>/mkl.db`（WAL，`node:sqlite`）；损坏时备份为 `mkl.db.broken-<时间戳>` 并从空库启动
- 记录导出 / 增量导入：`links:export` 导出全部登记记录到版本化 JSON（`mklink-manager-links` v1）；`links:import` 解析同格式文件并按 Target 合并（新增 / 同源元数据更新 / 一致跳过 / 异源冲突保留本地 / 无效跳过）；不再兼容旧 `symlinks.json`；e2e 用 `MKL_EXPORT_FILE` / `MKL_IMPORT_FILE` 指定路径，不弹系统对话框
- 编辑链接：右键首项打开复用对话框（`LinkDialog`）；`links:checkUpdate` / `links:update` 同时校验并调整实际链接与数据库记录；`NotLink` / `BadLink` 拒绝编辑；`Missing` / `Invalid` 按新值创建；新 Target 被占用或与其他记录冲突时拒绝；写库失败尝试磁盘回滚

## 日志

- 落盘位置：dev 与 e2e 写项目根 `mkl.log`；release 写 `userData/mkl.log`
- 级别：dev 与 release 为 `info`；e2e 为 `debug`；console 非 e2e 只留 `warn`，e2e 静音
- 主进程用 `electron/logger.ts` 导出的 `log`，行首带固定前缀（`[start]` / `[quit]` / `[ipc 通道名]` / `[link-ops]` / `[db]` / `[transfer]` / `[preload]` / `[renderer gone]`）
- 渲染进程用 `window.api.log(level, message)`，经 IPC `log:renderer` 落盘，前缀 `[renderer]`
- 禁止静默 `catch`：捕获后至少写一条日志
- 清空日志用 `Clear-Content mkl.log`，不要删除文件（主进程还持有句柄）

## e2e 约定

- 用例一律 `import { test, expect } from "./fixtures"`：实例按 spec 文件复用，换文件时自动关旧实例并删数据目录
- 启动耗时不计入用例 timeout（slot fixture 自带 15s 预算）
- 需要「关闭再打开」时用 `slot.relaunch()`，不要自己 launch；重启后通过 `slot.page` 取新页面
- 数据建在 `slot.base` 下，随实例销毁自动清理
- 启动必须用 `args: ["."]`；传 `out/main/main.js` 会让 `app.getAppPath()` 指向 `out/main`，preload 路径拼错导致白屏
- 改了 `src/` 或 `electron/` 后一律用 `pnpm e2e`（内含 build），不要直接 `playwright test`
- 定位器一律语义化，名称用 `exact: true`；状态断言用属性（`aria-selected` / `aria-pressed` / `disabled`），不用文案互斥
- 超时：单条用例上限 15s（多次 PowerShell 子进程 + 真实链接操作，已按超时规则放宽），断言与其他显式等待默认 5s；显式 `timeout` 与默认相同就不写
- 运行 e2e 完整读取输出，不截断不过滤；非必要只跑相关文件：`pnpm e2e <文件>`
- e2e 以普通权限运行：真实 Junction 必测；符号链接用例按环境能否创建决定跳过；管理员重启仅手动验证
- 用例覆盖范围变化后，同步更新 `e2e/e2e-readme.md`

## 文档分工

- `AGENTS.md`：项目约束、命令、数据、日志、e2e 约定
- `design.md`：界面与交互规则（继承 `../pbp/design.md`）
- `日志使用说明.md`：日志位置、级别、打点与排查入口
- `e2e/e2e-readme.md`：各 e2e 文件覆盖范围与约定
- `scripts/scripts-readme.md`：`scripts/` 下脚本用途与运行方式
- `README.md`：功能简介与上手
- `mklink-manager起步方案.md`：MVP 范围、模型、安全约束、IPC、验收、决策与坑
- 新增脚本同步 `scripts/scripts-readme.md`；新增 / 修改 e2e 同步 `e2e/e2e-readme.md`

## 代码质量

- 格式化只由 oxfmt 负责，ESLint 不启用风格规则，避免互抢
- oxlint 负责 TS/JS 规则（`--deny-warnings`）；ESLint 只覆盖 `src/**/*.{vue,html}`：Vue 模板规则 + Tailwind 类名校验（`eslint-plugin-better-tailwindcss`，`--max-warnings=0`）
- Tailwind 校验的 `entryPoint` 指 `src/style.css`；新增样式入口需同步
- renderer 不能 import 任何带 `node:` 的模块；纯函数放 `src/lib/`，主进程与渲染进程共用
- 数据库模块（`electron/db.ts`）不 import Electron / logger，可直接单测
- PowerShell 脚本（`electron/link-ops.ps1`）经 `?raw` 内嵌进主进程，不引用工作目录相对路径
