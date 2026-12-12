# GitHub Issue & PR Plugin (Antigravity + DeepSeek Harness)

一套共享核心、同时支持 **Antigravity** 与 **DeepSeek Harness (`dsh`)** 的 GitHub Issue / PR 侧边栏工作流插件：

- 支持 **Issue** 与 **PR** 双标签页、多仓库管理（自动识别当前工作区 Git 仓库 + 手动添加任意 `owner/repo`）、`未关闭 / 全部 / 我的` 筛选与关键词搜索。
- 点击 **`解决`**：自动拉取 Issue / PR 全文与评论，创建独立解决会话并立即打开；Agent 完成后状态自动变为 **`待审阅`**。
- 点击 **`推送并回复`**：向对应会话发送 `push & reply`，自动提交推送、按 **`t8y2/motty` 作者风格**发表评论并自动关闭 Issue（或合并/关闭 PR）。
- 点击任意标题或 **`直接回复`**：可打开内置 Motty 风格模板编辑器（`Bug 修复` / `功能实现` / `PR 合并(EN/ZH)` / `补充信息`），自动填入本地仓库短 SHA 与下个版本号，一键直发回复并关闭。

## 前置依赖

本机需已安装并登录 GitHub CLI：

```bash
gh auth status
```

## 1. Antigravity 安装

插件目录位于 `packages/agy-plugin/`，软链到 `~/.gemini/config/plugins/github-issues` 后自动加载（无需重启）：

```bash
ln -sfn /Users/ccq/ZCProjects/github-issues-plugin/packages/agy-plugin ~/.gemini/config/plugins/github-issues
```

## 2. DeepSeek Harness (`dsh`) 安装

先构建 bundle：

```bash
npm run build:dsh
```

然后在 DeepSeek Harness 中执行插件安装：

```text
plugin_manager(action:"install_bundle", target:"/Users/ccq/ZCProjects/github-issues-plugin/packages/dsh-plugin/bundle")
```

安装后同时提供两种入口：
- **右侧栏停靠 Tab**：在任意会话右侧栏点击 `+` 引导页选择 **GitHub Issue**，即可像截图一样与当前对话并排显示。
- **左侧面板图标**：点击左侧栏 **GitHub Issue** 图标全局浏览，并可一键点击「停靠右侧」。

## 开发与验证

```bash
npm run verify
```
