# Mori 日记

[![CI](https://github.com/firstfaca/mori-diary/actions/workflows/ci.yml/badge.svg)](https://github.com/firstfaca/mori-diary/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/firstfaca/mori-diary)](https://github.com/firstfaca/mori-diary/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

[English](README.md) | **简体中文**

本地优先、纯离线、开箱即用的个人日记桌面应用。

没有账号、没有云端同步、没有遥测埋点——所有记忆只保存在你自己的单文件 SQLite 数据库中，随时可无损导出为 Markdown、纯文本或矢量 PDF 带走。

![Mori 日记主界面（浅色模式）](assets/preview-light.png)

---

## 核心特性

### 写作与排版
- **浏览 / 编辑分离**：历史日记默认以只读 Markdown 模式打开，防误触；双击正文或按 `Ctrl+E` 即进入编辑态，新建日记直接可写。
- **可靠的自动保存**：停止输入 2 秒后串行自动保存，中文输入法（IME）组词期间不打断光标，保存回写永不覆盖继续输入的内容；切换窗口、隐藏页面或关闭应用前强制刷盘。
- **专注、双语与个性化**：支持单日单篇防重、专注写作模式、**简体中文 / English 实时切换**（同步应用于 PDF 导出）、浅色 / 深色 / 跟随系统主题，以及字体（衬线 / 无衬线 / 楷体）、字号与正文宽度的实时调节。

### 检索与回顾
- **中文全文检索**：基于 SQLite FTS5 `trigram` 索引，支持空格分隔多关键词组合搜索与结果高亮；同时支持年份、标签、收藏、回收站筛选。
- **多维度回顾**：日历视图（含年月快选）、**「那年今日」**跨年回顾、随机漫步。
- **写作统计**：年度 GitHub 风格热力图、当前/最长连续写作天数、字数趋势图与以午夜为中心的 24 小时写作节律。

### 数据安全与开放所有权
- **单文件 SQLite 持久化**：启用 WAL、外键约束与 `synchronous = FULL`；所有导入与结构迁移均在事务中原子执行。
- **历史版本与 Diff 回滚**：每篇日记自动保留最近 50 份修订快照，支持逐行差异对比与一键回滚（回滚前自动保存当前版本）。
- **每日自动快照**：检测到数据变更后自动创建完整性校验通过的独立 `.db` 快照，并按「最近 14 份日快照 + 历史每月 1 份」自动轮转；手动快照与恢复前保险快照永不自动删除。
- **开放导入与导出**：
  - **TXT 目录导入**：递归扫描 `.txt`（自动探测 UTF-8 / GB18030、SHA-256 去重），只读不改动原文件。
  - **Markdown / TXT 文件夹导出**：按年份导出含 YAML Frontmatter 的 `.md`，或按 `YYYY-M` 导出纯文本 `.txt`。
  - **原生矢量 PDF 导出**：支持单篇导出，以及按年份、日期范围或全库生成带封面、年度分卷页与页码的 A4 矢量合订本 PDF。

---

## 界面预览

### 英文界面（支持一键切换）
![Mori 日记英文界面](assets/preview-en.png)

### 深色模式
![Mori 日记深色模式](assets/preview-dark.png)

### 写作统计与年度热力图
![Mori 日记统计与热力图](assets/preview-stats.png)

---

## 快速开始（Windows）

前往本仓库的 [Releases](https://github.com/firstfaca/mori-diary/releases) 页面，按需选择以下任一版本下载（均无需安装 Node.js）：

- **安装程序版（`MoriDiary-x.x.x-setup.exe`，日常桌面使用推荐）**
  - 标准 Windows 安装向导（路径无空格，如 `C:\MoriDiary`），支持自选程序安装目录与**自由指定日记数据目录**（默认一眼可见的 `文档\MoriDiary`，不藏在系统目录），自动创建开始菜单与桌面快捷方式及卸载项。
  - 日记数据独立于程序安装目录，**覆盖升级或卸载重装绝不会删除日记数据**；安装后也可随时在「偏好与存储设置」中一键打开或安全迁移数据目录。
  - 内置**自动检查更新与手动检查更新**（拉取 GitHub Releases 版本清单并进行 SHA-256 校验，可在设置中随时开关）。
- **绿色便携版（`MoriDiary-x.x.x-portable.exe`）**
  - 放入任意文件夹（或 U 盘）双击即用，数据默认保存在可执行文件同级目录中：

```text
你的日记目录/
├─ MoriDiary.exe
├─ data/
│  ├─ mori.db              # 唯一主数据库（SQLite）
│  └─ desktop-prefs.json   # 主题与窗口偏好
└─ backups/
   └─ mori-<时间>-<原因>.db # 通过完整性校验的独立快照
```

> **提示**
> - 两个版本均支持通过环境变量 `MORI_DATA_DIR` 自定义数据根目录。
> - 开源构建不含商业代码签名证书，Windows SmartScreen 首次启动时可能会弹出提示；可点击「更多信息 → 仍要运行」，或按照下方步骤从源码自行打包。

---

## 本地开发与构建

### 环境要求
- Node.js `>= 20`（推荐 Node.js 22 LTS）
- npm `>= 10`

### 安装与运行

```bash
npm install
npm run dev
```

开发模式下：
- 前端页面：`http://127.0.0.1:4173`（默认自动打开浏览器；设 `MORI_NO_OPEN=1` 可禁止自动打开）
- 本地 SQLite API：`http://127.0.0.1:4174`（仅监听回环地址）

### 测试与生产构建

```bash
npm run typecheck   # 三套 TypeScript 配置类型检查
npm test            # Vitest 单元与 SQLite/HTTP 集成测试
npm run build       # 构建 dist/ 与 server-dist/
npm start           # 以生产模式在 http://127.0.0.1:4173 启动
```

### 打包 Windows 安装程序与便携版

```bash
npm run package:windows
```

命令会自动完成类型检查、生产构建，并在独立的临时隔离目录中准备 Electron 所需的原生 `better-sqlite3` 模块，最终输出：
- Windows 安装程序：`release/MoriDiary-<version>-setup.exe`
- Windows 便携版：`release/MoriDiary-<version>-portable.exe`（并同步复制到根目录 `MoriDiary.exe`）

如需仅打其中一个目标，可附加参数：`npm run package:windows -- --installer-only` 或 `npm run package:windows -- --portable-only`。

> **可选环境变量**
> - 打包后自动清理 `release/` 中间目录（PowerShell）：`$env:MORI_CLEAN_RELEASE="1"; npm run package:windows`
> - 国内网络如需镜像加速（PowerShell）：
>   ```powershell
>   $env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
>   $env:ELECTRON_BUILDER_BINARIES_MIRROR="https://npmmirror.com/mirrors/electron-builder-binaries/"
>   npm run package:windows
>   ```

---

## 技术架构

```text
React 19 + TypeScript (Vite)
        │  同源 HTTP / JSON（仅 127.0.0.1 + 会话令牌）
        ▼
Node.js 本机服务 (server/http.ts)
        │
        ▼
better-sqlite3 (SQLite WAL + FTS5 trigram)
        │
Electron 桌面壳 (server/desktop.ts · 原生文件对话框与矢量 PDF 打印)
```

### 目录结构

```text
src/
├─ app/           应用主状态编排与集成测试
├─ components/    侧栏、日历、虚拟滚动列表、编辑器、统计页、修订抽屉、备份与设置弹窗
├─ data/          HTTP 仓储客户端
├─ domain/        Zod 校验模型、领域类型与日记文本解析规则
├─ hooks/         串行自动保存、快捷键、主题与跨午夜刷新 Hooks
└─ lib/           日期工具、行级 Diff、离线安全 Markdown 渲染、TXT 导入解析

server/
├─ database.ts         SQLite Schema 迁移、事务读写、FTS5 检索、修订与自动备份轮转
├─ databaseManager.ts  数据库连接切换与带自动留底的快照原子恢复
├─ exporter.ts         Markdown / TXT 目录导出与 A4 矢量 PDF 排版渲染
├─ http.ts             回环 HTTP API、安全校验与静态资源托管
└─ desktop.ts          Electron 主进程、退出前刷盘握手与原生 printToPDF

scripts/          开发并发启动与 Windows 便携版打包脚本
```

---

## 常用快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| `Ctrl + N` | 新建 / 打开今日日记 |
| `Ctrl + S` | 立即保存当前日记 |
| `Ctrl + F` | 聚焦搜索框 |
| `Ctrl + E` | 切换浏览 / 编辑模式 |
| `Ctrl + \` | 切换专注写作模式 |
| `Ctrl + Shift + T` | 插入 / 更新末尾 `[HH:mm:ss]` 时间戳 |
| `Alt + ↑ / ↓` | 切换上一篇 / 下一篇日记 |
| `Esc` | 关闭当前弹窗或退出专注模式 |

---

## 隐私与安全边界

- **本地优先、零遥测**：所有日记正文永不离开本机，不包含统计代码或追踪脚本；仅当开启「自动检查更新」或手动点击检查更新时，才会向 GitHub Releases 拉取公开版本清单（`release-manifest.json`）以比对版本号与 SHA-256 校验值。
- **本机隔离**：内置 HTTP 服务仅监听 `127.0.0.1`，启用 `Host` 校验（防 DNS Rebinding）与精确端口 `Origin` 校验；桌面版额外启用随机高熵 `X-Mori-Token` 会话令牌并禁用外部跳转。
- **存储边界说明**：为保证长期可读性与零锁定，`mori.db` 采用标准明文 SQLite 文件格式。任何拥有本机系统账户或磁盘直接读取权限的程序均可读取该文件；如需静态加密保护，建议结合 BitLocker / FileVault / VeraCrypt 等系统级加密卷使用。

---

## 开源协议

本项目基于 [MIT License](LICENSE) 开源。
