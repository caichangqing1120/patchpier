# PatchPier · 补丁码头

**From issue to shipped.** 在 Antigravity、DeepSeek Harness 和 Codex Desktop 里浏览多个 GitHub 仓库，核查 Issue、参与贡献、跟进 PR 和编辑回复。

## 安装与验证

需要 Node.js 20+、Git 和登录目标账号的 GitHub CLI。开发环境运行 `npm ci`，然后执行 `npm run verify`。

- Antigravity：`npm run build:dsh` 同时构建 AGY Core。将 `/path/to/patchpier/packages/agy-plugin` 链接到 `~/.gemini/config/plugins/github-issues`。保留插件 ID `github-issues` 和 `/api`。
- DeepSeek Harness：`plugin_manager(action:"install_bundle", target:"/path/to/patchpier/packages/dsh-plugin/bundle")`。左侧入口和右侧停靠 Tab 均为 PatchPier。保留 `dsh-github-issues` 和 `/github-issues/api`。
- Codex Desktop：`npm run build:codex` 后以 `packages/codex-plugin` 为插件根目录。根清单与兼容清单均注册 `patchpier`，选择宿主支持的一套。使用 `open_github_issues_panel` 打开面板。桌面端需要支持 MCP Apps；消息权限或原线程无法确认时复制完整提示，**尚未发送**。
- `npm run build` 依次构建三端；`npm test` 运行离线测试（先构建）。测试使用临时状态、临时 Git 仓库、模拟 gh 和宿主。

## 使用

1. 选择仓库，在配置中绑定匹配的本地目录。如 `/path/to/repo`。自动模式按目标上游权限区分角色，手动设置不能提升真实权限。没有匹配目录仍可浏览、只读审阅和按权限直接评论。
2. 一阶段仅分析、修改和验证，等待审阅。只读核查和审阅他人 PR 不授权推送。维护者确认后向原会话发送 `push & reply`；贡献者从干净目录创建独立分支，确认后 `push & pr` 提交 Ready PR；本人 PR 只推送更新。提交身份使用当前 GitHub 账号的 noreply 地址。无法确认远端结果时先核查，禁止重复提交。
3. 弹窗直发与会话分离。确认后由 Core 调用 gh，仅评论、评论后关闭或合并后评论。失败后使用相同正文和动作重试以复用检查点。取消跟踪不会中止宿主中已运行的会话。
4. 回复风格按本次、仓库、全局、默认的顺序选择。内置「默认」（极简中文）与 Concise EN 可复制；自定义模板可用 `{{sha}}`、`{{version}}`、`{{version_clause}}`、`{{number}}`、`{{repo}}`、`{{title}}`、`{{root_cause}}`、`{{fix_summary}}`、`{{implementation}}`、`{{unverified_note}}`。版本留空表示下个版本，填写确定版本，或用 `-` / `none` 省略发布文案。Git tag 只读参考。

## 状态与升级

默认从 `~/.config/github-issue-pilot/state.json` 一次性迁移，保留原文件及 `.v1.bak` 备份；新端共享 `state.v2.json`，不再合并旧端修改。可用 `GITHUB_ISSUES_STATE_PATH=/path/to/foo.json` 指定来源，新文件是 `foo.v2.json`。损坏、未知版本或锁超时会报错，请先检查文件和运行中的进程。历史任务不继承写权限。三端共享仓库配置和风格，任务按平台、主机、账号和条目隔离。
