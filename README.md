# PatchPier

**English** · [简体中文](README.zh-CN.md)　|　[Install](#install) · [First steps](#first-steps) · [Troubleshooting](#troubleshooting)

Work on GitHub issues and pull requests across repositories from a single panel in **Codex Desktop, Antigravity, or DeepSeek Harness**. Ask your coding agent to investigate a report or make a fix. Review the diff and test results before you decide whether to push.

Maintainers can follow up with the person who reported a bug. Contributors can open a PR from their fork and address review comments on the same branch.

| Review an issue fix | Follow a pull request |
| --- | --- |
| [![Issues from three repositories with a local fix ready for review](docs/screenshots/issues.png)](docs/screenshots/issues.png) | [![Pull requests with review decisions and a button to check remote status](docs/screenshots/pull-requests.png)](docs/screenshots/pull-requests.png) |

These screenshots show the running panel with sample repositories, accounts, and discussions. Click an image to enlarge it. The panel uses Chinese labels, included alongside the instructions here.

## Install

Install [Node.js 20 or later](https://nodejs.org/), [Git](https://git-scm.com/), and the [GitHub CLI](https://cli.github.com/). PatchPier uses the active `gh` account. Run `gh auth login` if you haven't signed in yet.

```bash
gh auth status
git clone https://github.com/caichangqing1120/patchpier.git
cd patchpier
npm ci
```

Choose the app you use. Run the commands from the repository root on macOS or Linux.

### Codex Desktop

Check that `codex plugin --help` works. For a first install, use the [sample marketplace file](docs/codex-marketplace.json) to register this checkout as a local plugin marketplace.

```bash
npm run build:codex
mkdir -p .agents/plugins
cp -n docs/codex-marketplace.json .agents/plugins/marketplace.json
codex plugin marketplace add "$PWD"
codex plugin add patchpier@patchpier-local
codex mcp get patchpier --json
```

Look for `"enabled": true` in the output. The plugin details page shows installation information. Codex Desktop provides [two ways to open the panel](https://developers.openai.com/plugins/build/extensions).

- **Alongside a conversation** — Start a new chat and select **PatchPier** from the **+** menu in the right panel. You can also type “Open the PatchPier panel” and expand the result if it appears inline.
- **In a full window** — Open **PatchPier** from the Codex sidebar to browse your repositories.

`cp -n` keeps an existing marketplace file intact. If you already maintain a marketplace, add the `patchpier` entry to its `plugins` array, adjust `./plugins/codex` relative to the marketplace root, and substitute your marketplace name for `patchpier-local`. To update, rebuild and repeat the `codex plugin add` command for that marketplace.

### Antigravity

```bash
npm run build:agy
mkdir -p "$HOME/.gemini/config/plugins"
ln -s "$PWD/plugins/antigravity" "$HOME/.gemini/config/plugins/patchpier"
```

Open PatchPier from the project you want to work on. The panel remembers the association between the workspace and the project for future sessions. Its sidecar URI is `sidecar://patchpier/patchpier/`.

### DeepSeek Harness

Run `npm run build:dsh`, then `pwd`. Replace `/path/to/patchpier` with that absolute path and use the DSH plugin manager to install the bundle.

```text
plugin_manager(action:"install_bundle", target:"/path/to/patchpier/plugins/dsh/bundle")
```

Alternatively, add `"dsh-patchpier": "link:/path/to/patchpier/plugins/dsh/bundle"` to the dependencies in your desktop profile's `package.json`. Open **PatchPier** from the left sidebar. Use **停靠右侧栏** to dock it next to your session.

## First steps

1. **Select a repository.** Click **选择仓库**, check a repository, then click **应用选择**. You can also paste `owner/repo` or a GitHub repository URL and press Enter. Start with one repository to keep the first load small.
2. **Choose the checkout.** Open the gear menu and check the target repository (**目标仓库**). Click **自动查找** to find local clones. Select the one you intend to change or enter its absolute path. Click **保存配置** to save.
3. **Read the report.** Click an issue title and expand **查看原文与讨论**. Return to the card and choose **核查** to investigate, **解决** to start a fix, or **参与贡献** to contribute to another project.

| Bind a local checkout | Read the discussion and draft a reply |
| --- | --- |
| [![Repository settings with checkout path and target release](docs/screenshots/repository.png)](docs/screenshots/repository.png) | [![Issue discussion and an edited reply with comment only selected](docs/screenshots/reply.png)](docs/screenshots/reply.png) |

### Walk through a fix

In the screenshots, the author of `notes #128` can see images in an exported Markdown file. Their colleague opens the same file and sees blank spaces. The report includes a link to a file on the author's computer.

Choose **解决** to have the agent investigate the export code, make changes locally, and add tests. When the card says **待审阅** (ready for review), it shows the branch `fix/export-images` and two changed files. Check that the diff uses relative links. Move the exported folder and open the file again to verify the images still load.

**推送并回复** authorizes the original agent session to commit, push, and follow up on GitHub. To ask for a sample file instead, open **回复 / 关闭**, keep **仅发表评论** (comment only) selected, and confirm your message. A direct reply posts to GitHub immediately after confirmation and leaves local changes untouched.

### Choose an action

| Task | Start here | After reviewing the changes |
| --- | --- | --- |
| Fix an issue in a repository you maintain | **解决** | **推送并回复** to push and reply |
| Contribute to another project | Check its contribution and assignment rules, then choose **参与贡献** | **推送并提 PR** to open a ready-for-review PR from your fork |
| Address feedback on your PR | Choose **更新 PR** on the PR card | **推送更新** to update the existing branch and PR |
| Investigate an issue or review someone else's PR | **核查** or **审阅** | Read the findings without pushing |

PatchPier checks the active account's permissions on the upstream repository. Choosing maintainer mode cannot grant extra GitHub permissions. Contributors can close their own issues and PRs. Maintainers can choose **Squash 合并后评论** to squash-merge and comment. Check the repository, item number, and action before confirming.

## Find work and check progress

- **可认领** shows open issues with no assignee or only you assigned. Check the discussion and `CONTRIBUTING.md` for claims first. Click **加载更多可认领 Issue** to request another page.
- **我的** uses GitHub's `involves:` search for open issues and PRs you authored, were assigned to, commented on, or were mentioned in.
- **Search** filters the loaded items by number, title, author, assignee, or label. Switch to **全部** to include closed items.
- **核查远端** checks a single task. While the panel is open and visible, automatic checks for submitted PRs run at most once every two minutes. Check the remote state after an interruption before retrying a submission.

## Reply templates

Open the gear menu and choose **管理回复风格预设** to copy and edit the built-in Chinese or `Concise EN` preset. A selection for one reply takes precedence over the repository setting, which overrides the global default.

Leave the target version blank to say “the next version.” Enter a version like `v1.8.1` to name a planned release, or `-` or `none` to omit the release and upgrade text. The field controls wording only.

<details>
<summary>Template variables</summary>

| Content | Variables |
| --- | --- |
| Repository, item number, title | `{{repo}}`, `{{number}}`, `{{title}}` |
| Short commit ID, version, release clause | `{{sha}}`, `{{version}}`, `{{version_clause}}` |
| Cause, fix, feature description | `{{root_cause}}`, `{{fix_summary}}`, `{{implementation}}` |
| Verification gaps | `{{unverified_note}}` |

Check the actual commit ID and test results before sending. The direct reply form blocks messages containing unfilled placeholders.

</details>

## Troubleshooting

**Codex lists the plugin, but the panel won't open.**

Run `codex mcp get patchpier --json`. Check that `cwd` contains `dist/server.mjs` and `dist/panel.html` and that the desktop app can find `node`, `git`, and `gh`. Older marketplaces may still reference `packages/codex-plugin`. Update that path to `plugins/codex`, rebuild, reinstall, and start a new conversation. If `open_patchpier_panel` is still missing, save your work and restart Codex Desktop.

**The panel says 尚未发送 (not sent).**

If Codex cannot send a message or confirm the original session, the panel provides the full prompt for you to copy. Check the working directory and paste it into the intended session. For a push, return to the session that made the changes.

**Some search results are missing.**

GitHub Search returns up to 1,000 results per query. Rate limits can also cause partial results. Narrow the repository selection and wait for the cooldown before refreshing. For a `403 Forbidden` response, check the active account with `gh auth status` and verify its repository access.

**Where does PatchPier store my settings?**

The default file is `~/.config/patchpier/state.v2.json`. All three apps share repository settings and reply presets. Tasks are scoped by app, GitHub host, account, and item. If the new location has no state yet, PatchPier imports the previous state from `~/.config/github-issue-pilot/`. Existing PatchPier state takes precedence.

Set `PATCHPIER_STATE_PATH=/path/to/state.json` to store the versioned file at `/path/to/state.v2.json`. The legacy `GITHUB_ISSUES_STATE_PATH` variable still works when `PATCHPIER_STATE_PATH` is unset.

## Development

[packages/core](packages/core/) handles Git and GitHub operations. [packages/ui](packages/ui/) contains the shared panel. Each app has its own adapter under [plugins](plugins/). Rebuild the affected plugin after editing its source.

```bash
npm run build     # Build all three plugins
npm test          # Run offline tests after building
npm run verify    # Build all three plugins and run the offline suite
```
