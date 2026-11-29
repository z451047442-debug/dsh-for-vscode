# Known Issues / 问题记录

> 更新日期：2026-11-29 · 对应版本：**1.0.1** · 当前**无未修复已知问题**
> Updated 2026-11-29 · tracks release **1.0.1** · **no open known issues**

## 验收提示 / Verification notes

- 升级扩展后若侧栏行为异常，请完全退出并重启 VS Code：旧扩展宿主与 DSH 侧 `client.js` 不会热替换。
  After upgrading, fully quit and restart VS Code: the old extension host and DSH-side `client.js` are not hot-swapped.
- 剪贴板/主题：在侧栏消息文字内选中并复制；切换 VS Code 亮/暗主题，侧栏应实时跟随。
  Clipboard/theme: copy from sidebar message text, and toggle the VS Code light/dark theme — the sidebar should follow.
- 工作区切换：`File → Open Folder` 切到另一文件夹后，侧栏应重载并绑定新工作区的空白会话，自管 DSH 子进程 PID 不变。
  Workspace switch: after switching folders the sidebar reloads onto the new workspace's blank session while the owned DSH child PID stays the same.

## 内部开发文档 / Internal dev notes

实现笔记、QA findings 与批次计划位于本地 `docs/dev/`（被 `.gitignore` 忽略、不进 VSIX；本副本未包含该目录）：
Implementation notes, QA findings and batch planning live in a local `docs/dev/` (excluded by `.gitignore`, omitted from the VSIX; not included in this copy):
