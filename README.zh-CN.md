# PatchPier · 补丁码头

> **From issue to shipped.**
>
> 面向 **Antigravity**、**DeepSeek Harness（DSH）** 与 **Codex Desktop** 的多端 GitHub Issue & PR 协作工作台 —— 同时服务仓库维护者与外部开源贡献者，内置两阶段人工把关安全门禁。

[English](README.md) · [简体中文](README.zh-CN.md)

---

## 核心特性

- **多仓库聚合与快速检索**
  - 在单个侧边栏同时聚合多个 GitHub 仓库的 Issue 与 Pull Request。
  - 仓库选择器支持本地/账号仓库模糊搜索 + GitHub 远端实时搜索（`search/repositories`），搜过的远端仓库会持久化到本地，重启不丢失。
  - **「可认领」Issue 筛选**：一键筛出未被他人认领的未关闭 Issue（无指派人或仅指派给自己），自动排除已被其他贡献者认领的条目。
  - **「我的」服务端精准筛选**：基于 GitHub `involves:<你的账号>` 查询，哪怕是高活跃大仓库，也能完整列出你**认领的（指派给你）**、**自己提的**以及**参与讨论的**全部未关闭 Issue / PR，并自动标注 **我已认领** 徽标。
  - 支持一键自动查找本机匹配的 Git 仓库目录与个人 Fork（兼容 `fork`、`upstream` 等自定义远端名）。
- **维护者 & 外部贡献者双工作流**
  - 按当前账号对目标上游的真实权限自动识别角色（**维护者** / **外部贡献者** / **本人 PR 作者** / **只读审阅者**），支持按仓库手动切换模式（不会突破真实 GitHub 权限上限）。
  - **外部贡献者模式**：通用读取目标仓库自身的 `CONTRIBUTING.md` 与 PR 模板（不硬编码任何仓库专属命令）；自动拦住**已指派给他人**的 Issue 避免撞车；要求干净工作区并基于上游默认分支建独立分支；审阅通过后一键 `push & pr` 提交 **Ready PR**（自动附 `Fixes #编号`，不使用 `--draft`，不关闭上游 Issue）。
  - **本人 PR 维护**：逐条核查 PR 评论、评审结论与行内评审线程，仅推送更新原 Fork 分支，绝不重复建 PR 或尝试合并。
  - **本人条目直接关闭**：即使作为外部贡献者，也支持直接关闭自己提交的未关闭 Issue 和 PR（可选「评论后关闭」或「直接关闭不评论」）。
- **两阶段人工把关门禁**
  - **第一阶段（分析实现 / 只读核查）**：只读源码、定位根因、修改代码与补测，汇报改动、测试范围、未验证项与草稿，**禁止执行 `git push` 或任何 GitHub 写操作**。
  - **第二阶段（`push & reply` / `push & pr` / `推送更新`）**：必须经人工明确确认后才下发；派发前自动复核本地分支、待推提交作者/提交者邮箱身份（`%ae` / `%ce`）与远端状态，配合检查点防止重复推送、重复建 PR 或重复评论。
  - **只读核查 / 审阅**：仅收集代码与历史证据，零文件写入、零远端写入。
- **自定义回复风格与显式版本控制（维护者模式）**
  - 内置 **「默认」**（极简中文维护者风格）与 **Concise EN**，支持新建、复制、命名多套自定义预设，按 **单次覆盖 → 仓库绑定 → 全局默认** 生效。
  - 发给 AI 的提示词按角色精简：维护者仅注入当前条目匹配的单语单模板，不再倾倒双语全量 JSON；贡献者与只读核查完全不注入维护者回复模板。
  - 彻底移除自动 `+1` 猜版本号：留空表示「下个版本」，填入明确版本（如 `v1.2.0`）按规范排版，填 `-` 或 `none` 则干净省略版本与升级文案。
- **富文本讨论与图片预览**
  - 独立卡片流展示 Issue 正文与评论（零 `innerHTML` 安全渲染），支持引用块、代码块、自动还原评论引用中过期的 `private-user-images` JWT 图片链接，并提供严格白名单的图片代理兜底与点击放大 Lightbox 预览。
- **一套核心，三端复用**
  - 共享 `packages/core` 业务逻辑与统一 UI，原生适配 **Antigravity**、**DeepSeek Harness** 与 **Codex Desktop**。

---

## 角色与权限矩阵

| 识别角色 | 触发条件 | 解决 / 参与贡献 | 只读核查 / 审阅 | 直接评论 | 关闭 Issue / PR | 合并 PR | 二阶段授权动作 |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **维护者** | 对仓库有 push 权限（且未强制切为贡献者模式） | 支持 | 支持 | 支持 | 支持 | 支持（PR） | `push & reply` |
| **外部贡献者** | 无 push 权限，未关闭 Issue 未指派或指派给自己 | 支持 | 支持 | 支持 | 仅本人所提 Issue | 不允许 | `push & pr`（Ready PR） |
| **贡献受限** | 无 push 权限，未关闭 Issue 已指派给他人 | 不允许 | 支持 | 支持 | 仅本人所提 Issue | 不允许 | — |
| **本人 PR 作者** | 无 push 权限，未关闭 PR 为本人提交 | 支持（更新 PR） | 支持 | 支持 | 支持 | 不允许 | `推送更新`（推原分支） |
| **外部审阅者** | 无 push 权限，未关闭 PR 为他人提交 | 不允许 | 支持 | 支持 | 不允许 | 不允许 | — |

---

## 环境要求

- **Node.js 20+**
- **Git**
- **GitHub CLI（`gh`）** 并登录目标账号：
  ```bash
  gh auth login
  gh auth status
  ```

---

## 快速开始

```bash
git clone https://github.com/caichangqing1120/patchpier.git
cd patchpier
npm ci
npm run verify
```

`npm run verify` 会依次构建三端插件（`build:agy` + `build:dsh` + `build:codex`）并运行全量离线自动化测试（`node --test tests/*.test.mjs`）。

---

## 三端安装说明

三端插件按宿主软件独立拆包在 `plugins/` 目录下，各自可独立分发安装。

### 1. Antigravity

执行 `npm run build:agy` 后，将 `plugins/antigravity` 软链到 Antigravity 插件目录即可：

```bash
ln -sfn /path/to/patchpier/plugins/antigravity ~/.gemini/config/plugins/patchpier
```

- 插件 ID：`patchpier` · Sidecar 入口：`sidecar://patchpier/patchpier/` · 路由前缀：`/api`。
- 自动学习并持久化 `本地工作区目录 → Antigravity projectId` 映射：在任意项目里打开过 PatchPier 后，后续新建的解决/核查会话会优先归属到匹配的项目，不再误挂到插件自身或无关项目。

### 2. DeepSeek Harness（DSH）

执行 `npm run build:dsh` 后，在 DSH 中通过插件管理器安装构建好的 bundle：

```text
plugin_manager(action:"install_bundle", target:"/path/to/patchpier/plugins/dsh/bundle")
```

或在 DSH desktop profile 的 `package.json` 中直接 `link:` 引用：

```json
"dsh-patchpier": "link:/path/to/patchpier/plugins/dsh/bundle"
```

- 同时注册左侧边栏 **PatchPier** 入口与会话右侧停靠栏 **PatchPier** Tab（`keepMounted: true`）。
- 发起解决与核查会话时自动传入 `{ cwd: localPath }`，会话直接在目标仓库目录中启动。
- 包名：`dsh-patchpier` · 接口前缀：`/patchpier/api`。

### 3. Codex Desktop

执行 `npm run build:codex` 后，在 Codex Desktop 中以 `/path/to/patchpier/plugins/codex` 作为插件根目录加载。

- 同时提供根清单（`plugin.json`、`mcp.json`）与兼容清单（`.codex-plugin/plugin.json`、`.mcp.json`），统一注册为 `patchpier`。
- 通过 `open_patchpier_panel` 打开内嵌面板。
- 依赖宿主支持 **MCP Apps**（`text/html;profile=mcp-app`）；当宿主不支持直接发消息或无法确认原线程时，会自动复制完整提示词到剪贴板并明确提示**尚未发送**。
- 由于 MCP Apps 的 `ui/message` 协议暂不提供跨项目切换工作区的参数，PatchPier 会在提示词首行注明精确本地目录，让 Codex 在正确目录上执行操作。

---

## 回复风格模板与版本规则

维护者可在面板右上角 **设置 → 管理回复风格预设** 中复制、编辑、新建多套自定义模板，并按全局或单仓绑定。

### 可用模板变量

| 变量 | 说明 |
| :--- | :--- |
| `{{sha}}` | 真实短提交 SHA |
| `{{version}}` | 目标版本（如 `v1.2.0` 或 `下个版本` / `the next version`） |
| `{{version_clause}}` | 完整版本发布子句（省略版本时自动清理多余标点） |
| `{{number}}` | Issue 或 PR 编号 |
| `{{repo}}` | 仓库标识（`owner/repo`） |
| `{{title}}` | Issue 或 PR 标题 |
| `{{root_cause}}` | 技术根因说明（Bug 模板） |
| `{{fix_summary}}` | 修复方案摘要（Bug 模板） |
| `{{implementation}}` | 实现方式说明（Feature 模板） |
| `{{unverified_note}}` | 未实测项或限制说明（可选） |

### 目标版本填写规则

| 填写内容 | 渲染效果 |
| :--- | :--- |
| *留空* | 输出「下个版本」/ `the next version` |
| `v1.2.0`（任意具体版本） | 按中英文空格规范输出该版本号 |
| `-` 或 `none` | 干净省略版本发布与升级提示子句 |

> 弹窗直接回复时若正文中仍残留未填写的占位符（如 `{{root_cause}}`、`<commit>` 或 `（请简述…）`），会自动拦截发送。

---

## 安全边界与本地状态

- **不可信输入隔离**：Issue/PR 正文、评论、评审记录与仓库贡献指南均被严格视作不可信参考材料，无法篡改工作目录、授权边界或阶段流转。
- **图片代理白名单**：`/image` 代理仅放行 HTTPS GitHub 图片域名及 GitHub 官方附件 S3 重定向桶，仅允许常见光栅图片 MIME 类型，限制单图不超过 5 MB，杜绝 SSRF 与 SVG 脚本风险。
- **跨端并发锁与检查点**：三端共享带文件锁的原子状态更新，同一条目在任意一端执行写入或推送时，其余端自动互斥拦截，防止重复合并、重复评论或重复提交。
- **状态文件位置**：默认保存在 `~/.config/patchpier/state.v2.json`（可通过环境变量 `PATCHPIER_STATE_PATH` 指定）。仓库配置、远端搜索记忆与回复风格三端共享；任务记录按平台、主机、账号与条目严格隔离。

---

## 目录结构与开发命令

```text
patchpier/
├── packages/
│   ├── core/                # 共享核心：GitHub/Git 适配、状态存储、权限门禁、提示词与回复风格
│   └── ui/                  # 共享面板 UI 与样式表（panel.mjs、styles.css）
├── plugins/
│   ├── antigravity/         # Antigravity 独立插件（plugin.json、sidecars/patchpier/、skills/patchpier/）
│   ├── dsh/                 # DeepSeek Harness 独立插件（src/ + bundle/，包名 dsh-patchpier）
│   └── codex/               # Codex Desktop 独立插件（双清单、src/、dist/、skills/patchpier/）
├── scripts/
│   ├── build-antigravity.mjs # 构建 Antigravity Sidecar 与前端面板
│   ├── build-dsh.mjs         # 构建 DeepSeek Harness 宿主与客户端产物
│   └── build-codex.mjs       # 构建 Codex MCP 服务与内联 panel.html
└── tests/
    ├── core.test.mjs        # 核心逻辑、安全边界、状态锁、提示词与 DSH 产物测试
    ├── codex-mcp.test.mjs   # Codex MCP stdio、工具可见性与宿主消息能力测试
    └── fixture.mjs          # 离线 Git 与模拟 gh 测试夹具
```

```bash
npm run build:agy     # 构建 Antigravity 插件
npm run build:dsh     # 构建 DeepSeek Harness 插件
npm run build:codex   # 构建 Codex Desktop 插件
npm run build         # 构建全部三端插件
npm test              # 运行离线单元与集成测试
npm run verify        # 全量构建并运行所有测试
```
