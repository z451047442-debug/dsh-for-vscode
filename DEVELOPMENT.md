# 开发文档 / Development Guide

> 适用版本：**1.0.1** · 扩展 ID：`z451047442-debug.dsh-vs-sidebar`
> Applies to release **1.0.1** · Extension ID: `z451047442-debug.dsh-vs-sidebar`

本文件面向参与本项目的开发者：架构、目录、开发环境、测试、打包与发布流程。面向用户的使用说明见 [README.md](README.md) / [README.zh-CN.md](README.zh-CN.md)，版本变更见 [CHANGELOG.md](CHANGELOG.md)。
For contributors: architecture, layout, setup, testing, packaging and release. User documentation lives in the READMEs; changes in the changelog.

## 1. 项目概览 / Overview

dsh-for-vscode 是一个 VS Code 扩展：在辅助侧栏（secondary sidebar）中嵌入 DeepSeek Harness（DSH）的 Web UI，并为每个窗口启动或复用一个本地 `dsh web` 服务（cwd = 当前工作区），同时把 VS Code 能力通过本地桥暴露给 DSH。

- 扩展宿主：CommonJS，**零运行时 npm 依赖**，仅使用 Node 内置模块。
- DSH 侧插件：ESM（`runtime-integration/dsh-vscode-integration`），由扩展在每次激活时同步进所选 DSH home。
- 平台：VS Code ≥ 1.106，仅桌面版；不支持 Remote / Virtual / Untrusted workspace（见 `package.json` 的 `capabilities`）。

## 2. 目录结构 / Repository layout

```text
src/                          扩展宿主（CommonJS）
  extension.js                入口与装配层：激活、命令、webview、生命周期（约 2.3k 行）
  featureRegistry.js          L0/L1/L2 特性注册、故障隔离、LIFO teardown
  lifecycle.js                串行化生命周期队列（shutdown 后拒绝新任务）
  serverManager.js            dsh web 进程管理：探测/启动/停止/端口扫描/实例注册表
  runtimeResolver.js          托管运行时解析入口
  localRuntimeResolver.js     本地 DSH 发现（executablePath / PATH / npm 全局等）
  npmRuntime.js               npm 包形态的 DSH 运行时
  runtimeProvisioner.js       缓存检查 → 下载 → 校验 → 安装
  runtimeDownloader.js        清单/制品下载
  runtimeArtifact.js          sha256 / 平台 / 架构校验
  runtimeArchive.js           归档解包
  runtimeInstaller.js         安装到扩展全局存储
  managedRuntimeLaunch.js     托管启动参数（含 --no-open 兼容）
  dshHome.js                  ~/.dsh home 解析（shared / isolated）
  dshIntegration.js           把 DSH 侧插件同步进 DSH home
  dshWebAuth.js               本地访问 token → Cookie
  versionedBridgeServer.js    CH1 桥（本地 TCP + token）
  protocol/ch1.js             桥协议契约（版本/方法/通知的唯一事实源）
  bridge/v3.js                v3 方法处理器
  bridgeWorkspace.js          桥工作区身份
  editorContext.js            编辑器上下文（打开/诊断/附件）
  textDocumentBridge.js       文件链接打开桥
  threadAttachment.js         右键附件（文件/选区/文件夹/Problems）
  interactionBridge.js        交互请求桥
  webviewHtml.js              页面骨架/错误页
  webviewMessages.js          webview 消息协议
  embedOverlay.js             嵌入增强脚本注入
  mcp/                        MCP 客户端（stdio/http）与同意门
  commands/                   命令实现（shell、addFileToThread、cleanupOrphans）
  diagnose/                   DSH: Diagnose 报告
  detection/                  插件探测（profile probe）
  catalog/                    能力目录
runtime-integration/dsh-vscode-integration/   DSH 侧 ESM 插件
  lib/index.js                插件入口：嵌入认证、watchdog、工具、链接路由
  lib/client.js               Web UI 客户端增强
  lib/tools.js                vscode/* 桥工具
  lib/linkRoutes.js           /api/vscode/open-link 路由
  lib/embedAuth.js            嵌入认证
  test/                       DSH 侧测试（83 用例）
scripts/                      质量门脚本（lint / 包内容 / 密钥扫描 / l10n）
test/                         扩展侧测试（单元/集成 + extension-host E2E）
l10n/                         本地化 bundle
media/                        图标与截图
```

## 3. 架构 / Architecture

### 3.1 激活与特性分层

`src/extension.js` 只做装配：读取 `dsh.*` 配置，解析运行时，确保窗口专属的 `dsh web` 服务，渲染侧栏 iframe，并注册命令。所有可选能力通过 `src/featureRegistry.js` 注册：

| 层 | 特性 id | 说明 |
|---|---|---|
| L0 | `core-server`、`core-sidebar` | 生命线，**不可关闭**，最先执行 |
| L1 | `clipboard-bridge`、`thread-attachment`、`editor-links`、`statusbar-basic`、`theme-follow` | 由 `dsh.features.<id>` 控制，默认开启 |
| L2 | `mcp-consume`、`call-export` | 默认关闭（涉及额外权限） |

约束：

- L0 忽略 `dsh.features.*`；L1/L2 的 `undefined` 回退到 `defaultEnabled`。
- 每个特性的 setup 失败只记录 `{ id, error, at }`，不影响其余特性；成功返回的 teardown 按注册逆序执行。
- 所有会改状态的生命周期操作经 `src/lifecycle.js` 串行化；shutdown 后拒绝新任务。

### 3.2 运行时供给链

解析顺序（`dsh.launch.method` = `auto` 时）：

1. 设置了 `dsh.runtime.manifestUrl`：`runtimeProvisioner` 按清单下载/校验制品（`runtimeDownloader` → `runtimeArtifact` 校验 sha256/平台/架构 → `runtimeInstaller` 安装到扩展全局存储）；缓存命中且版本一致时直接复用。未设置时该路径不参与。
2. 本地发现（`localRuntimeResolver`）：`dsh.executablePath` → `dsh.local.packageRoot` → PATH / npm 全局安装的官方包。
3. `auto` 模式下本地发现报 `RUNTIME_NOT_INSTALLED` / `RUNTIME_NODE_MISSING` 时，回退到 PATH 上的 `dsh.launch.command`（默认 `dsh`）。
4. 仍无可用运行时且没有显式运行时候选配置：`npmRuntime` 自动安装——下载官方 Node.js，用其自带 npm 安装固定版本的 `@deepseek-ai/dsh`（`dsh.runtime.version` 可 pin），版本自检后原子落盘到扩展全局存储。

`dsh.launch.method=command` 跳过上述托管解析，直接执行 `dsh.launch.command`；`managed` 模式不回退到命令。

启动参数由 `managedRuntimeLaunch` 生成（`dsh web`、`--no-open` 兼容处理等），交给 `ServerManager` spawn。

`dsh.home.mode`：`shared` 使用官方 `~/.dsh`（多窗口共享模块/技能/凭据/会话）；`isolated` 使用扩展私有 home。

`src/dshIntegration.js` 每次激活时把固定的 6 个插件文件同步到 `<home>/profiles/<profile>/node_modules/dsh-vscode-integration`：

- 只复制白名单文件；内容相同则跳过（避免 HMR 重载打断在途工具调用）。
- `.vscode-sync.json` 记录最后同步的扩展版本；版本或文件清单变化时清理该目录内的外来文件，杜绝多版本混合字节。

### 3.3 本地服务管理

`src/serverManager.js`：

- 探测 `host:port`：响应体内含 `__DSH_BOOT__` 视为运行中；目标端口占用时向后扫描最多 50 个端口。
- spawn 后每 700ms 轮询健康，总超时 30s；提前退出的错误消息附带 spawn 日志尾部（最多 10 行 / 1600 字节）。
- JSON 实例注册表用于孤儿清理与诊断；默认不接管其他 VS Code 窗口的实例。
- `dsh.closePolicy`：`onVscodeExit` / `onViewClose` / `never`；Windows 使用 `taskkill /T /F` 强制终止进程树。

### 3.4 Webview

- 侧栏 webview 用 iframe 加载本地 `dsh web`；`embedOverlay` 注入客户端增强。
- `webviewMessages` 负责 ready/主题/启动错误等消息；主题切换实时下发，DSH 侧消费后跟随 VS Code 明暗主题。
- 本地访问认证：启动 token 换成 Cookie（`dshWebAuth`），所有 `/api` 调用走带认证的 fetch。

### 3.5 CH1 桥（v3）

`src/versionedBridgeServer.js` + `src/protocol/ch1.js`：

- 本地 `127.0.0.1` TCP 服务，32 字节随机 token，`timingSafeEqual` 比较；单帧上限 1 MiB，请求超时 15s。
- 协议版本 1/2/3；v3 方法表共 **34 个**，覆盖 editor / workspace / terminal / tasks / debug（含断点）/ extensions（含 `callExport`）/ git / progress / statusbar / output / confirm / mcp 等领域。
- 通知：`contextChanged`、`providerStatesChanged`、`workspaceChanged`、`selectionChanged`、`activeEditorChanged`、`diagnosticsChanged`。
- initialize 握手只广告**有活处理器**的方法；方法表由测试冻结，新增能力必须显式改契约。

### 3.6 DSH 侧插件

`runtime-integration/dsh-vscode-integration/lib/index.js`（ESM）在 DSH 进程内运行：

- **嵌入认证**：存在 `DSH_VSCODE_WINDOW_ID` 时安装 embed auth。
- **看门狗**：每 5s 读心跳，超过 60s 视为过期；只有"心跳过期 **且** 父进程确证消失"才退出，并带多窗口归属与 PID 复用防护；`DSH_VSCODE_WATCHDOG=off`（`closePolicy=never`）时永不启动。
- **旧版兼容**：覆盖 `apiProxy.host.openPath`，经 `DSH_VSCODE_OPEN_URL` + token 回调 VS Code。
- **桥工具**：`tools.js` 注册 `vscode/*` 工具。
- **链接路由**：`/api/vscode/open-link` 处理 Web UI 内文件链接点击。

环境变量契约：`DSH_VSCODE_OPEN_URL`、`DSH_VSCODE_OPEN_TOKEN`、`DSH_VSCODE_HEARTBEAT_PATH`、`DSH_VSCODE_WINDOW_ID`、`DSH_VSCODE_WATCHDOG`。

### 3.7 MCP

`src/mcp/`：合并 user / remote / workspace / file 配置（后者覆盖前者）；环境变量展开时先查 VS Code `secretStorage`，凭据类键名用密码框询问；每个服务器需一次性同意；支持 stdio 与 http 传输；`callTool` 结果截断到 1 MiB。

## 4. 开发环境 / Setup

前置条件：

- VS Code ≥ 1.106（桌面版）
- Node.js 24（CI 使用 `node:24-slim`）、npm 11

```bash
npm install          # 仅 devDependencies：@types/vscode、@vscode/test-electron、@vscode/vsce
```

调试：用 VS Code 打开仓库根目录，按 `F5`（`.vscode/launch.json` 的 "Run Extension"）启动 Extension Development Host。注意它与你日常安装的扩展是隔离环境，但默认共享 `~/.dsh`；需要互不干扰时把 `dsh.home.mode` 设为 `isolated`。

## 5. 测试 / Testing

| 命令 | 内容 |
|---|---|
| `npm run lint` | 对 `src` / `test` / `scripts` / `runtime-integration` 的 JS 执行 `node --check`，并解析 7 个 JSON 文件 |
| `npm test` / `npm run test:unit` | 扩展侧 + DSH 侧全部 Node 测试（1.0.1 基线 **557 用例**：555 通过、2 跳过） |
| `npm run test:package` | `vsce ls --no-dependencies` 包内容门禁（禁止项 + 必含清单） |
| `npm run test:secrets` | 密钥扫描（DSH bridge token、Bearer、OpenAI/AWS key、私钥、密码字面量） |
| `npm run test:l10n` | l10n 一致性门禁：中英键集合一致、启动错误模板齐全、`loc()` 字面量都有翻译、无未使用键 |
| `npm run test:extension-host` | 扩展宿主 E2E：下载 VS Code 1.106，验证激活与 17 个默认命令注册 |
| `npm run check:w0` | 上述 lint + unit + package + secrets + l10n 的组合门 |

测试设计：

- 纯 Node 运行，不依赖 VS Code：扩展侧通过 `vscodeFacade` 与文件/进程注入缝（`readFileSync`、`spawn` 等）模拟宿主。
- 布局：`test/*.test.js`（集成）、`test/unit/*.test.js`（单元）、`runtime-integration/dsh-vscode-integration/test/*.test.js`（DSH 侧）。
- 单跑一个文件：`node --test test/unit/featureRegistry.test.js`。
- E2E 可用 `VSCODE_TEST_VERSION=1.106.0` 固定版本；首次运行会下载约 155 MB 到 `.vscode-test/`（已 gitignore）。
- 2 个跳过用例：Windows 符号链接不可靠、以及显式 SKIP 的 SIGTERM 强制终止用例。

## 6. 质量门与 CI

- `check:w0` 是提交前的最低门槛；发布前再加 `test:extension-host`。
- 包内容门禁由 `scripts/check-package-contents.js` 基于真实的 `vsce ls` 清单校验：禁止 `test/`、`scripts/`、`docs/`、`node_modules/`、`.env`、密钥文件等；并要求关键源码/插件文件在包内。
- 密钥扫描覆盖全部文本文件；测试夹具可用 `// allow-secret-scan` 注释放行单行。
- l10n 门禁由 `scripts/check-l10n.js` 校验中英键集合、启动错误模板、`loc()` 字面量与未使用键；运行时拼接的键加入脚本内的 `DYNAMIC_KEYS` 白名单。
- 容器 CI：`Dockerfile.ci`（`node:24-slim`）执行 `npm ci` → `check:w0` → `sh -c 'npm run test:unit'`。仓库策略不跟踪 `.github/workflows/`，因此没有托管 CI；Windows/macOS 的 E2E 需在对应机器上手动运行。

## 7. 构建与打包 / Build & Packaging

### 7.1 在 VS Code 中生成 VSIX

前置：仓库根目录已执行 `npm install`（安装 devDependency `@vscode/vsce`）。

方式 A —— VS Code 构建任务（推荐）：

1. 用 VS Code 打开仓库根目录。
2. 按 `Ctrl+Shift+B`（Terminal → Run Build Task），选择 **Package VSIX**。
3. 集成终端显示 `DONE Packaged: …dsh-vs-sidebar-<version>.vsix`，产物位于仓库根目录。

方式 B —— 集成终端：

1. 按 `` Ctrl+` `` 打开集成终端。
2. 执行 `npm run package`（等价于 `npx vsce package --no-dependencies`）。

安装刚生成的 VSIX（可选）：

```bash
code --install-extension dsh-vs-sidebar-<version>.vsix
```

或使用扩展视图 → `⋯` → **Install from VSIX...**。验证包内容：`npm run test:package`。

### 7.2 产物与包内容

产物：`dsh-vs-sidebar-<version>.vsix`（1.0.1 约 1.5 MB）。`--no-dependencies` 是因为**没有运行时 npm 依赖**。

- `.vscodeignore` 排除测试、脚本、开发文档、仓库元数据、`.vscode-test` 等；包内保留 `src/`、`runtime-integration/`、`media/`、`l10n/`、README、CHANGELOG、LICENSE、`package*.json`。
- 包内容以 `npm run test:package` 为准（1.0.1 基线：92 个文件）。
- 用户安装方式见 README 的 Install 章节：方法一（从远程仓库一行命令安装）与方法二（下载 VSIX 后手动安装）。

## 8. 发布流程 / Release workflow

1. 更新 `CHANGELOG.md`：在 `[Unreleased]` 下整理条目，发布时改为 `## [x.y.z] - YYYY-MM-DD`。
2. 升级版本（同步 lock 元数据）：
   ```bash
   npm version patch --no-git-tag-version   # 或 minor / major
   npm install --package-lock-only --no-audit --no-fund
   ```
3. 验证：`npm run check:w0 && npm run test:extension-host`。
4. 提交：`git commit -m "release: vX.Y.Z"`。
5. 打附注 tag：`git tag -a vX.Y.Z -m "dsh-for-vscode X.Y.Z"`。
6. 推送：`git push && git push origin vX.Y.Z`。
7. 构建并发布 GitHub Release（附 VSIX，并上传稳定别名，供 `releases/latest/download/dsh-vs-sidebar.vsix` 使用）：
   ```bash
   npm run package
   cp dsh-vs-sidebar-X.Y.Z.vsix dsh-vs-sidebar.vsix
   gh release create vX.Y.Z dsh-vs-sidebar-X.Y.Z.vsix dsh-vs-sidebar.vsix \
     --title "dsh-for-vscode X.Y.Z" --notes "发行说明…"
   ```

### Marketplace 发布（可选，当前未上架）

本项目当前以 GitHub Releases 分发，无需 Marketplace；以下步骤仅在将来需要上架时使用。

1. 在 <https://marketplace.visualstudio.com/manage> 用 Microsoft 账号创建 publisher，ID 必须为 **`z451047442-debug`**（与 `package.json` 一致）。
2. 在 Azure DevOps 创建 PAT（Organization: All accessible；Scope: **Marketplace → Manage**）。
3. 登录并发布：
   ```bash
   npx vsce login z451047442-debug     # 粘贴上一步的 PAT
   npx vsce publish                    # 或 npx vsce publish --packagePath <vsix>
   ```
4. 不要把 PAT 写入仓库、脚本或 shell 历史；自动化场景使用 `VSCE_PAT` 环境变量。

> 注意：publisher + name 共同决定扩展 ID。更改 publisher 等于发布一个**新扩展**，旧 ID 的安装不会被覆盖。

## 9. 诊断与调试 / Diagnostics

- **命令**：`DSH: Diagnose`（分区报告：服务/桥/兼容性/插件）、`Restart DSH Server`、`Stop DSH Server`、`Cleanup Orphans`、`Open in Browser`。
- **常用设置**：`dsh.port`、`dsh.autoStart`、`dsh.home.mode`、`dsh.profile`、`dsh.executablePath`、`dsh.local.nodePath`、`dsh.launch.method`、`dsh.closePolicy`、`dsh.features.*`、`dsh.bridge.*`。
- **常见故障**：
  - 托管安装失败 → 检查网络与 `dsh.runtime.manifestUrl`；可重试；
  - 找不到 Node → 设置 `dsh.local.nodePath`；
  - 端口占用 → 自动向后扫描；仍失败时改 `dsh.port`；
  - 切换工作区后会话未跟随 → 侧栏会以新工作区空白会话重载（`dsh_session` 机制）；
  - 旧进程残留 → `Cleanup Orphans`。

## 10. 代码约定 / Conventions

- 扩展侧 CommonJS + `'use strict'`；DSH 侧插件 ESM（`"type": "module"`）。
- 扩展宿主不得引入第三方运行时依赖；测试与打包依赖仅限 devDependencies。
- 可测性优先：副作用通过注入缝（facade / fs 函数 / spawn）传入，便于 `node:test` 覆盖。
- 错误携带稳定 code（`bridgeCode`、`STARTUP_ERRORS`），UI 文案经 `vscode.l10n` 渲染。
- 行尾统一 LF（`.gitattributes`）；提交信息不附带 `Co-Authored-By`。
- 版本遵循 SemVer；每个发布必须有 CHANGELOG 条目、附注 tag 与 GitHub Release。

## 11. 安全模型 / Security model

- 服务仅绑定 `127.0.0.1`；桥 token 32 字节、常数时间比较；本地访问 token 换取 Cookie。
- 不支持 untrusted / virtual workspace；所有读取工作区的桥操作先校验信任状态。
- MCP 服务器逐个征得同意；`call-exports` 调用需额外确认。
- 凭据优先存 `secretStorage`，不落盘明文；`npm run test:secrets` 作为提交门禁。
- 开发文档、测试与脚本不进入 VSIX。

## 12. 参考 / References

- [README.md](README.md) / [README.zh-CN.md](README.zh-CN.md) — 用户文档
- [CHANGELOG.md](CHANGELOG.md) — 版本记录
- [KNOWN_ISSUES.md](KNOWN_ISSUES.md) — 已知问题与验收提示
- `package.json` — 全部命令、配置项、激活事件
