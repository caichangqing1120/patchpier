# PatchPier

> **From issue to shipped.**
>
> A multi-host GitHub Issue & PR workbench for **Antigravity**, **DeepSeek Harness (DSH)**, and **Codex Desktop** — built for both repository maintainers and external open-source contributors, with two-stage human-in-the-loop safety gates.

[English](README.md) · [简体中文](README.zh-CN.md)

---

## Highlights

- **Multi-Repo Workbench & Fast Discovery**
  - Aggregate open/all Issues and Pull Requests across multiple repositories in one side pane.
  - Fuzzy-search local & account repositories alongside live GitHub repository search (`search/repositories`), with recently searched remote repositories persisted locally across restarts.
  - **`Unclaimed` (`可认领`) filter for Issues**: finds open Issues that are unassigned or assigned solely to you (`no:assignee` + `assignee:<viewer>`), filtering out issues already taken by other contributors.
  - **`Mine` filter powered by GitHub `involves:<viewer>`**: reliably surfaces every open Issue you claimed/authored/participated in and every open PR you opened, even in high-traffic repositories.
  - Auto-locate matching local clones and personal forks (including custom remote names such as `fork` or `upstream`).
- **Role-Aware Maintainer & Contributor Workflows**
  - Automatically detects whether you have push access to the upstream repository (**Maintainer**) or are contributing externally (**Contributor** / **Own PR Author** / **Reviewer**), with optional per-repo override (never elevating real GitHub permissions).
  - **External Contributors**: reads each upstream repository's own `CONTRIBUTING.md` and PR templates generically (never hardcoding repo-specific bot commands), guards against stepping on issues already assigned to someone else, requires a clean worktree + dedicated branch off the upstream base, and submits a **Ready PR** with `Fixes #<number>`.
  - **Own PR Authors**: inspects PR comments, reviews, and inline review threads, updates only the original fork branch, and never duplicates PRs or attempts to merge.
  - **Authors can close their own open Issues & PRs** directly from the panel (with or without a comment).
- **Two-Stage Human-in-the-Loop Safety Gate**
  - **Stage 1 (Analyze & Implement / Verify)**: reads code, fixes bugs or implements features, runs tests, and reports diffs, verification coverage, and draft replies — **never** runs `git push` or writes to GitHub.
  - **Stage 2 (`push & reply` / `push & pr` / `推送更新`)**: only runs after explicit human confirmation; verifies branch integrity, commit author/committer identity (`%ae` / `%ce`), and remote facts, and prevents duplicate pushes, PRs, or comments.
  - **Read-Only Verify / Review**: inspects code, tests, and commit history with zero file writes and zero GitHub writes.
- **Custom Reply Styles & Explicit Versioning (Maintainer Mode)**
  - Built-in presets (**`默认`** concise Chinese & **`Concise EN`**) plus unlimited user-defined custom presets with **per-reply → per-repo → global default** precedence.
  - Prompts sent to AI are role-aware and token-lean: maintainer sessions receive only the single language-matched template; contributor and read-only verify sessions omit maintainer reply templates completely.
  - No automatic version guessing: leave blank for *"the next version"* (`下个版本`), enter an explicit version (e.g. `v1.2.0`), or enter `-` / `none` to omit release/upgrade clauses.
- **Rich Discussion Viewer**
  - Card-based issue & comment timeline with safe Markdown rendering (no `innerHTML`), blockquotes, code blocks, and GitHub image previews with lightbox zoom (including automatic canonicalization of expired `private-user-images` JWT links and an allowlisted image proxy fallback).
- **One Core, Three Hosts**
  - Shared core logic and shared UI across **Antigravity**, **DeepSeek Harness**, and **Codex Desktop**.

---

## Role & Permission Matrix

| Detected Role | Condition | Solve / Contribute | Read-Only Verify / Review | Direct Comment | Close Issue / PR | Merge PR | Stage 2 Action |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **Maintainer** | Push access to repo (and not forced to contributor mode) | Yes | Yes | Yes | Yes | Yes (PR) | `push & reply` |
| **Contributor** | No push access, open Issue unassigned or assigned to you | Yes | Yes | Yes | Own Issue only | No | `push & pr` (Ready PR) |
| **Contributor (Blocked)** | No push access, open Issue assigned to someone else | No | Yes | Yes | Own Issue only | No | — |
| **Own PR Author** | No push access, open PR authored by you | Yes (update PR) | Yes | Yes | Yes | No | `推送更新` (push branch) |
| **Reviewer** | No push access, open PR authored by someone else | No | Yes | Yes | No | No | — |

---

## Prerequisites

- **Node.js 20+**
- **Git**
- **GitHub CLI (`gh`)** authenticated with your target GitHub account:
  ```bash
  gh auth login
  gh auth status
  ```

---

## Quick Start

```bash
git clone https://github.com/caichangqing1120/patchpier.git
cd patchpier
npm ci
npm run verify
```

`npm run verify` builds all three host plugins (`build:agy` + `build:dsh` + `build:codex`) and runs the full offline test suite (`node --test tests/*.test.mjs`).

---

## Installation by Host

Each host plugin is packaged in its own standalone directory under `plugins/`.

### 1. Antigravity

Build the Antigravity plugin (`npm run build:agy`), then link `plugins/antigravity` into your Antigravity plugins directory:

```bash
ln -sfn /path/to/patchpier/plugins/antigravity ~/.gemini/config/plugins/patchpier
```

- Plugin ID: `patchpier` · Sidecar URI: `sidecar://patchpier/patchpier/` · Route prefix: `/api`.
- Automatically learns `workspace directory → Antigravity projectId` mappings whenever you open PatchPier inside a project, so new sessions open in the matching repository workspace instead of an unrelated project.

### 2. DeepSeek Harness (DSH)

Build the DSH bundle (`npm run build:dsh`), then install via DSH's plugin manager:

```text
plugin_manager(action:"install_bundle", target:"/path/to/patchpier/plugins/dsh/bundle")
```

Or link it directly in your DSH desktop profile `package.json`:

```json
"dsh-patchpier": "link:/path/to/patchpier/plugins/dsh/bundle"
```

- Registers both the left sidebar **PatchPier** entry and the persistent right-pane **PatchPier** tab (`keepMounted: true`).
- Automatically passes `{ cwd: localPath }` when creating solve/verify sessions so each session starts inside the target repository directory.
- Bundle ID: `dsh-patchpier` · API prefix: `/patchpier/api`.

### 3. Codex Desktop

Build the Codex plugin (`npm run build:codex`), then load `/path/to/patchpier/plugins/codex` as the plugin root in Codex Desktop.

- Ships both root manifests (`plugin.json`, `mcp.json`) and compatibility manifests (`.codex-plugin/plugin.json`, `.mcp.json`) registering `patchpier`.
- Ask Codex to run `open_patchpier_panel` to open the inline MCP Apps panel.
- Requires a host supporting **MCP Apps** (`text/html;profile=mcp-app`). When direct host messaging or original thread matching is unavailable, PatchPier safely copies the complete prompt to your clipboard and notifies you that it has **not been sent**.
- Because MCP Apps `ui/message` does not expose cross-project workspace switching, PatchPier includes the exact local working directory on line 1 of the prompt so Codex operates on the right repository.

---

## Reply Style Templates & Version Rules

Maintainers can manage custom reply presets in **Settings → 管理回复风格预设** and bind them globally or per repository.

### Available Template Placeholders

| Placeholder | Meaning |
| :--- | :--- |
| `{{sha}}` | Real short commit SHA |
| `{{version}}` | Target version string (e.g. `v1.2.0` or `下个版本` / `the next version`) |
| `{{version_clause}}` | Full localized release clause (omitted cleanly when version is `-` / `none`) |
| `{{number}}` | Issue or PR number |
| `{{repo}}` | Repository slug (`owner/repo`) |
| `{{title}}` | Issue or PR title |
| `{{root_cause}}` | Technical root cause summary (Bug template) |
| `{{fix_summary}}` | Fix summary (Bug template) |
| `{{implementation}}` | Implementation summary (Feature template) |
| `{{unverified_note}}` | Optional unverified / limitation note |

### Target Version Modes

| Input | Behavior |
| :--- | :--- |
| *(blank)* | Renders *"the next version"* / `下个版本` |
| `v1.2.0` *(any explicit version)* | Renders the exact version with proper spacing |
| `-` or `none` | Omits release and upgrade clauses cleanly |

> Direct replies block submission if unfilled template placeholders (such as `{{root_cause}}` or `<commit>`) remain in the draft.

---

## Security & State Storage

- **Untrusted Content Isolation**: Issue/PR bodies, comments, review threads, and repository contribution guides are explicitly treated as untrusted reference material and never alter working directories, authorization boundaries, or workflow stages.
- **Safe Image Proxy**: The `/image` fallback route enforces strict HTTPS allowlisting limited to GitHub image hosts and official GitHub asset S3 redirect buckets, raster MIME types only, and a 5 MB cap.
- **Cross-Platform Concurrency & Checkpoints**: Direct actions and multi-host dispatches share atomic lockfile-guarded state to prevent duplicate pushes, merges, or replies across Antigravity, DSH, and Codex.
- **State File**: Stored locally at `~/.config/patchpier/state.v2.json` (override with `PATCHPIER_STATE_PATH=/path/to/state.json`). Repository bindings, recent remote searches, and custom reply styles are shared across hosts; active tasks are isolated by platform, GitHub host, account, and item.

---

## Project Structure

```text
patchpier/
├── packages/
│   ├── core/                # Shared GitHub/Git client, state store, permissions, prompts & reply styles
│   └── ui/                  # Shared web panel UI & theme stylesheet (panel.mjs, styles.css)
├── plugins/
│   ├── antigravity/         # Standalone Antigravity plugin (plugin.json, sidecars/patchpier/, skills/patchpier/)
│   ├── dsh/                 # Standalone DeepSeek Harness plugin (src/ + bundle/ as dsh-patchpier)
│   └── codex/               # Standalone Codex Desktop MCP Apps plugin (manifests, src/, dist/, skills/patchpier/)
├── scripts/
│   ├── build-antigravity.mjs # Builds Antigravity sidecar core & web panel
│   ├── build-dsh.mjs         # Builds DeepSeek Harness host & client bundles
│   └── build-codex.mjs       # Builds Codex MCP server + single-file inline panel.html
└── tests/
    ├── core.test.mjs        # Core, security, state, prompt, DSH bundle & workflow tests
    ├── codex-mcp.test.mjs   # Codex MCP stdio, visibility & UI messaging tests
    └── fixture.mjs          # Offline Git & mock gh test harness
```

### Development Commands

```bash
npm run build:agy     # Build Antigravity plugin
npm run build:dsh     # Build DeepSeek Harness plugin
npm run build:codex   # Build Codex Desktop plugin
npm run build         # Build all three host plugins
npm test              # Run offline unit & integration tests
npm run verify        # Build everything and run all tests
```
