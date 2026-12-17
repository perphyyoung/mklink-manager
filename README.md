# 符号链接管理器 mklink-manager

Windows 11 下管理 `mklink`（目录联接 Junction 与符号链接）的 Electron 桌面工具：维护「Source（真实数据）→ Target（链接路径）」记录，创建、校验、打开与安全删除链接。

从 [SymlinkManager](<https://github.com/kadidalax/SymlinkManager>) 改造而来，感谢原作者。

## 功能

- 同一 Source 对应多个 Target 时，表格中 Source 列合并为一格（Source ↔ Target 一对多）；表头全部居中，Source 表头点击循环排序（原序 / 升序 / 降序），排序偏好重启后保留；同 Source 内多 Target 悬停 Target 右侧显示上下箭头可调整顺序（仅组内，顺序重启保留）
- 添加目录联接 / 目录符号链接 / 文件符号链接（自动规则：本地文件夹用 Junction，网络路径与文件用符号链接）
- 编辑链接：右键首项打开与添加链接同一对话框，预填 Source / Target / 类型；保存时同步移动或重建实际链接并更新记录
- 启动加载并校验 7 种状态：正常 / 目标失效 / 链接不存在 / 不是链接 / 链接异常 / 记录不一致 / 记录无效
- 安全删除：只删符号链接 / 目录联接本身，不删 Source 内容；普通目录与其他重解析点拒绝删除
- 移除条目：所有状态均可只删除本应用记录、不再追踪，不触碰实际链接、Target 路径或 Source 内容
- 右键菜单：编辑链接 / 打开 Target / 打开 Source / 复制 Target / 复制 Source / 校验·刷新 / 删除链接 / 移除条目；双击编辑链接；删除与移除仅通过右键菜单
- 管理员状态提示与「以管理员身份重启」
- 使用说明弹窗；支持全量导出 / 增量导入链接记录（JSON，按 Target 合并）

## 数据

链接记录保存在本机 SQLite：`%APPDATA%\mklink-manager\mkl.db`。卸载应用不会删除数据。

开发模式数据写在项目根 `mkl-data/mkl.db`（不入库）。

## 使用

从 `release/Mklink Manager Setup x.y.z.exe` 安装后直接运行，无需额外配置。

## 开发

```bash
pnpm install
pnpm dev
```

打包安装程序：

```bash
pnpm release
```

工程约定、命令清单、日志与 e2e 说明见 [AGENTS.md](./AGENTS.md)，设计与决策见 [mklink-manager起步方案.md](./mklink-manager起步方案.md)。

## License

GPL-3.0
