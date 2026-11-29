# Changelog / 更新日志

本文件遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 规范，版本号遵循 [Semantic Versioning](https://semver.org/lang/zh-CN/)。
All notable changes to this project are documented here, following [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/lang/zh-CN/).

## [Unreleased]

## [1.0.1] - 2026-11-29

文档与工具链维护版本，无功能变更。Documentation and toolchain maintenance release; no functional changes.

### Added / 新增

- 新增 `npm run test:l10n` 门禁并纳入 `check:w0`：中英 key 集合一致、启动错误模板齐全、`loc()` 字面量均有翻译、且不存在未使用 key。Added an `npm run test:l10n` gate (part of `check:w0`) covering en/zh parity, startup-error templates, `loc()` literals and unused keys.
- 扩展宿主 E2E 覆盖 17 个默认命令（新增 `dsh.addFolderToThread`、`dsh.restartClean`、`dsh.newInstance`）。Extension-host E2E now asserts all 17 default commands.

### Changed / 变更

- 开发工具链升级：`@vscode/vsce` 4.1.1、`@types/vscode` 对齐最低支持版本 1.106.0；devDependency 漏洞由 11 项降至 3 项（无 high/critical，且均不随扩展发布）。Toolchain updated to `@vscode/vsce` 4.1.1 and `@types/vscode` 1.106.0; devDependency advisories drop from 11 to 3 (no high/critical; none shipped).
- 开发文档纠正运行时供给链顺序（默认由 `npmRuntime` 自动安装，`runtimeProvisioner` 仅在设置 `dsh.runtime.manifestUrl` 时生效）与 CI 说明。Development guide corrected the runtime resolution order and the CI description.

### Fixed / 修复

- 侧栏握手版本不匹配不再由 webview 硬编码中文，改由扩展宿主按当前语言本地化。The webview handshake version-mismatch error is now localized by the extension host instead of being hardcoded in the webview.
- 工作区绑定的同意弹窗（「创建并绑定」）改为本地化，英文环境不再出现中文按钮。The workspace-binding consent dialog is localized.
- 清理 l10n bundle 中 67 个已移除功能的残留 key，补齐 8 个运行时字符串与 2 个同意弹窗字符串的中英翻译。Removed 67 stale l10n keys and added the missing runtime/consent translations.

## [1.0.0] - 2026-11-29

dsh-for-vscode 首个正式版本。First stable release of dsh-for-vscode.

### Added / 新增

- 在 VS Code 辅助侧栏嵌入完整 DSH Web UI；每个窗口自动启动并复用一个本地 `dsh web` 服务（cwd = 当前工作区）。Embeds the full DSH web UI in the VS Code auxiliary sidebar; each window starts or reuses a local `dsh web` service rooted at the current workspace.
- 自动检测与安装官方 DSH 运行时，覆盖 Linux、macOS、Windows 的 x64 与 arm64，并自带专用 Node.js 运行时。Detects or installs the official DSH runtime with a private Node.js runtime on Linux, macOS and Windows (x64 and arm64).
- 本地访问认证、编辑器文件链接定位、打开文件与 diff、读取诊断等 VS Code 工具桥。Local access authentication, editor-link navigation, file/diff opening and diagnostics through the bridge.
- 上下文附件：右键文件、选区、文件夹或 Problems 追加紧凑 `file:line` 链接，不粘贴源码、不自动发送。Context attachment appends compact `file:line` links without pasting source or auto-sending.
- VS Code 侧 MCP 服务器可被 DSH 消费；主题跟随、剪贴板桥、工作区切换后的会话重绑。DSH can consume VS Code-side MCP servers; theme follow, the clipboard bridge and workspace session rebinding are included.
- 质量门：静态检查、Node 测试（含 DSH 侧集成测试）、包内容门禁、密钥扫描与扩展宿主 E2E。Quality gates: static checks, Node tests (including DSH-side integration tests), a package-content gate, secret scanning and extension-host E2E.

### Changed / 变更

- 项目定名 **dsh-for-vscode**，publisher 为 `z451047442-debug`，扩展 ID 为 `z451047442-debug.dsh-vs-sidebar`。Project named **dsh-for-vscode**, published under `z451047442-debug`; the extension ID is `z451047442-debug.dsh-vs-sidebar`.
- 统一仓库行尾为 LF（`.gitattributes`）；发布遵循语义化版本并使用附注 tag。LF line endings are normalized via `.gitattributes`; releases follow Semantic Versioning with annotated tags.

### Fixed / 修复

- 启动失败后暂停自动重试；切换编辑器或重新打开侧栏时保留错误页，手动重试仍可用。启动超时和取消会清理扩展拥有的进程，桥接连续失败时限制自动重连次数。Startup failures pause automatic retries; timeouts and cancellation clean up extension-owned processes, and bridge reconnection attempts are bounded.
