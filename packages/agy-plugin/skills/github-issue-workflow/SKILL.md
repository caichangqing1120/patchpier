---
name: github-issue-workflow
description: GitHub Issue & PR resolution and Motty-style (t8y2/motty) push, reply, and auto-close workflow. Trigger when the user sends "push & reply", asks to reply and close a GitHub issue/PR in Motty style, or asks to open the GitHub Issue side panel.
---

# GitHub Issue & PR Workflow (Motty Style)

This skill powers the **GitHub Issue** side-pane plugin and standardizes the two-stage workflow:
1. **解决（Solve）**：排查根因或实现需求，完成聚焦测试与静态检查，汇报改动与未验证项，**暂停等待用户审核，不擅自推送或评论关闭**。
2. **推送并回复（`push & reply`）**：收到用户指令 `push & reply`（或点击面板「推送并回复」按钮）后，提交并推送改动、按 Motty (`t8y2`) 风格回复 GitHub Issue/PR，并自动关闭或合并。

## Opening the Panel

When the user asks to browse or manage GitHub Issues/PRs, surface the side-pane toggle pill once:

`[GitHub Issue](sidecar://github-issues/github_issues/)`

## Handling `push & reply`

When the user sends `push & reply` in an Issue/PR conversation:

1. **Git 提交与推送**
   - 检查 `git status` 与 `git diff`，遵循当前仓库的 `AGENTS.md`（若存在）提交约定。
   - 若有未提交改动，按仓库规范提交并引用 Issue/PR 编号（例如 `Refs: #<number>`），然后执行 `git push`。
   - 获取推送后的短提交哈希：`git rev-parse --short=8 HEAD`。
   - 推算目标版本：查看最新 tag（`git describe --tags --abbrev=0`），按需 +1 patch（如 `v0.4.60` → `v0.4.61`），若用户指定了目标版本以用户为准。

2. **Motty (`t8y2/motty`) 作者回复风格**
   - **克制、直奔结论、零客套**：不要写“非常感谢您的宝贵反馈！”等敷衍开头。
   - **Bug 修复模板**：
     ```markdown
     已在 <short_sha> 中修复，将包含在 <next_version> 中，本 Issue 将关闭。

     **根因**：<1-2 句直指技术根因>

     **修复**：<说明修复方式、覆盖范围与未实测平台/路径的诚实说明>

     请在 <next_version> 发布并升级后复验；如果仍然存在，请新建 Issue 并引用本 Issue（#<number>）。
     ```
   - **功能/增强实现模板**：
     ```markdown
     已在 <short_sha> 中实现，将包含在 <next_version> 中，本 Issue 将关闭。

     **实现方式**：
     - <用户可见入口、交互与默认行为>
     - <边界条件与保持不变的既有行为>

     请在 <next_version> 发布并升级后复验；如仍存在问题，请新建 Issue 并引用本 Issue（#<number>）。
     ```
   - **PR 合并回复模板**：
     - 英文 PR：`Thanks for the contribution! Merged in <short_sha>, will be released in the next version.`
     - 中文 PR：`感谢贡献！已在 <short_sha> 中合并，将包含在下个版本（<next_version>）中发布。`

3. **回复并自动关闭**
   - Issue：
     ```bash
     gh issue comment <number> --repo <owner/repo> --body "<reply>"
     gh issue close <number> --repo <owner/repo> --reason completed
     ```
   - PR（按用户确认的方式合并或关闭）：
     ```bash
     gh pr merge <number> --repo <owner/repo> --squash
     gh pr comment <number> --repo <owner/repo> --body "<reply>"
     ```
   - 执行完毕后，在对话中简明回报 commit SHA、评论链接与关闭状态。
