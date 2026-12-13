# PatchPier

[English](README.md) · **简体中文**　｜　[安装](#安装) · [第一次使用](#第一次使用) · [常见问题](#常见问题)

在 **Codex Desktop、Antigravity 或 DeepSeek Harness** 里，打开一个面板就能查看多个 GitHub 仓库的 Issue 和 PR。选中一条 Issue，让 AI 核查原因或动手修复。改完后，你可以先看代码和测试结果，再决定是否推送。

如果你维护自己的仓库，可以接着回复提问的人。如果你给别人的项目贡献代码，可以从自己的 Fork 提交 PR，收到评审意见后继续更新同一个 PR。

| 处理 Issue | 跟进 PR |
| --- | --- |
| [![三个仓库的 Issue 列表，第一条已修复待审阅，第二条可参与贡献](docs/screenshots/issues.png)](docs/screenshots/issues.png) | [![PR 列表，显示已提交的 PR、评审结论和核查远端按钮](docs/screenshots/pull-requests.png)](docs/screenshots/pull-requests.png) |

截图来自实际运行的 PatchPier 面板。仓库、账号和讨论使用示例数据，点击图片可以放大。

## 安装

准备好 [Node.js 20 或更高版本](https://nodejs.org/)、[Git](https://git-scm.com/) 和 [GitHub CLI](https://cli.github.com/)。PatchPier 使用 `gh` 当前登录的账号。第一次使用 `gh` 时，先运行 `gh auth login`。

```bash
gh auth status
git clone https://github.com/caichangqing1120/patchpier.git
cd patchpier
npm ci
```

接下来只需安装你使用的那一端。以下命令都在 `patchpier` 仓库根目录执行，适用于 macOS 和 Linux。

### Codex Desktop

确认 `codex plugin --help` 能正常运行。首次安装时，用仓库提供的[配置文件](docs/codex-marketplace.json)把当前目录注册为本地插件市场。

```bash
npm run build:codex
mkdir -p .agents/plugins
cp -n docs/codex-marketplace.json .agents/plugins/marketplace.json
codex plugin marketplace add "$PWD"
codex plugin add patchpier@patchpier-local
codex mcp get patchpier --json
```

最后一条命令应显示 `enabled` 为 `true`。插件详情页只显示安装信息。安装完成后，按你想用的方式[打开面板](https://developers.openai.com/plugins/build/extensions)。

- **边聊天边看 Issue**。在 Codex Desktop 新开会话，从会话右侧面板的「+」菜单选择 **PatchPier**。也可以输入「打开 PatchPier 面板」，如果面板出现在消息里，点击展开按钮。
- **单独浏览多个仓库**。从 Codex 侧栏打开 **PatchPier**，使用完整窗口查看列表。

`cp -n` 会保留已有配置。如果你已经有自己的插件市场，请把示例中的 `patchpier` 条目加入现有 `plugins` 数组，按市场根目录调整 `./plugins/codex` 路径，并将安装命令中的 `patchpier-local` 换成实际市场名。更新时重新构建，再执行对应的 `codex plugin add` 命令。

### Antigravity

```bash
npm run build:agy
mkdir -p "$HOME/.gemini/config/plugins"
ln -s "$PWD/plugins/antigravity" "$HOME/.gemini/config/plugins/patchpier"
```

在目标项目里打开 PatchPier。首次打开时，插件会记录当前工作目录与项目的对应关系，方便后续把任务交给正确的项目。侧栏入口为 `sidecar://patchpier/patchpier/`。

### DeepSeek Harness

运行 `npm run build:dsh`，再运行 `pwd` 查看仓库的绝对路径。把下面的 `/path/to/patchpier` 换成该路径，在 DSH 的插件管理器里安装。

```text
plugin_manager(action:"install_bundle", target:"/path/to/patchpier/plugins/dsh/bundle")
```

也可以在 DSH 桌面配置的 `package.json` 里添加 `"dsh-patchpier": "link:/path/to/patchpier/plugins/dsh/bundle"`。安装后从左侧栏打开 **PatchPier**，点击 **停靠右侧栏** 就能边看会话边处理 Issue。

## 第一次使用

1. **选仓库。** 点击顶部的「选择仓库」，勾选已有仓库，再点「应用选择」。也可以输入 `owner/repo` 或 GitHub 仓库地址，按回车添加。第一次建议只选一个仓库。
2. **指定代码目录。** 点击右上角齿轮，确认「目标仓库」，再点「自动查找」。如果本机有多份代码，选中这次要改的那一份。找不到时，可以直接填写本地 Git 仓库的绝对路径。最后点「保存配置」。
3. **先看问题。** 点击 Issue 标题，展开「查看原文与讨论」。只想知道问题能否复现，就回到卡片点「核查」。准备修改代码时，再点「解决」或「参与贡献」。

| 指定本地仓库 | 阅读讨论、编辑回复 |
| --- | --- |
| [![仓库与风格配置，可查找本地目录并设置目标版本](docs/screenshots/repository.png)](docs/screenshots/repository.png) | [![Issue 原文、评论和编辑好的回复，执行动作选中仅发表评论](docs/screenshots/reply.png)](docs/screenshots/reply.png) |

### 以图片导出问题为例

图中的 `notes #128` 报告了一个问题。导出的笔记在自己的电脑上能看到图片，发给同事后图片就丢了。

点「解决」后，AI 会在绑定的仓库里检查导出代码、修改文件并补测试。卡片变成「待审阅」时，能看到当前分支 `fix/export-images` 和两个改过的文件。这时适合打开代码差异，检查链接是否换成了相对路径，再把导出目录移到别处，确认图片还能显示。

**点「推送并回复」会授权原会话提交、推送并处理 GitHub 回复。** 如果只想问对方要一份复现样例，点「回复 / 关闭」，保留默认的「仅发表评论」，写好内容再确认。直接回复会立即发送到 GitHub，不会替你推送本地代码。

### 根据身份选择操作

| 你要做什么 | 从哪里开始 | 检查完代码后 |
| --- | --- | --- |
| 修复自己维护的仓库 | 点「解决」 | 点「推送并回复」，由原会话推送并按任务要求回复 |
| 给其他项目贡献代码 | 选「可认领」，阅读项目认领规则，再点「参与贡献」 | 点「推送并提 PR」，从自己的 Fork 提交可供评审的 PR |
| 处理自己 PR 的评审意见 | 在 PR 列表点「更新 PR」 | 点「推送更新」，继续使用原来的分支和 PR |
| 只看问题或审阅别人的 PR | 点「核查」或「审阅」 | 查看证据和建议，无需推送 |

工作模式默认根据当前账号对上游仓库的权限判断。切换到维护者模式不会增加 GitHub 权限。外部贡献者可以关闭自己提交的 Issue 或 PR。维护者合并 PR 时，可以选择「Squash 合并后评论」。执行前请核对弹窗里的仓库、编号和动作。

## 找到要处理的条目

- **可认领** 只显示未指派或仅指派给你的开放 Issue。有人可能已经在评论里认领了任务，动手前先看讨论和 `CONTRIBUTING.md`。点击「加载更多可认领 Issue」才会请求下一页。
- **我的** 用 GitHub 的 `involves:` 查询你创建、被指派、参与讨论或被提及的开放 Issue 和 PR。
- **搜索框** 只筛选已加载的条目，可以输入编号、标题、作者、被指派人或标签。查找已关闭的条目时，先切换到「全部」。
- **核查远端** 只检查当前任务。提交 PR 后，面板会间隔至少两分钟自动核对一次状态。网络中断后先核查，避免重复提 PR 或回复。

## 设置回复风格

在齿轮菜单中打开「管理回复风格预设」，可以复制内置的「默认」或 `Concise EN`，再修改措辞。单次回复选定的风格优先，其次是仓库设置，最后是全局默认值。

「目标版本」留空时写“下个版本”，填 `v1.8.1` 就用这个版本，填 `-` 或 `none` 则省略版本和升级提示。**填写目标版本不会发布新版本。**

<details>
<summary>自定义模板可以用哪些变量？</summary>

| 用途 | 变量 |
| --- | --- |
| 仓库、编号、标题 | `{{repo}}`、`{{number}}`、`{{title}}` |
| 短提交号、版本、完整版本说明 | `{{sha}}`、`{{version}}`、`{{version_clause}}` |
| 问题原因、修复内容、功能实现 | `{{root_cause}}`、`{{fix_summary}}`、`{{implementation}}` |
| 未验证的内容 | `{{unverified_note}}` |

发送前请检查预览，补上真实的提交号和验证结果。直接回复时，面板会拦截仍含未填占位符的正文。

</details>

## 常见问题

**Codex 显示已安装，为什么找不到面板？**

先运行 `codex mcp get patchpier --json`。检查 `cwd` 指向的安装目录里是否有 `dist/server.mjs` 和 `dist/panel.html`，并确认桌面应用能找到 `node`、`git` 和 `gh`。旧版市场配置里的 `packages/codex-plugin` 已改为 `plugins/codex`。更新路径、重新构建并安装后，新开一个会话。如果旧会话仍找不到 `open_patchpier_panel`，保存工作后重启 Codex Desktop。

**为什么提示“尚未发送”？**

Codex 无法直接发消息或无法确认原会话时，面板会提供完整提示词。核对仓库和工作目录后，把它粘贴到对应会话。推送阶段请回到最初修改代码的会话。

**为什么「我的」或「可认领」少了几条？**

GitHub 搜索每个查询最多返回 1,000 条结果，也可能因限流返回部分结果。遇到提示时先缩小仓库范围，等冷却结束再刷新。普通 `403 Forbidden` 也可能是权限问题，可以用 `gh auth status` 核对当前账号。

**配置和任务保存在什么地方？**

默认文件是 `~/.config/patchpier/state.v2.json`。三端共享仓库配置和回复风格，任务按客户端、GitHub 主机、账号和条目区分。首次启动且新目录没有配置时，会导入 `~/.config/github-issue-pilot/` 中的旧状态。有新配置时不会自动合并两份数据。

要自定义路径，可设置 `PATCHPIER_STATE_PATH=/path/to/state.json`，实际文件名为 `state.v2.json`。旧的 `GITHUB_ISSUES_STATE_PATH` 仍然有效，两个变量同时设置时优先使用前者。

## 本地开发

GitHub 和 Git 操作在 [packages/core](packages/core/)，三端共用的界面在 [packages/ui](packages/ui/)，各客户端的适配代码在 [plugins](plugins/)。请修改源码后重新构建对应插件。

```bash
npm run build     # 构建三端插件
npm test          # 运行离线测试，首次运行前先构建
npm run verify    # 依次构建三端插件并运行全部离线测试
```
