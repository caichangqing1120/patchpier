// packages/core/github.mjs
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { promisify } from "node:util";
var execFileAsync = promisify(execFile);
var GH_TIMEOUT_MS = 25e3;
var GIT_TIMEOUT_MS = 1e4;
var MAX_BUFFER = 8 * 1024 * 1024;
var cachedViewer = null;
var cachedViewerAt = 0;
var VIEWER_TTL_MS = 5 * 60 * 1e3;
var cachedAccountRepos = null;
var cachedAccountReposAt = 0;
var ACCOUNT_REPOS_TTL_MS = 3 * 60 * 1e3;
function normalizeRepoSlug(input) {
  const raw = String(input || "").trim();
  if (!raw) return "";
  const urlMatch = raw.match(/(?:github\.com[:/])([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:\/.*)?$/i);
  if (urlMatch) {
    return `${urlMatch[1]}/${urlMatch[2]}`;
  }
  const slugMatch = raw.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (slugMatch) {
    return `${slugMatch[1]}/${slugMatch[2]}`;
  }
  return "";
}
function isValidRepoSlug(repo) {
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(String(repo || ""));
}
async function runCmd(bin, args, { cwd, timeout = GH_TIMEOUT_MS, input } = {}) {
  try {
    const child = execFileAsync(bin, args, {
      cwd,
      timeout,
      maxBuffer: MAX_BUFFER,
      env: {
        ...process.env,
        GH_PROMPT_DISABLED: "1",
        GH_NO_UPDATE_NOTIFIER: "1",
        NO_COLOR: "1"
      }
    });
    if (input !== void 0 && child.child?.stdin) {
      child.child.stdin.write(input);
      child.child.stdin.end();
    }
    const { stdout } = await child;
    return stdout;
  } catch (err) {
    const stderr = String(err?.stderr || "").trim();
    const stdout = String(err?.stdout || "").trim();
    const detail = stderr || stdout || err?.message || "command failed";
    throw new Error(`${bin} ${args[0] || ""} failed: ${detail.split("\n")[0]}`);
  }
}
async function runGhJson(args, opts = {}) {
  const out = await runCmd("gh", args, opts);
  const trimmed = out.trim();
  if (!trimmed) return null;
  return JSON.parse(trimmed);
}
async function getViewerLogin(force = false) {
  const now = Date.now();
  if (!force && cachedViewer && now - cachedViewerAt < VIEWER_TTL_MS) {
    return cachedViewer;
  }
  try {
    const out = await runCmd("gh", ["api", "user", "--jq", ".login"]);
    const login = out.trim();
    if (login) {
      cachedViewer = login;
      cachedViewerAt = now;
      return login;
    }
  } catch {
  }
  return cachedViewer || "";
}
async function checkGhAuth() {
  try {
    const login = await getViewerLogin(true);
    return { ok: Boolean(login), login };
  } catch (err) {
    return { ok: false, login: "", error: err.message };
  }
}
async function listUserRepos({ force = false } = {}) {
  const now = Date.now();
  if (!force && Array.isArray(cachedAccountRepos) && now - cachedAccountReposAt < ACCOUNT_REPOS_TTL_MS) {
    return cachedAccountRepos;
  }
  try {
    const raw = await runGhJson([
      "api",
      "user/repos?affiliation=owner,collaborator,organization_member&sort=pushed&per_page=100"
    ]);
    const list = (Array.isArray(raw) ? raw : []).map((r) => ({
      repo: normalizeRepoSlug(r?.full_name || ""),
      private: Boolean(r?.private),
      fork: Boolean(r?.fork),
      openIssuesCount: Number(r?.open_issues_count || 0),
      pushedAt: String(r?.pushed_at || r?.updated_at || "")
    })).filter((r) => isValidRepoSlug(r.repo));
    cachedAccountRepos = list;
    cachedAccountReposAt = now;
    return list;
  } catch {
    return Array.isArray(cachedAccountRepos) ? cachedAccountRepos : [];
  }
}
async function detectRepoFromPath(dirPath) {
  const clean = String(dirPath || "").trim().replace(/^file:\/\//, "");
  const decoded = clean ? decodeURIComponent(clean) : "";
  if (!decoded || !existsSync(decoded)) return null;
  try {
    const topLevel = (await runCmd("git", ["rev-parse", "--show-toplevel"], { cwd: decoded, timeout: GIT_TIMEOUT_MS })).trim();
    const remoteUrl = (await runCmd("git", ["remote", "get-url", "origin"], { cwd: topLevel, timeout: GIT_TIMEOUT_MS })).trim();
    const repo = normalizeRepoSlug(remoteUrl);
    if (!repo) return null;
    return { repo, localPath: topLevel, remoteUrl };
  } catch {
    return null;
  }
}
function bumpPatchVersion(tag) {
  const raw = String(tag || "").trim();
  const m = raw.match(/^(v?)(\d+)\.(\d+)\.(\d+)(.*)$/);
  if (!m) return "";
  const [, prefix, major, minor, patch] = m;
  return `${prefix}${major}.${minor}.${Number(patch) + 1}`;
}
async function inspectLocalRepoGit(localPath) {
  if (!localPath || !existsSync(localPath)) {
    return { available: false, branch: "", shortSha: "", latestTag: "", nextVersion: "", dirty: false };
  }
  try {
    const [branchRaw, shaRaw, statusRaw, tagRaw] = await Promise.all([
      runCmd("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: localPath, timeout: GIT_TIMEOUT_MS }).catch(() => ""),
      runCmd("git", ["rev-parse", "--short=8", "HEAD"], { cwd: localPath, timeout: GIT_TIMEOUT_MS }).catch(() => ""),
      runCmd("git", ["status", "--porcelain"], { cwd: localPath, timeout: GIT_TIMEOUT_MS }).catch(() => ""),
      runCmd("git", ["describe", "--tags", "--abbrev=0"], { cwd: localPath, timeout: GIT_TIMEOUT_MS }).catch(() => "")
    ]);
    const latestTag = tagRaw.trim();
    return {
      available: true,
      branch: branchRaw.trim(),
      shortSha: shaRaw.trim(),
      latestTag,
      nextVersion: bumpPatchVersion(latestTag),
      dirty: statusRaw.trim().length > 0
    };
  } catch {
    return { available: false, branch: "", shortSha: "", latestTag: "", nextVersion: "", dirty: false };
  }
}
async function findRelatedCommits(localPath, number) {
  const num = Number(number);
  if (!localPath || !existsSync(localPath) || !Number.isInteger(num) || num <= 0) {
    return [];
  }
  try {
    const out = await runCmd(
      "git",
      ["log", "-n", "5", "--extended-regexp", `--grep=#${num}([^0-9]|$)`, "--format=%h%x1f%s%x1f%cs"],
      { cwd: localPath, timeout: GIT_TIMEOUT_MS }
    );
    return out.split("\n").map((line) => line.trim()).filter(Boolean).map((line) => {
      const [sha = "", subject = "", date = ""] = line.split("");
      return { sha: sha.trim(), subject: subject.trim(), date: date.trim() };
    }).filter((c) => c.sha);
  } catch {
    return [];
  }
}
function normalizeLabel(label) {
  return {
    name: String(label?.name || ""),
    color: String(label?.color || "6b7280").replace(/^#/, "")
  };
}
function normalizeUser(user) {
  if (!user || !user.login) return null;
  return {
    login: String(user.login),
    avatarUrl: String(user.avatar_url || user.avatarUrl || "")
  };
}
function mapIssueItem(raw, repo = "") {
  return {
    repo,
    kind: "issue",
    number: Number(raw.number),
    title: String(raw.title || ""),
    state: String(raw.state || "open").toLowerCase(),
    stateReason: raw.state_reason || null,
    draft: false,
    merged: false,
    url: String(raw.html_url || ""),
    author: normalizeUser(raw.user) || { login: "unknown", avatarUrl: "" },
    assignees: Array.isArray(raw.assignees) ? raw.assignees.map(normalizeUser).filter(Boolean) : [],
    labels: Array.isArray(raw.labels) ? raw.labels.map(normalizeLabel) : [],
    commentsCount: Number(raw.comments || 0),
    createdAt: String(raw.created_at || ""),
    updatedAt: String(raw.updated_at || ""),
    bodyPreview: String(raw.body || "").slice(0, 400)
  };
}
function mapPrItem(raw, repo = "") {
  const merged = Boolean(raw.merged_at || raw.pull_request?.merged_at);
  return {
    repo,
    kind: "pr",
    number: Number(raw.number),
    title: String(raw.title || ""),
    state: merged ? "merged" : String(raw.state || "open").toLowerCase(),
    stateReason: null,
    draft: Boolean(raw.draft),
    merged,
    url: String(raw.html_url || ""),
    author: normalizeUser(raw.user) || { login: "unknown", avatarUrl: "" },
    assignees: Array.isArray(raw.assignees) ? raw.assignees.map(normalizeUser).filter(Boolean) : [],
    labels: Array.isArray(raw.labels) ? raw.labels.map(normalizeLabel) : [],
    commentsCount: Number(raw.comments || 0),
    createdAt: String(raw.created_at || ""),
    updatedAt: String(raw.updated_at || ""),
    headRef: String(raw.head?.ref || ""),
    baseRef: String(raw.base?.ref || ""),
    bodyPreview: String(raw.body || "").slice(0, 400)
  };
}
async function listRepoItems({ repo, kind = "issue", filter = "open", perPage = 40, search = "" }) {
  const slug = normalizeRepoSlug(repo);
  if (!isValidRepoSlug(slug)) {
    throw new Error(`Invalid GitHub repository: ${repo}`);
  }
  const viewer = await getViewerLogin();
  const stateParam = filter === "all" ? "all" : "open";
  const limit = Math.max(10, Math.min(100, Number(perPage) || 40));
  let items = [];
  if (kind === "pr") {
    const raw = await runGhJson([
      "api",
      `repos/${slug}/pulls?state=${stateParam}&sort=updated&direction=desc&per_page=${limit}`
    ]);
    items = (Array.isArray(raw) ? raw : []).map((entry) => mapPrItem(entry, slug));
  } else {
    const fetchCount = Math.min(100, limit + 25);
    const raw = await runGhJson([
      "api",
      `repos/${slug}/issues?state=${stateParam}&sort=updated&direction=desc&per_page=${fetchCount}`
    ]);
    items = (Array.isArray(raw) ? raw : []).filter((entry) => !entry.pull_request).slice(0, limit).map((entry) => mapIssueItem(entry, slug));
  }
  if (filter === "mine" && viewer) {
    const me = viewer.toLowerCase();
    items = items.filter(
      (item) => item.author.login.toLowerCase() === me || item.assignees.some((a) => a.login.toLowerCase() === me)
    );
  }
  const needle = String(search || "").trim().toLowerCase();
  if (needle) {
    items = items.filter((item) => {
      const numStr = `#${item.number}`;
      return numStr.includes(needle) || String(item.number) === needle || item.repo.toLowerCase().includes(needle) || item.title.toLowerCase().includes(needle) || item.author.login.toLowerCase().includes(needle) || item.labels.some((l) => l.name.toLowerCase().includes(needle));
    });
  }
  return { repo: slug, kind, filter, viewer, items };
}
async function listMultiRepoItems({ repos = [], kind = "issue", filter = "open", perPage = 40, search = "" }) {
  const uniqueRepos = [...new Set((Array.isArray(repos) ? repos : [repos]).map(normalizeRepoSlug).filter(isValidRepoSlug))];
  const viewer = await getViewerLogin();
  if (uniqueRepos.length === 0) {
    return { repos: [], kind, filter, viewer, items: [], errors: [] };
  }
  const perRepoLimit = uniqueRepos.length === 1 ? perPage : Math.max(15, Math.min(40, Math.ceil((Number(perPage) || 40) / Math.min(uniqueRepos.length, 3)) + 10));
  const settled = await Promise.allSettled(
    uniqueRepos.map((repo) => listRepoItems({ repo, kind, filter, perPage: perRepoLimit, search }))
  );
  const items = [];
  const errors = [];
  for (let i = 0; i < settled.length; i++) {
    const r = settled[i];
    if (r.status === "fulfilled") {
      items.push(...r.value.items || []);
    } else {
      errors.push({ repo: uniqueRepos[i], error: r.reason?.message || String(r.reason || "fetch failed") });
    }
  }
  items.sort((a, b) => {
    const ta = Date.parse(a.updatedAt || a.createdAt || "") || 0;
    const tb = Date.parse(b.updatedAt || b.createdAt || "") || 0;
    return tb - ta;
  });
  return { repos: uniqueRepos, kind, filter, viewer, items, errors };
}
async function getItemDetail({ repo, kind = "issue", number }) {
  const slug = normalizeRepoSlug(repo);
  const num = Number(number);
  if (!isValidRepoSlug(slug) || !Number.isInteger(num) || num <= 0) {
    throw new Error(`Invalid item reference: ${repo}#${number}`);
  }
  if (kind === "pr") {
    const [prRaw, commentsRaw2, filesRaw] = await Promise.all([
      runGhJson(["api", `repos/${slug}/pulls/${num}`]),
      runGhJson(["api", `repos/${slug}/issues/${num}/comments?per_page=30`]).catch(() => []),
      runGhJson(["api", `repos/${slug}/pulls/${num}/files?per_page=50`]).catch(() => [])
    ]);
    const item2 = mapPrItem(prRaw, slug);
    return {
      ...item2,
      body: String(prRaw?.body || ""),
      additions: Number(prRaw?.additions || 0),
      deletions: Number(prRaw?.deletions || 0),
      changedFiles: Number(prRaw?.changed_files || 0),
      mergeableState: String(prRaw?.mergeable_state || ""),
      files: (Array.isArray(filesRaw) ? filesRaw : []).map((f) => ({
        filename: String(f.filename || ""),
        status: String(f.status || ""),
        additions: Number(f.additions || 0),
        deletions: Number(f.deletions || 0)
      })),
      comments: (Array.isArray(commentsRaw2) ? commentsRaw2 : []).map((c) => ({
        id: c.id,
        author: c.user?.login || "unknown",
        createdAt: c.created_at || "",
        body: String(c.body || "")
      }))
    };
  }
  const [issueRaw, commentsRaw] = await Promise.all([
    runGhJson(["api", `repos/${slug}/issues/${num}`]),
    runGhJson(["api", `repos/${slug}/issues/${num}/comments?per_page=30`]).catch(() => [])
  ]);
  const item = mapIssueItem(issueRaw, slug);
  return {
    ...item,
    body: String(issueRaw?.body || ""),
    comments: (Array.isArray(commentsRaw) ? commentsRaw : []).map((c) => ({
      id: c.id,
      author: c.user?.login || "unknown",
      createdAt: c.created_at || "",
      body: String(c.body || "")
    }))
  };
}
async function postReplyAndClose({
  repo,
  kind = "issue",
  number,
  body,
  close = true,
  mergePr = false,
  mergeMethod = "squash"
}) {
  const slug = normalizeRepoSlug(repo);
  const num = Number(number);
  const text = String(body || "").trim();
  if (!isValidRepoSlug(slug) || !Number.isInteger(num) || num <= 0) {
    throw new Error(`Invalid item reference: ${repo}#${number}`);
  }
  if (!text) {
    throw new Error("Reply body cannot be empty");
  }
  let commentResult = null;
  let actionResult = null;
  if (kind === "pr" && mergePr) {
    const methodFlag = ["merge", "squash", "rebase"].includes(mergeMethod) ? `--${mergeMethod}` : "--squash";
    await runCmd("gh", ["pr", "merge", String(num), "--repo", slug, methodFlag]);
    actionResult = { merged: true, method: mergeMethod };
  }
  commentResult = await runGhJson(
    ["api", `repos/${slug}/issues/${num}/comments`, "-X", "POST", "--input", "-"],
    { input: JSON.stringify({ body: text }) }
  );
  if (close && !(kind === "pr" && mergePr)) {
    if (kind === "pr") {
      await runCmd("gh", ["pr", "close", String(num), "--repo", slug]);
      actionResult = { closed: true };
    } else {
      await runCmd("gh", ["issue", "close", String(num), "--repo", slug, "--reason", "completed"]);
      actionResult = { closed: true, reason: "completed" };
    }
  }
  return {
    ok: true,
    repo: slug,
    kind,
    number: num,
    commentUrl: commentResult?.html_url || "",
    action: actionResult
  };
}
async function reopenItem({ repo, kind = "issue", number }) {
  const slug = normalizeRepoSlug(repo);
  const num = Number(number);
  if (!isValidRepoSlug(slug) || !Number.isInteger(num) || num <= 0) {
    throw new Error(`Invalid item reference: ${repo}#${number}`);
  }
  await runCmd("gh", [kind === "pr" ? "pr" : "issue", "reopen", String(num), "--repo", slug]);
  return { ok: true, repo: slug, kind, number: num };
}

// packages/core/motty-style.mjs
var MOTTY_STYLE_GUIDE = `\u56DE\u590D\u98CE\u683C\u4E25\u683C\u9075\u5FAA t8y2/motty \u4F5C\u8005\u89C4\u8303\uFF1A
1. \u5F00\u5934\u7B2C\u4E00\u53E5\u76F4\u5954\u7ED3\u8BBA\uFF0C\u4E0D\u5199\u5BA2\u5957\u5BD2\u6684\uFF1A
   - Bug \u4FEE\u590D\uFF1A\`\u5DF2\u5728 <short_sha> \u4E2D\u4FEE\u590D\uFF0C\u5C06\u5305\u542B\u5728 <next_version> \u4E2D\uFF0C\u672C Issue \u5C06\u5173\u95ED\u3002\`\uFF08\u82E5\u65E0\u7248\u672C\u53F7\u5219\u7701\u7565\u201C\u5C06\u5305\u542B\u5728 ... \u4E2D\uFF0C\u201D\uFF09
   - \u529F\u80FD/\u589E\u5F3A\uFF1A\`\u5DF2\u5728 <short_sha> \u4E2D\u5B9E\u73B0\uFF0C\u5C06\u5305\u542B\u5728 <next_version> \u4E2D\uFF0C\u672C Issue \u5C06\u5173\u95ED\u3002\`
   - PR \u5408\u5E76\uFF08\u82F1\u6587 PR\uFF09\uFF1A\`Thanks for the contribution! Merged in <short_sha>, will be released in the next version.\`
   - PR \u5408\u5E76\uFF08\u4E2D\u6587 PR\uFF09\uFF1A\`\u611F\u8C22\u8D21\u732E\uFF01\u5DF2\u5728 <short_sha> \u4E2D\u5408\u5E76\uFF0C\u5C06\u5305\u542B\u5728\u4E0B\u4E2A\u7248\u672C\uFF08<next_version>\uFF09\u4E2D\u3002\`
2. \u6B63\u6587\u514B\u5236\u3001\u5BA2\u89C2\u3001\u6280\u672F\u5BC6\u5EA6\u9AD8\uFF1A
   - Bug \u7528\u300C**\u6839\u56E0**\uFF1A...\u300D+\u300C**\u4FEE\u590D**\uFF1A...\u300D\u4E24\u6BB5\u8BF4\u6E05\u672C\u8D28\u4E0E\u6539\u52A8\u8303\u56F4\uFF1B
   - \u529F\u80FD\u7528\u300C**\u5B9E\u73B0\u65B9\u5F0F**\uFF1A\u300D\u5206\u70B9\u5217\u51FA\u7528\u6237\u53EF\u89C1\u5165\u53E3\u3001\u9ED8\u8BA4\u884C\u4E3A\u4E0E\u660E\u786E\u4E0D\u6539\u52A8/\u4E0D\u652F\u6301\u7684\u8FB9\u754C\uFF1B
   - \u82E5\u67D0\u5E73\u53F0\u6216\u539F\u751F GUI \u8DEF\u5F84\u5C1A\u672A\u5B9E\u6D4B\uFF0C\u5982\u5B9E\u5199\u660E\uFF08\u4F8B\u5982\u201C\u4FEE\u590D\u5DF2\u7F16\u8BD1\u5E76\u901A\u8FC7\u5355\u6D4B\uFF0C\u5C1A\u672A\u5728\u539F\u751F Windows \u7A97\u53E3\u4E2D\u590D\u9A8C\u201D\uFF09\u3002
3. \u7ED3\u5C3E\u7EDF\u4E00\u5F15\u5BFC\u5347\u7EA7\u590D\u9A8C\u4E0E\u65B0\u5EFA Issue \u5F15\u7528\uFF1A
   - \`\u8BF7\u5728 <next_version> \u53D1\u5E03\u5E76\u5347\u7EA7\u540E\u590D\u9A8C\uFF1B\u5982\u679C\u4ECD\u7136\u5B58\u5728\uFF0C\u8BF7\u65B0\u5EFA Issue \u5E76\u5F15\u7528\u672C Issue\uFF08#<number>\uFF09\u3002\``;
function inferIssueCategory(item) {
  if (item?.kind === "pr") return "pr";
  const labels = (item?.labels || []).map((l) => String(l.name || "").toLowerCase());
  const title = String(item?.title || "").toLowerCase();
  if (labels.some((l) => l.includes("bug") || l.includes("fix") || l.includes("defect")) || title.includes("[bug]") || title.includes("\u4FEE\u590D") || title.includes("\u62A5\u9519") || title.includes("\u5361\u6B7B") || title.includes("\u95EA\u9000")) {
    return "bug";
  }
  if (labels.some((l) => l.includes("question") || l.includes("help")) || title.includes("[question]")) {
    return "question";
  }
  return "feature";
}
function buildMottyReplyDraft({
  item,
  template,
  shortSha = "<commit>",
  nextVersion = "",
  rootCause = "",
  fixSummary = "",
  implementation = "",
  unverifiedNote = ""
}) {
  const num = item?.number ?? "";
  const kind = template || inferIssueCategory(item);
  const sha = shortSha || "<commit>";
  const verClause = nextVersion ? `\uFF0C\u5C06\u5305\u542B\u5728 ${nextVersion} \u4E2D` : "";
  const verifyLead = nextVersion ? `\u8BF7\u5728 ${nextVersion} \u53D1\u5E03\u5E76\u5347\u7EA7\u540E\u590D\u9A8C` : "\u8BF7\u5728\u65B0\u7248\u672C\u53D1\u5E03\u5E76\u5347\u7EA7\u540E\u590D\u9A8C";
  if (kind === "pr" || kind === "pr-en") {
    const verTail = nextVersion ? ` (${nextVersion})` : "";
    return `Thanks for the contribution! Merged in ${sha}, will be released in the next version${verTail}.`;
  }
  if (kind === "pr-zh") {
    const verTail = nextVersion ? `\uFF08${nextVersion}\uFF09` : "";
    return `\u611F\u8C22\u8D21\u732E\uFF01\u5DF2\u5728 ${sha} \u4E2D\u5408\u5E76\uFF0C\u5C06\u5305\u542B\u5728\u4E0B\u4E2A\u7248\u672C${verTail}\u4E2D\u53D1\u5E03\u3002`;
  }
  if (kind === "need-info" || kind === "question") {
    return [
      `\u6536\u5230\uFF0C${rootCause || "\u8FD9\u91CC\u9700\u8981\u5148\u533A\u5206\u5177\u4F53\u89E6\u53D1\u8DEF\u5F84\u4EE5\u4FBF\u51C6\u786E\u5B9A\u4F4D\u3002"}`,
      "",
      "\u9EBB\u70E6\u5148\u786E\u8BA4\u5E76\u8865\u5145\u4EE5\u4E0B\u4FE1\u606F\uFF1A",
      "",
      "1. \u89E6\u53D1\u65F6\u7684\u5177\u4F53\u64CD\u4F5C\u6B65\u9AA4\u4E0E\u5B8C\u6574\u62A5\u9519/\u73B0\u8C61\uFF1B",
      "2. \u5F53\u524D\u7248\u672C\u4E0E\u64CD\u4F5C\u7CFB\u7EDF/\u73AF\u5883\u4FE1\u606F\uFF1B",
      "3. \u662F\u5426\u7A33\u5B9A\u590D\u73B0\uFF0C\u4EE5\u53CA\u6700\u5C0F\u590D\u73B0\u914D\u7F6E\u6216\u65E5\u5FD7\u7247\u6BB5\u3002",
      "",
      "\u8865\u5145\u6750\u6599\u4E2D\u6D89\u53CA\u7684\u5BC6\u7801\u3001\u5BC6\u94A5\u6216\u654F\u611F\u4FE1\u606F\u8BF7\u5148\u8131\u654F\uFF0C\u4E0D\u8981\u76F4\u63A5\u53D1\u5728 Issue \u4E2D\u3002"
    ].join("\n");
  }
  if (kind === "bug") {
    const lines2 = [
      `\u5DF2\u5728 ${sha} \u4E2D\u4FEE\u590D${verClause}\uFF0C\u672C Issue \u5C06\u5173\u95ED\u3002`,
      "",
      `**\u6839\u56E0**\uFF1A${rootCause || "\uFF08\u8BF7\u7B80\u8FF0 1-2 \u53E5\u6280\u672F\u6839\u56E0\uFF09"}`,
      "",
      `**\u4FEE\u590D**\uFF1A${fixSummary || "\uFF08\u8BF7\u8BF4\u660E\u5177\u4F53\u4FEE\u590D\u65B9\u5F0F\u4E0E\u8986\u76D6\u8303\u56F4\uFF09"}${unverifiedNote ? ` ${unverifiedNote}` : ""}`,
      "",
      `${verifyLead}\uFF1B\u5982\u679C\u4ECD\u7136\u5B58\u5728\uFF0C\u8BF7\u65B0\u5EFA Issue \u5E76\u5F15\u7528\u672C Issue\uFF08#${num}\uFF09\u3002`
    ];
    return lines2.join("\n");
  }
  const lines = [
    `\u5DF2\u5728 ${sha} \u4E2D\u5B9E\u73B0${verClause}\uFF0C\u672C Issue \u5C06\u5173\u95ED\u3002`,
    "",
    "**\u5B9E\u73B0\u65B9\u5F0F**\uFF1A",
    implementation ? implementation : "- \uFF08\u7B80\u8FF0\u7528\u6237\u53EF\u89C1\u7684\u65B0\u529F\u80FD\u5165\u53E3\u3001\u4EA4\u4E92\u4E0E\u9ED8\u8BA4\u884C\u4E3A\uFF09\n- \uFF08\u8BF4\u660E\u8FB9\u754C\u6761\u4EF6\u4E0E\u4FDD\u6301\u4E0D\u53D8\u7684\u65E2\u6709\u884C\u4E3A\uFF09"
  ];
  if (unverifiedNote) {
    lines.push("", `\u9A8C\u8BC1\u8BF4\u660E\uFF1A${unverifiedNote}`);
  }
  lines.push("", `${verifyLead}\uFF1B\u5982\u4ECD\u5B58\u5728\u95EE\u9898\uFF0C\u8BF7\u65B0\u5EFA Issue \u5E76\u5F15\u7528\u672C Issue\uFF08#${num}\uFF09\u3002`);
  return lines.join("\n");
}
function formatCommentsBlock(comments) {
  if (!Array.isArray(comments) || comments.length === 0) return "\uFF08\u65E0\u8BC4\u8BBA\uFF09";
  return comments.slice(-10).map((c, idx) => {
    const body = String(c.body || "").trim().slice(0, 1500);
    return `### \u8BC4\u8BBA ${idx + 1} (@${c.author} \xB7 ${c.createdAt || ""})
${body}`;
  }).join("\n\n");
}
function buildSolvePrompt({ repo, detail, localPath = "", gitInfo = {}, targetVersion = "" }) {
  const isPr = detail.kind === "pr";
  const labels = (detail.labels || []).map((l) => l.name).join(", ") || "\u65E0";
  const versionHint = targetVersion || gitInfo.nextVersion || "";
  const body = String(detail.body || "").trim().slice(0, 6e3) || "\uFF08\u6B63\u6587\u4E3A\u7A7A\uFF09";
  const prExtra = isPr ? [
    `- \u5206\u652F\uFF1A\`${detail.headRef || "?"}\` \u2192 \`${detail.baseRef || "?"}\``,
    `- \u6539\u52A8\u89C4\u6A21\uFF1A+${detail.additions || 0} / -${detail.deletions || 0}\uFF08${detail.changedFiles || 0} \u4E2A\u6587\u4EF6\uFF09`,
    detail.files?.length ? `- \u6D89\u53CA\u6587\u4EF6\uFF1A
${detail.files.slice(0, 25).map((f) => `  - \`${f.filename}\` (${f.status}, +${f.additions}/-${f.deletions})`).join("\n")}` : ""
  ].filter(Boolean).join("\n") : "";
  const headerLine = isPr ? `\u8BF7\u5E2E\u6211\u5BA1\u9605\u5E76\u5904\u7406 GitHub PR \`${repo}#${detail.number}\`\uFF1A${detail.title}` : `\u8BF7\u5E2E\u6211\u5206\u6790\u5E76\u89E3\u51B3 GitHub Issue \`${repo}#${detail.number}\`\uFF1A${detail.title}`;
  const taskSteps = isPr ? `## \u5904\u7406\u8981\u6C42
1. \u7ED3\u5408\u4ED3\u5E93\u4EE3\u7801\u4E0E PR \u6539\u52A8\uFF0C\u68C0\u67E5\u8BBE\u8BA1\u5408\u7406\u6027\u3001\u8FB9\u754C\u6761\u4EF6\u3001\u6F5C\u5728\u56DE\u5F52\u4E0E\u6D4B\u8BD5\u8986\u76D6\uFF1B\u5982\u6709\u5FC5\u8981\u76F4\u63A5\u5728\u672C\u5730\u8865\u9F50\u4FEE\u590D\u6216\u6D4B\u8BD5\u3002
2. \u8FD0\u884C\u4E0E\u6539\u52A8\u76F8\u5173\u7684\u805A\u7126\u5355\u6D4B\u4E0E\u9759\u6001\u68C0\u67E5\uFF08\`gofmt\` / \`go vet\` / \`npm test\` \u7B49\u6309\u4ED3\u5E93\u7EA6\u5B9A\uFF09\u3002
3. **\u672C\u9636\u6BB5\u4E0D\u8981\u6267\u884C \`git push\`\u3001\u4E0D\u8981\u5408\u5E76 PR\u3001\u4E0D\u8981\u5728 GitHub \u53D1\u8BC4\u8BBA**\u3002
4. \u5B8C\u6210\u540E\u6309\u4EE5\u4E0B\u7ED3\u6784\u5411\u6211\u6C47\u62A5\uFF0C\u7B49\u5F85\u6211\u5BA1\u6838\u5E76\u70B9\u51FB\u300C\u63A8\u9001\u5E76\u56DE\u590D\u300D\uFF08\u53D1\u9001 \`push & reply\`\uFF09\uFF1A
   - \u6539\u52A8\u4E0E\u5BA1\u67E5\u7ED3\u8BBA\uFF08\u5217\u51FA\u5DF2\u4FEE\u6539/\u5BA1\u67E5\u6587\u4EF6\uFF09
   - \u5DF2\u9A8C\u8BC1\u90E8\u5206
   - \u672A\u9A8C\u8BC1\u90E8\u5206\uFF08\u5982\u5B9E\u5199\u660E\uFF09
   - \u6E05\u7406\u60C5\u51B5\uFF08\u5982\u6709\u4E34\u65F6\u6587\u4EF6\uFF09
   - \u5F85\u4F60\u51B3\u5B9A\uFF08\u4F8B\u5982\u5EFA\u8BAE\u7684\u5408\u5E76\u65B9\u5F0F\u3001\u63D0\u4EA4\u4FE1\u606F \`Refs: #${detail.number}\`\u3001\u62DF\u53D1\u5E03\u7684\u56DE\u590D\u8349\u7A3F\uFF09` : `## \u5904\u7406\u8981\u6C42
1. \u5148\u5B9A\u4F4D\u6839\u56E0\u6216\u68B3\u7406\u5B9E\u73B0\u65B9\u6848\uFF0C\u518D\u6309\u4ED3\u5E93\u73B0\u6709\u67B6\u6784\u4E0E\u89C4\u8303\u5B8C\u6210\u4EE3\u7801\u4FEE\u6539\u53CA\u5BF9\u5E94\u6D4B\u8BD5\u3002
2. \u8FD0\u884C\u53D7\u5F71\u54CD\u6A21\u5757\u7684\u805A\u7126\u6D4B\u8BD5\u4E0E\u683C\u5F0F\u5316/\u9759\u6001\u68C0\u67E5\uFF0C\u786E\u4FDD\u53D8\u66F4\u5E72\u51C0\u3001\u4E0D\u5F15\u5165\u65E0\u5173\u6539\u52A8\u3002
3. **\u672C\u9636\u6BB5\u4E0D\u8981\u6267\u884C \`git push\`\u3001\u4E0D\u8981\u5728 GitHub \u53D1\u8BC4\u8BBA\u3001\u4E0D\u8981\u5173\u95ED Issue**\u3002
4. \u5B8C\u6210\u540E\u6309\u4EE5\u4E0B\u7ED3\u6784\u5411\u6211\u6C47\u62A5\uFF0C\u7B49\u5F85\u6211\u5BA1\u6838\u5E76\u70B9\u51FB\u300C\u63A8\u9001\u5E76\u56DE\u590D\u300D\uFF08\u53D1\u9001 \`push & reply\`\uFF09\uFF1A
   - \u6839\u56E0\u4E0E\u4FEE\u6539\u8BF4\u660E\uFF08\u9644\u6539\u52A8\u6587\u4EF6\u5217\u8868\uFF09
   - \u5DF2\u9A8C\u8BC1\u90E8\u5206
   - \u672A\u9A8C\u8BC1\u90E8\u5206\uFF08\u5982\u5B9E\u5199\u660E\u672A\u5B9E\u6D4B\u7684\u5E73\u53F0\u6216 GUI \u8DEF\u5F84\uFF09
   - \u6E05\u7406\u60C5\u51B5\uFF08\u5982\u6709\u4E34\u65F6\u6587\u4EF6/\u8FDB\u7A0B\uFF09
   - \u5F85\u4F60\u51B3\u5B9A\uFF08\u4F8B\u5982\u63D0\u4EA4\u4FE1\u606F \`Refs: #${detail.number}\`${versionHint ? `\u3001\u76EE\u6807\u7248\u672C ${versionHint}` : ""}\u3001\u62DF\u53D1\u5E03\u7684 Motty \u98CE\u683C\u56DE\u590D\u8349\u7A3F\uFF09`;
  const pushReplyContract = `## \u540E\u7EED\u6536\u5230 \`push & reply\` \u65F6\u7684\u6267\u884C\u5951\u7EA6
\u5F53\u6211\u540E\u7EED\u5411\u672C\u4F1A\u8BDD\u53D1\u9001 \`push & reply\`\uFF08\u6216\u70B9\u51FB\u9762\u677F\u300C\u63A8\u9001\u5E76\u56DE\u590D\u300D\u6309\u94AE\uFF09\u65F6\uFF0C\u8BF7\u6309\u987A\u5E8F\u81EA\u52A8\u5B8C\u6210\uFF1A
1. \u68C0\u67E5 \`git status\` \u4E0E \`git diff\`\uFF0C\u6309\u4ED3\u5E93\u89C4\u8303\uFF08\u4F18\u5148\u9075\u5FAA\u4ED3\u5E93 \`AGENTS.md\`\uFF09\u63D0\u4EA4\u5E76\u63A8\u9001\u6539\u52A8\uFF0C\u63D0\u4EA4\u4FE1\u606F\u5F15\u7528 \`#${detail.number}\`\uFF08\u5982 \`Refs: #${detail.number}\`\uFF09\uFF1B\u82E5\u662F PR \u5219\u6309\u786E\u8BA4\u65B9\u5F0F\u5408\u5E76\u6216\u63A8\u9001\u5206\u652F\u3002
2. \u83B7\u53D6\u672C\u6B21\u63A8\u9001\u540E\u7684\u77ED\u63D0\u4EA4\u54C8\u5E0C\uFF08\`git rev-parse --short=8 HEAD\`\uFF09${versionHint ? `\uFF0C\u76EE\u6807\u7248\u672C\u9ED8\u8BA4\u4E3A \`${versionHint}\`` : ""}\u3002
3. \u4F7F\u7528 \`gh\` \u5728 \`${repo}#${detail.number}\` \u4E0B\u53D1\u8868\u56DE\u590D\u8BC4\u8BBA\uFF0C\u5E76\u81EA\u52A8\u5173\u95ED\u8BE5 ${isPr ? "PR\uFF08\u6216\u786E\u8BA4\u5DF2\u5408\u5E76\uFF09" : "Issue\uFF08`gh issue close " + detail.number + " --repo " + repo + " --reason completed`\uFF09"}\u3002
4. ${MOTTY_STYLE_GUIDE}`;
  return [
    headerLine,
    "",
    "## \u57FA\u672C\u4FE1\u606F",
    `- \u4ED3\u5E93\uFF1A\`${repo}\`${localPath ? `\uFF08\u672C\u5730\u76EE\u5F55\uFF1A\`${localPath}\`\uFF09` : ""}`,
    `- \u94FE\u63A5\uFF1A${detail.url}`,
    `- \u72B6\u6001\uFF1A${detail.state} \xB7 \u4F5C\u8005\uFF1A@${detail.author?.login || "unknown"} \xB7 \u6807\u7B7E\uFF1A${labels}`,
    versionHint ? `- \u9884\u8BA1\u76EE\u6807\u7248\u672C\uFF1A\`${versionHint}\`\uFF08\u5F53\u524D\u6700\u65B0 tag\uFF1A\`${gitInfo.latestTag || "\u672A\u77E5"}\`\uFF09` : "",
    prExtra,
    "",
    "## \u539F\u6587\u5185\u5BB9",
    body,
    "",
    "## \u5DF2\u6709\u8BC4\u8BBA",
    formatCommentsBlock(detail.comments),
    "",
    taskSteps,
    "",
    pushReplyContract
  ].filter((line) => line !== void 0 && line !== null).join("\n");
}
function findUnfilledPlaceholders(body) {
  const text = String(body || "");
  const patterns = [
    /<commit>/i,
    /<short_sha>/i,
    /<next_version>/i,
    /（请简述[^）]*）/,
    /（请说明[^）]*）/,
    /（简述[^）]*）/,
    /（说明[^）]*）/
  ];
  const hits = [];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) hits.push(m[0]);
  }
  return hits;
}
function buildVerifyPrompt({ repo, detail, localPath = "", gitInfo = {}, relatedCommits = [], targetVersion = "" }) {
  const isPr = detail.kind === "pr";
  const labels = (detail.labels || []).map((l) => l.name).join(", ") || "\u65E0";
  const versionHint = targetVersion || gitInfo.nextVersion || "";
  const body = String(detail.body || "").trim().slice(0, 6e3) || "\uFF08\u6B63\u6587\u4E3A\u7A7A\uFF09";
  const commitHint = relatedCommits.length > 0 ? relatedCommits.map((c) => `  - \`${c.sha}\` (${c.date}) ${c.subject}`).join("\n") : "  - \uFF08\u672C\u5730 `git log` \u672A\u68C0\u7D22\u5230\u76F4\u63A5\u5305\u542B `#" + detail.number + "` \u7684\u63D0\u4EA4\uFF09";
  return [
    `\u8BF7\u5E2E\u6211**\u53EA\u8BFB\u6838\u67E5** GitHub ${isPr ? "PR" : "Issue"} \`${repo}#${detail.number}\` \u662F\u5426\u5DF2\u7ECF\u5728\u5F53\u524D\u4EE3\u7801\u5E93\u4E2D\u771F\u6B63\u89E3\u51B3\uFF1A${detail.title}`,
    "",
    "## \u57FA\u672C\u4FE1\u606F",
    `- \u4ED3\u5E93\uFF1A\`${repo}\`${localPath ? `\uFF08\u672C\u5730\u76EE\u5F55\uFF1A\`${localPath}\`\uFF09` : ""}`,
    `- \u94FE\u63A5\uFF1A${detail.url}`,
    `- \u72B6\u6001\uFF1A${detail.state} \xB7 \u4F5C\u8005\uFF1A@${detail.author?.login || "unknown"} \xB7 \u6807\u7B7E\uFF1A${labels}`,
    versionHint ? `- \u9884\u8BA1\u4E0B\u4E2A\u7248\u672C\uFF1A\`${versionHint}\`` : "",
    "- \u672C\u5730\u5173\u8054\u63D0\u4EA4\u521D\u7B5B\uFF1A",
    commitHint,
    "",
    "## \u539F\u6587\u5185\u5BB9",
    body,
    "",
    "## \u5DF2\u6709\u8BC4\u8BBA",
    formatCommentsBlock(detail.comments),
    "",
    "## \u6838\u67E5\u8981\u6C42\uFF08\u53EA\u8BFB\uFF0C\u4E0D\u8981\u64C5\u81EA\u6539\u4EE3\u7801\u6216\u5173\u95ED Issue\uFF09",
    "1. \u5B9E\u9645\u9605\u8BFB\u4ED3\u5E93\u6E90\u7801\u3001\u6D4B\u8BD5\u4E0E `git log`\uFF0C\u5BF9\u7167\u539F\u6587\u91CC\u7684\u6BCF\u4E00\u6761\u9700\u6C42\u4E0E Acceptance / \u9A8C\u6536\u6761\u4EF6\u9010\u9879\u6838\u5BF9\uFF0C**\u4E0D\u8981\u53EA\u770B\u6700\u65B0 commit \u6807\u9898\u731C\u6D4B**\u3002",
    "2. \u660E\u786E\u7ED9\u51FA\u7ED3\u8BBA\uFF1A**\u5DF2\u5B8C\u5168\u89E3\u51B3 / \u90E8\u5206\u89E3\u51B3 / \u5C1A\u672A\u89E3\u51B3**\u3002",
    "3. \u6309\u4EE5\u4E0B\u683C\u5F0F\u6C47\u62A5\uFF1A",
    "   - **\u9010\u9879\u6838\u5BF9\u7ED3\u679C**\uFF1A\u6BCF\u9879\u6807\u6CE8\u300C\u5DF2\u5B9E\u73B0 / \u90E8\u5206\u5B9E\u73B0 / \u672A\u5B9E\u73B0\u300D\uFF0C\u5E76\u7ED9\u51FA\u771F\u5B9E\u6587\u4EF6\u8DEF\u5F84\u3001\u5173\u952E\u7B26\u53F7\u6216\u5BF9\u5E94 commit SHA\uFF08\u82E5\u6709\uFF09\u3002",
    "   - **\u7F3A\u53E3\u6216\u672A\u9A8C\u8BC1\u90E8\u5206**\uFF1A\u5982\u5B9E\u5217\u51FA\u5C1A\u672A\u5B9E\u73B0\u7684\u529F\u80FD\u3001\u672A\u8986\u76D6\u7684\u6D4B\u8BD5\u6216\u672A\u5728\u771F\u673A/\u76EE\u6807\u5E73\u53F0\u590D\u9A8C\u7684\u8DEF\u5F84\u3002",
    "   - **\u5EFA\u8BAE\u4E0B\u4E00\u6B65**\uFF1A",
    "     - \u82E5**\u5DF2\u5B8C\u5168\u89E3\u51B3**\uFF1A\u76F4\u63A5\u8D77\u8349\u4E00\u6761\u7B26\u5408 `t8y2/motty` \u98CE\u683C\u7684\u56DE\u590D\u8349\u7A3F\uFF08\u9644\u771F\u5B9E commit SHA\uFF09\uFF0C\u7B49\u6211\u53D1 `push & reply` \u6216\u70B9\u51FB\u5173\u95ED\uFF1B",
    "     - \u82E5**\u672A\u5B8C\u5168\u89E3\u51B3**\uFF1A\u5217\u51FA\u5269\u4F59\u5DE5\u4F5C\u6E05\u5355\uFF0C\u7B49\u6211\u786E\u8BA4\u540E\u518D\u5F00\u59CB\u4FEE\u6539\u4EE3\u7801\u3002",
    "",
    `## \u540E\u7EED\u82E5\u6211\u786E\u8BA4\u5DF2\u89E3\u51B3\u5E76\u53D1\u9001 \`push & reply\`
1. \u4EC5\u5728\u6211\u660E\u786E\u786E\u8BA4\u540E\uFF0C\u624D\u6267\u884C\u56DE\u590D\u4E0E\u5173\u95ED \`${repo}#${detail.number}\`\u3002
2. ${MOTTY_STYLE_GUIDE}`
  ].filter(Boolean).join("\n");
}
function buildPushAndReplyMessage({ repo, kind = "issue", number, targetVersion = "", extraNote = "" }) {
  const isPr = kind === "pr";
  const verPart = targetVersion ? `\u76EE\u6807\u7248\u672C\u4E3A ${targetVersion}\uFF0C` : "";
  const closeHint = isPr ? `\u5408\u5E76/\u6536\u5C3E PR \`${repo}#${number}\` \u5E76\u53D1\u8868\u56DE\u590D\u8BC4\u8BBA` : `\u56DE\u590D \`${repo}#${number}\` \u5E76\u81EA\u52A8\u5173\u95ED\u8BE5 Issue\uFF08\`gh issue close ${number} --repo ${repo} --reason completed\`\uFF09`;
  const lines = [
    "push & reply",
    "",
    `\u8BF7\u6267\u884C\u63D0\u4EA4\u3001\u63A8\u9001\uFF08\u5982\u5C1A\u672A\u63A8\u9001\uFF09\uFF0C\u83B7\u53D6\u77ED commit SHA\uFF0C${verPart}\u6309 Motty \u4F5C\u8005\u98CE\u683C\uFF08\u5F00\u5934\u76F4\u63A5\u5199\u300C\u5DF2\u5728 <sha> \u4E2D\u4FEE\u590D/\u5B9E\u73B0...\u672C Issue \u5C06\u5173\u95ED\u300D+ \u6839\u56E0/\u4FEE\u590D\u6216\u5B9E\u73B0\u65B9\u5F0F + \u5347\u7EA7\u590D\u9A8C\u63D0\u793A\uFF0C\u65E0\u5BA2\u5957\u5E9F\u8BDD\uFF09${closeHint}\u3002`
  ];
  if (extraNote && extraNote.trim()) {
    lines.push("", `\u8865\u5145\u8981\u6C42\uFF1A${extraNote.trim()}`);
  }
  return lines.join("\n");
}

// packages/core/state.mjs
import { existsSync as existsSync2, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
var DEFAULT_STATE_PATH = join(homedir(), ".config", "github-issue-pilot", "state.json");
function makeTaskKey(platform, repo, kind, number) {
  return `${platform}:${normalizeRepoSlug(repo)}:${kind === "pr" ? "pr" : "issue"}:${Number(number)}`;
}
function emptyState() {
  return {
    version: 1,
    repos: [],
    selectedRepo: "",
    selectedRepos: [],
    localPaths: {},
    targetVersions: {},
    tasks: {}
  };
}
var PluginStateStore = class {
  constructor(filePath = process.env.GITHUB_ISSUES_STATE_PATH || DEFAULT_STATE_PATH) {
    this.filePath = filePath;
  }
  load() {
    if (!existsSync2(this.filePath)) {
      return emptyState();
    }
    try {
      const parsed = JSON.parse(readFileSync(this.filePath, "utf8"));
      const repos = Array.isArray(parsed?.repos) ? [...new Set(parsed.repos.filter(isValidRepoSlug))] : [];
      const selectedRepo = isValidRepoSlug(parsed?.selectedRepo) && repos.includes(parsed.selectedRepo) ? parsed.selectedRepo : repos[0] || "";
      let selectedRepos = Array.isArray(parsed?.selectedRepos) ? [...new Set(parsed.selectedRepos.filter((r) => isValidRepoSlug(r) && repos.includes(r)))] : [];
      if (selectedRepos.length === 0 && selectedRepo) {
        selectedRepos = [selectedRepo];
      }
      return {
        version: 1,
        repos,
        selectedRepo: selectedRepos[0] || selectedRepo,
        selectedRepos,
        localPaths: parsed?.localPaths && typeof parsed.localPaths === "object" ? { ...parsed.localPaths } : {},
        targetVersions: parsed?.targetVersions && typeof parsed.targetVersions === "object" ? { ...parsed.targetVersions } : {},
        tasks: parsed?.tasks && typeof parsed.tasks === "object" ? { ...parsed.tasks } : {}
      };
    } catch {
      return emptyState();
    }
  }
  save(state) {
    mkdirSync(dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.tmp.${process.pid}.${Date.now()}`;
    writeFileSync(tmp, JSON.stringify(state, null, 2) + "\n", "utf8");
    renameSync(tmp, this.filePath);
    return state;
  }
  addRepo(repoInput, { localPath = "", select = true } = {}) {
    const slug = normalizeRepoSlug(repoInput);
    if (!isValidRepoSlug(slug)) {
      throw new Error(`\u65E0\u6548\u7684\u4ED3\u5E93\u683C\u5F0F\uFF0C\u8BF7\u4F7F\u7528 owner/repo\uFF08\u6536\u5230\uFF1A${repoInput}\uFF09`);
    }
    const state = this.load();
    if (!state.repos.includes(slug)) {
      state.repos.unshift(slug);
    }
    if (localPath) {
      state.localPaths[slug] = localPath;
    }
    if (select || state.selectedRepos.length === 0) {
      if (!state.selectedRepos.includes(slug)) {
        state.selectedRepos.push(slug);
      }
      state.selectedRepo = state.selectedRepos[0] || slug;
    }
    return this.save(state);
  }
  removeRepo(repoInput) {
    const slug = normalizeRepoSlug(repoInput);
    const state = this.load();
    state.repos = state.repos.filter((r) => r !== slug);
    state.selectedRepos = state.selectedRepos.filter((r) => r !== slug);
    if (state.selectedRepos.length === 0 && state.repos.length > 0) {
      state.selectedRepos = [state.repos[0]];
    }
    state.selectedRepo = state.selectedRepos[0] || "";
    return this.save(state);
  }
  selectRepo(repoInput) {
    const slug = normalizeRepoSlug(repoInput);
    const state = this.load();
    if (slug && !state.repos.includes(slug)) {
      state.repos.unshift(slug);
    }
    state.selectedRepo = slug;
    state.selectedRepos = slug ? [slug] : [];
    return this.save(state);
  }
  selectRepos(reposInput) {
    const list = [...new Set((Array.isArray(reposInput) ? reposInput : [reposInput]).map(normalizeRepoSlug).filter(isValidRepoSlug))];
    const state = this.load();
    for (const slug of list) {
      if (!state.repos.includes(slug)) {
        state.repos.push(slug);
      }
    }
    state.selectedRepos = list;
    state.selectedRepo = list[0] || "";
    return this.save(state);
  }
  setRepoConfig(repoInput, { localPath, targetVersion } = {}) {
    const slug = normalizeRepoSlug(repoInput);
    if (!isValidRepoSlug(slug)) throw new Error(`\u65E0\u6548\u4ED3\u5E93\uFF1A${repoInput}`);
    const state = this.load();
    if (typeof localPath === "string") {
      if (localPath.trim()) state.localPaths[slug] = localPath.trim();
      else delete state.localPaths[slug];
    }
    if (typeof targetVersion === "string") {
      if (targetVersion.trim()) state.targetVersions[slug] = targetVersion.trim();
      else delete state.targetVersions[slug];
    }
    return this.save(state);
  }
  getTasksForRepos(platform, repos, kind) {
    const k = kind === "pr" ? "pr" : "issue";
    const slugs = new Set((Array.isArray(repos) ? repos : [repos]).map(normalizeRepoSlug).filter(isValidRepoSlug));
    const state = this.load();
    const result = {};
    for (const value of Object.values(state.tasks)) {
      if (!value || value.status === "idle") continue;
      if (value.platform === platform && value.kind === k && slugs.has(value.repo)) {
        result[`${value.repo}#${value.number}`] = value;
      }
    }
    return result;
  }
  getTasksForRepo(platform, repo, kind) {
    const slug = normalizeRepoSlug(repo);
    const k = kind === "pr" ? "pr" : "issue";
    const prefix = `${platform}:${slug}:${k}:`;
    const state = this.load();
    const result = {};
    for (const [key, value] of Object.entries(state.tasks)) {
      if (key.startsWith(prefix) && value && value.status !== "idle") {
        const num = key.slice(prefix.length);
        result[num] = value;
      }
    }
    return result;
  }
  getTask(platform, repo, kind, number) {
    const state = this.load();
    return state.tasks[makeTaskKey(platform, repo, kind, number)] || null;
  }
  upsertTask(platform, repo, kind, number, patch) {
    const state = this.load();
    const key = makeTaskKey(platform, repo, kind, number);
    const prev = state.tasks[key] || {
      platform,
      repo: normalizeRepoSlug(repo),
      kind: kind === "pr" ? "pr" : "issue",
      number: Number(number),
      status: "idle",
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    state.tasks[key] = {
      ...prev,
      ...patch,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.save(state);
    return state.tasks[key];
  }
  deleteTask(platform, repo, kind, number) {
    const state = this.load();
    const key = makeTaskKey(platform, repo, kind, number);
    const removed = state.tasks[key] || null;
    delete state.tasks[key];
    this.save(state);
    return removed;
  }
};

// packages/core/index.mjs
function createGithubIssuesApi({ platform = "agy", store = new PluginStateStore(), hostHooks = {} } = {}) {
  async function syncTaskStates(repos, kind, items) {
    const tasks = store.getTasksForRepos(platform, repos, kind);
    const entries = Object.entries(tasks);
    if (entries.length === 0) return tasks;
    const itemByKey = new Map((items || []).map((it) => [`${it.repo}#${it.number}`, it]));
    let liveMap = {};
    if (typeof hostHooks.resolveSessionStates === "function") {
      try {
        liveMap = await hostHooks.resolveSessionStates(entries.map(([, t]) => t)) || {};
      } catch {
        liveMap = {};
      }
    }
    const nextTasks = {};
    for (const [key, task] of entries) {
      let updated = { ...task };
      const ghItem = itemByKey.get(key);
      const live = task.sessionId ? liveMap[task.sessionId] : null;
      if (ghItem && (ghItem.state === "closed" || ghItem.state === "merged")) {
        if (updated.status === "pushing" || updated.status === "review" || updated.status === "running") {
          updated = store.upsertTask(platform, task.repo, kind, Number(task.number), { status: "closed" });
        }
      } else if (live) {
        if (live.running && updated.status !== "pushing") {
          if (updated.status !== "running") {
            updated = store.upsertTask(platform, task.repo, kind, Number(task.number), { status: "running" });
          }
        } else if (!live.running && updated.status === "running") {
          updated = store.upsertTask(platform, task.repo, kind, Number(task.number), { status: "review" });
        } else if (!live.running && updated.status === "pushing") {
          updated = store.upsertTask(platform, task.repo, kind, Number(task.number), { status: "review" });
        }
      }
      nextTasks[key] = updated;
    }
    return nextTasks;
  }
  return {
    store,
    async getBootstrap({ workspacePaths = [], forceRefreshRepos = false } = {}) {
      const [auth, accountRepos] = await Promise.all([
        checkGhAuth(),
        listUserRepos({ force: forceRefreshRepos })
      ]);
      let state = store.load();
      let detected = null;
      for (const wp of workspacePaths) {
        const hit = await detectRepoFromPath(wp);
        if (hit) {
          detected = hit;
          state = store.addRepo(hit.repo, { localPath: hit.localPath, select: state.selectedRepos.length === 0 });
          break;
        }
      }
      const selectedRepos = state.selectedRepos.length > 0 ? state.selectedRepos : state.repos[0] ? [state.repos[0]] : accountRepos[0]?.repo ? [accountRepos[0].repo] : [];
      const activeRepo = selectedRepos[0] || "";
      const localPath = activeRepo ? state.localPaths[activeRepo] || "" : "";
      const gitInfo = localPath ? await inspectLocalRepoGit(localPath) : { available: false };
      return {
        ok: true,
        platform,
        auth,
        detected,
        repos: state.repos,
        accountRepos,
        selectedRepo: activeRepo,
        selectedRepos,
        localPaths: state.localPaths,
        targetVersions: state.targetVersions,
        gitInfo
      };
    },
    async listAccountRepos({ force = true } = {}) {
      const accountRepos = await listUserRepos({ force });
      return { ok: true, accountRepos };
    },
    async listItems({ repos, repo, kind = "issue", filter = "open", search = "", perPage = 40 }) {
      const state = store.load();
      let targetRepos = [];
      if (Array.isArray(repos)) {
        targetRepos = repos.map(normalizeRepoSlug).filter(Boolean);
      } else if (repo) {
        const one = normalizeRepoSlug(repo);
        if (one) targetRepos = [one];
      } else {
        targetRepos = state.selectedRepos.length > 0 ? state.selectedRepos : state.repos[0] ? [state.repos[0]] : [];
      }
      if (targetRepos.length === 0) {
        return {
          ok: true,
          repo: "",
          repos: [],
          kind,
          filter,
          viewer: await getViewerLogin(),
          items: [],
          tasks: {},
          errors: [],
          gitInfo: { available: false }
        };
      }
      const data = await listMultiRepoItems({ repos: targetRepos, kind, filter, search, perPage });
      const tasks = await syncTaskStates(targetRepos, kind, data.items);
      const primaryRepo = targetRepos[0] || "";
      const localPath = state.localPaths[primaryRepo] || "";
      const gitInfo = localPath ? await inspectLocalRepoGit(localPath) : { available: false };
      return {
        ok: true,
        repo: primaryRepo,
        ...data,
        tasks,
        localPath,
        targetVersion: state.targetVersions[primaryRepo] || gitInfo.nextVersion || "",
        gitInfo
      };
    },
    async getDetail({ repo, kind = "issue", number }) {
      const state = store.load();
      const slug = normalizeRepoSlug(repo);
      const detail = await getItemDetail({ repo: slug, kind, number });
      const localPath = state.localPaths[slug] || "";
      const [gitInfo, relatedCommits] = localPath ? await Promise.all([inspectLocalRepoGit(localPath), findRelatedCommits(localPath, number)]) : [{ available: false }, []];
      const targetVersion = state.targetVersions[slug] || gitInfo.nextVersion || "";
      const task = store.getTask(platform, slug, kind, number);
      const suggestedTemplate = inferIssueCategory(detail);
      const matchedSha = relatedCommits[0]?.sha || "";
      const replyDraft = buildMottyReplyDraft({
        item: detail,
        template: suggestedTemplate,
        shortSha: matchedSha || "<commit>",
        nextVersion: targetVersion
      });
      return {
        ok: true,
        detail,
        task,
        localPath,
        gitInfo,
        relatedCommits,
        matchedSha,
        verifiedByCode: false,
        targetVersion,
        suggestedTemplate,
        replyDraft
      };
    },
    async addRepo({ repo, localPath = "" }) {
      const state = store.addRepo(repo, { localPath, select: true });
      return {
        ok: true,
        repos: state.repos,
        selectedRepo: state.selectedRepo,
        selectedRepos: state.selectedRepos,
        localPaths: state.localPaths
      };
    },
    async removeRepo({ repo }) {
      const state = store.removeRepo(repo);
      return {
        ok: true,
        repos: state.repos,
        selectedRepo: state.selectedRepo,
        selectedRepos: state.selectedRepos
      };
    },
    async selectRepo({ repo, repos }) {
      const state = Array.isArray(repos) ? store.selectRepos(repos) : store.selectRepo(repo);
      return {
        ok: true,
        repos: state.repos,
        selectedRepo: state.selectedRepo,
        selectedRepos: state.selectedRepos
      };
    },
    async selectRepos({ repos }) {
      const state = store.selectRepos(repos);
      return {
        ok: true,
        repos: state.repos,
        selectedRepo: state.selectedRepo,
        selectedRepos: state.selectedRepos
      };
    },
    async updateRepoConfig({ repo, localPath, targetVersion }) {
      const state = store.setRepoConfig(repo, { localPath, targetVersion });
      return { ok: true, localPaths: state.localPaths, targetVersions: state.targetVersions };
    },
    async prepareSolve({ repo, kind = "issue", number, workspacePath = "" }) {
      const state = store.load();
      const slug = normalizeRepoSlug(repo);
      const detail = await getItemDetail({ repo: slug, kind, number });
      const localPath = state.localPaths[slug] || workspacePath || "";
      const gitInfo = localPath ? await inspectLocalRepoGit(localPath) : { available: false };
      const targetVersion = state.targetVersions[slug] || gitInfo.nextVersion || "";
      const prompt = buildSolvePrompt({ repo: slug, detail, localPath, gitInfo, targetVersion });
      const title = `#${detail.number} ${detail.title}`.slice(0, 100);
      return {
        ok: true,
        repo: slug,
        kind,
        number: detail.number,
        title,
        prompt,
        localPath,
        targetVersion,
        detail
      };
    },
    async startSolve({ repo, kind = "issue", number, workspacePath = "", projectId = "" }) {
      const prepared = await this.prepareSolve({ repo, kind, number, workspacePath });
      if (typeof hostHooks.startSolveSession !== "function") {
        return { ...prepared, clientManaged: true };
      }
      const created = await hostHooks.startSolveSession({
        title: prepared.title,
        prompt: prepared.prompt,
        cwd: prepared.localPath,
        projectId,
        repo: prepared.repo,
        kind: prepared.kind,
        number: prepared.number
      });
      const task = store.upsertTask(platform, prepared.repo, prepared.kind, prepared.number, {
        status: "running",
        sessionId: created.sessionId,
        title: prepared.title,
        localPath: prepared.localPath,
        targetVersion: prepared.targetVersion
      });
      return { ok: true, task, sessionId: created.sessionId, title: prepared.title };
    },
    async recordTask({ repo, kind = "issue", number, status, sessionId, title, localPath, targetVersion }) {
      const patch = {};
      if (status !== void 0) patch.status = status;
      if (sessionId !== void 0) patch.sessionId = sessionId;
      if (title !== void 0) patch.title = title;
      if (localPath !== void 0) patch.localPath = localPath;
      if (targetVersion !== void 0) patch.targetVersion = targetVersion;
      const task = store.upsertTask(platform, repo, kind, number, patch);
      return { ok: true, task };
    },
    async cancelTask({ repo, kind = "issue", number }) {
      const removed = store.deleteTask(platform, repo, kind, number);
      return { ok: true, removed, banner: "\u5DF2\u53D6\u6D88\u4F1A\u8BDD" };
    },
    async triggerPushReply({ repo, kind = "issue", number, extraNote = "", projectId = "" }) {
      const state = store.load();
      const slug = normalizeRepoSlug(repo);
      const task = store.getTask(platform, slug, kind, number);
      if (!task?.sessionId) {
        throw new Error("\u8BE5\u6761\u76EE\u5C1A\u672A\u5173\u8054\u4F1A\u8BDD\uFF0C\u8BF7\u5148\u70B9\u51FB\u300C\u89E3\u51B3\u300D\u6216\u4F7F\u7528\u300C\u76F4\u63A5\u56DE\u590D\u5E76\u5173\u95ED\u300D\u3002");
      }
      const localPath = task.localPath || state.localPaths[slug] || "";
      const gitInfo = localPath ? await inspectLocalRepoGit(localPath) : { available: false };
      const targetVersion = task.targetVersion || state.targetVersions[slug] || gitInfo.nextVersion || "";
      const message = buildPushAndReplyMessage({ repo: slug, kind, number, targetVersion, extraNote });
      if (typeof hostHooks.sendSessionMessage === "function") {
        await hostHooks.sendSessionMessage({
          sessionId: task.sessionId,
          message,
          projectId,
          repo: slug,
          kind,
          number
        });
      }
      const updated = store.upsertTask(platform, slug, kind, number, { status: "pushing" });
      return { ok: true, task: updated, sessionId: task.sessionId, message, clientManaged: typeof hostHooks.sendSessionMessage !== "function" };
    },
    async prepareVerify({ repo, kind = "issue", number, workspacePath = "" }) {
      const state = store.load();
      const slug = normalizeRepoSlug(repo);
      const detail = await getItemDetail({ repo: slug, kind, number });
      const localPath = state.localPaths[slug] || workspacePath || "";
      const [gitInfo, relatedCommits] = localPath ? await Promise.all([inspectLocalRepoGit(localPath), findRelatedCommits(localPath, number)]) : [{ available: false }, []];
      const targetVersion = state.targetVersions[slug] || gitInfo.nextVersion || "";
      const prompt = buildVerifyPrompt({ repo: slug, detail, localPath, gitInfo, relatedCommits, targetVersion });
      const title = `\u6838\u67E5 #${detail.number} ${detail.title}`.slice(0, 100);
      return {
        ok: true,
        repo: slug,
        kind,
        number: detail.number,
        title,
        prompt,
        localPath,
        targetVersion,
        relatedCommits,
        detail
      };
    },
    async startVerify({ repo, kind = "issue", number, workspacePath = "", projectId = "" }) {
      const prepared = await this.prepareVerify({ repo, kind, number, workspacePath });
      if (typeof hostHooks.startSolveSession !== "function") {
        return { ...prepared, clientManaged: true };
      }
      const created = await hostHooks.startSolveSession({
        title: prepared.title,
        prompt: prepared.prompt,
        cwd: prepared.localPath,
        projectId,
        repo: prepared.repo,
        kind: prepared.kind,
        number: prepared.number
      });
      const task = store.upsertTask(platform, prepared.repo, prepared.kind, prepared.number, {
        status: "running",
        sessionId: created.sessionId,
        title: prepared.title,
        localPath: prepared.localPath,
        targetVersion: prepared.targetVersion
      });
      return { ok: true, task, sessionId: created.sessionId, title: prepared.title };
    },
    async directReplyAndClose({ repo, kind = "issue", number, body, close = true, mergePr = false, mergeMethod = "squash" }) {
      const placeholders = findUnfilledPlaceholders(body);
      if (placeholders.length > 0) {
        throw new Error(`\u56DE\u590D\u8349\u7A3F\u4ECD\u5305\u542B\u672A\u586B\u5199\u7684\u6A21\u677F\u5360\u4F4D\u7B26\uFF08${placeholders.join("\u3001")}\uFF09\uFF0C\u8BF7\u5148\u6838\u5B9E\u4EE3\u7801\u5E76\u8865\u5168\u771F\u5B9E\u5185\u5BB9\u540E\u518D\u53D1\u5E03\u3002`);
      }
      const result = await postReplyAndClose({ repo, kind, number, body, close, mergePr, mergeMethod });
      const task = store.upsertTask(platform, repo, kind, number, {
        status: close || mergePr ? "closed" : "review",
        lastReplyUrl: result.commentUrl
      });
      return { ...result, task };
    },
    async reopen({ repo, kind = "issue", number }) {
      const result = await reopenItem({ repo, kind, number });
      const existing = store.getTask(platform, repo, kind, number);
      if (existing) {
        store.upsertTask(platform, repo, kind, number, { status: "review" });
      }
      return result;
    },
    async buildDraft({ repo, kind = "issue", number, template, shortSha, nextVersion, rootCause, fixSummary, implementation, unverifiedNote }) {
      const state = store.load();
      const slug = normalizeRepoSlug(repo);
      const localPath = state.localPaths[slug] || "";
      const [gitInfo, relatedCommits] = localPath ? await Promise.all([inspectLocalRepoGit(localPath), findRelatedCommits(localPath, number)]) : [{ available: false }, []];
      const resolvedSha = shortSha || relatedCommits[0]?.sha || "<commit>";
      const resolvedVer = nextVersion ?? (state.targetVersions[slug] || gitInfo.nextVersion || "");
      const draft = buildMottyReplyDraft({
        item: { kind, number: Number(number) },
        template,
        shortSha: resolvedSha,
        nextVersion: resolvedVer,
        rootCause,
        fixSummary,
        implementation,
        unverifiedNote
      });
      return { ok: true, draft, shortSha: resolvedSha, nextVersion: resolvedVer, relatedCommits };
    }
  };
}

// packages/dsh-plugin/src/host.mjs
var name = "github-issues";
var inject = ["webServer"];
var API_PREFIX = "/github-issues/api";
var MAX_BODY_BYTES = 2 * 1024 * 1024;
function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.end(body);
}
function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        req.destroy();
        reject(new Error("Request body too large"));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw.trim() ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("Invalid JSON request body"));
      }
    });
    req.on("error", reject);
  });
}
function apply(ctx) {
  const api = createGithubIssuesApi({ platform: "dsh" });
  const routes = {
    "/bootstrap": (data) => api.getBootstrap(data),
    "/items": (data) => api.listItems(data),
    "/detail": (data) => api.getDetail(data),
    "/repos/add": (data) => api.addRepo(data),
    "/repos/remove": (data) => api.removeRepo(data),
    "/repos/select": (data) => api.selectRepo(data),
    "/repos/select-multi": (data) => api.selectRepos(data),
    "/repos/account": (data) => api.listAccountRepos(data),
    "/repos/config": (data) => api.updateRepoConfig(data),
    "/solve": (data) => api.startSolve(data),
    "/verify": (data) => api.startVerify(data),
    "/push-reply": (data) => api.triggerPushReply(data),
    "/direct-reply": (data) => api.directReplyAndClose(data),
    "/reopen": (data) => api.reopen(data),
    "/draft": (data) => api.buildDraft(data),
    "/tasks/record": (data) => api.recordTask(data),
    "/tasks/cancel": (data) => api.cancelTask(data)
  };
  ctx.effect(
    () => ctx.webServer.register({
      kind: "prefix",
      path: API_PREFIX,
      handler: async (req, res) => {
        try {
          if ((req.method || "GET").toUpperCase() !== "POST") {
            sendJson(res, 405, { error: "Method Not Allowed" });
            return;
          }
          const guard = req.headers?.["x-github-issues-ui"];
          if (guard !== "1") {
            sendJson(res, 403, { error: "Missing x-github-issues-ui header" });
            return;
          }
          const urlPath = new URL(req.url || "/", "http://127.0.0.1").pathname;
          const subpath = urlPath.startsWith(API_PREFIX) ? urlPath.slice(API_PREFIX.length) : urlPath;
          const handler = routes[subpath];
          if (!handler) {
            sendJson(res, 404, { error: `Unknown route: ${subpath}` });
            return;
          }
          const body = await readJsonBody(req);
          const result = await handler(body);
          sendJson(res, 200, result);
        } catch (err) {
          ctx.logger?.warn?.("[github-issues] API error:", err?.message || err);
          sendJson(res, 400, { error: err?.message || "Internal error" });
        }
      }
    })
  );
}
export {
  apply,
  inject,
  name
};
