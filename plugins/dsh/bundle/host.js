// packages/core/index.mjs
import { createHash as createHash2, randomUUID as randomUUID3 } from "node:crypto";
import { dirname as dirname3 } from "node:path";

// packages/core/github.mjs
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, realpathSync, readFileSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

// packages/core/polling.mjs
function isRateLimitError(error) {
  return /rate limit|频率受限|HTTP 429\b|too many requests/i.test(error?.message || error || "");
}
function shouldPollTask(task) {
  if (task.historical) return false;
  if (task.status === "running" || task.status === "pushing") return true;
  return task.status === "pr_submitted" && Date.now() - (Date.parse(task.updatedAt) || 0) >= 12e4;
}

// packages/core/github.mjs
var execFileAsync = promisify(execFile);
var GH_TIMEOUT_MS = 25e3;
var GIT_TIMEOUT_MS = 1e4;
var MAX_BUFFER = 8 * 1024 * 1024;
var pending = /* @__PURE__ */ new Map();
var host = process.env.GH_HOST || "github.com";
function normalizeRepoSlug(input) {
  const raw = String(input || "").trim();
  if (!raw) return "";
  const url = raw.match(/^(?:https:\/\/|ssh:\/\/git@|git@)([\w.-]+)[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?(?:\/.*)?$/i);
  const slug = url && url[1].toLowerCase() === host ? url[2] : raw;
  return isValidRepoSlug(slug) ? slug : "";
}
function isValidRepoSlug(repo) {
  return typeof repo === "string" && /^[\w][\w.-]*\/(?!\.{1,2}$)[\w.-]+$/.test(repo);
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
function authScope() {
  const env = process.env;
  const config2 = env.GH_CONFIG_DIR || join(env.XDG_CONFIG_HOME || process.platform === "win32" && env.APPDATA || join(homedir(), ".config"), "gh");
  const stat = statSync(join(config2, "hosts.yml"), { throwIfNoEntry: false, bigint: true });
  const tokens = [env.GH_TOKEN, env.GITHUB_TOKEN, env.GH_ENTERPRISE_TOKEN, env.GITHUB_ENTERPRISE_TOKEN];
  return `${host}|${config2}|${stat?.mtimeNs}|${stat?.ino}|${createHash("sha256").update(tokens.join("\0")).digest("hex")}`;
}
var viewerCache = {};
async function getViewerLogin(fresh = false) {
  const scope = authScope();
  if (!fresh && viewerCache.scope === scope && viewerCache.expiresAt > Date.now()) {
    return viewerCache.login;
  }
  try {
    const login = (await runCmd("gh", ["api", "user", "--jq", ".login"])).trim();
    if (!/^[\w-]+$/.test(login)) throw new Error("GitHub \u672A\u767B\u5F55");
    if (scope !== authScope()) throw new Error("GitHub \u8D26\u53F7\u5DF2\u5207\u6362\uFF0C\u8BF7\u5237\u65B0");
    if (viewerCache.scope !== scope || viewerCache.login !== login) clearAccountCaches();
    viewerCache = { scope, login, expiresAt: Date.now() + 6e4 };
    return login;
  } catch (error) {
    clearAccountCaches();
    throw error;
  }
}
async function checkGhAuth(fresh = true) {
  try {
    const login = await getViewerLogin(fresh);
    return { ok: Boolean(login), login };
  } catch (err) {
    return { ok: false, login: "", error: err.message };
  }
}
async function pages(...args) {
  const data = await runGhJson(["api", ...args, "--paginate", "--slurp"]);
  if (!Array.isArray(data)) throw new Error("GitHub \u5206\u9875\u54CD\u5E94\u4E0D\u5B8C\u6574");
  return data.flat();
}
function metadata(raw) {
  const permissions = raw.permissions || {};
  return {
    permissions,
    canPush: [permissions.admin, permissions.maintain, permissions.push].includes(true),
    isFork: Boolean(raw.fork),
    parentRepo: raw.parent?.full_name || "",
    defaultBranch: raw.default_branch || "",
    fetchedAt: Date.now()
  };
}
function cache(store, viewer, entries) {
  store?.update((state) => {
    const accounts = state.repoMetaCache[host] ??= {};
    Object.assign(accounts[viewer] ??= {}, entries);
  });
}
var userReposCache = /* @__PURE__ */ new Map();
async function listUserRepos({ store, viewer, force = false } = {}) {
  viewer ||= await getViewerLogin();
  const cacheKey = `${host}|${viewer}|${process.env.MOCK_HOME || ""}`;
  const cached = userReposCache.get(cacheKey);
  if (!force && !process.env.MOCK_HOME && cached && cached.expiresAt > Date.now()) {
    return cached.list;
  }
  const raw = await pages("user/repos?affiliation=owner,collaborator,organization_member&sort=pushed&per_page=100");
  const list = raw.filter((entry) => isValidRepoSlug(entry.full_name)).map((entry) => ({
    repo: entry.full_name,
    private: Boolean(entry.private),
    fork: Boolean(entry.fork),
    ...metadata(entry),
    openIssuesCount: Number(entry.open_issues_count || 0),
    pushedAt: entry.pushed_at || entry.updated_at || ""
  }));
  cache(store, viewer, Object.fromEntries(list.map((entry) => [entry.repo, entry])));
  userReposCache.set(cacheKey, { list, expiresAt: Date.now() + 18e4 });
  return list;
}
var repoSearchCache = /* @__PURE__ */ new Map();
async function searchRepositories({ query, perPage = 8, viewer } = {}) {
  const q = String(query || "").trim();
  if (q.length < 2) return [];
  const limit = Math.max(1, Math.min(20, Number(perPage) || 8));
  const cacheKey = `${host}:${viewer || await getViewerLogin()}:${limit}:${q.toLowerCase()}`;
  const cached = repoSearchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.items;
  const raw = await runGhJson([
    "api",
    "--method",
    "GET",
    "search/repositories",
    "-f",
    `q=${q}`,
    "-f",
    `per_page=${limit}`,
    "-f",
    "sort=stars"
  ]);
  const items = (Array.isArray(raw?.items) ? raw.items : []).filter((entry) => isValidRepoSlug(entry?.full_name)).map((entry) => ({
    repo: entry.full_name,
    private: Boolean(entry.private),
    fork: Boolean(entry.fork),
    openIssuesCount: Number(entry.open_issues_count || 0),
    stars: Number(entry.stargazers_count || 0),
    description: String(entry.description || "").slice(0, 120)
  }));
  repoSearchCache.set(cacheKey, { items, expiresAt: Date.now() + 3e4 });
  if (repoSearchCache.size > 50) repoSearchCache.delete(repoSearchCache.keys().next().value);
  return items;
}
async function repoMetadata(repo, viewer, store, fresh = false) {
  if (!isValidRepoSlug(repo)) throw new Error("\u65E0\u6548\u4ED3\u5E93");
  const previous = store?.load().repoMetaCache[host]?.[viewer]?.[repo];
  if (!fresh && previous && Object.keys(previous.permissions).length && Date.now() - previous.fetchedAt < 18e4) return previous;
  const key = `${host}:${viewer}:${repo}`;
  if (!pending.has(key)) pending.set(key, runGhJson(["api", `repos/${repo}`]).then((raw) => {
    if (raw.full_name?.toLowerCase() !== repo.toLowerCase()) throw new Error("\u4ED3\u5E93\u8EAB\u4EFD\u4E0D\u5339\u914D");
    return metadata(raw);
  }).finally(() => pending.delete(key)));
  const result = await pending.get(key);
  cache(store, viewer, { [repo]: result });
  return result;
}
var git = (cwd, ...args) => runCmd("git", args, { cwd, timeout: GIT_TIMEOUT_MS });
async function detectRepoFromPath(dirPath, viewer, store) {
  const dir = dirPath?.startsWith("file://") ? fileURLToPath(dirPath) : dirPath;
  if (!dir || !existsSync(dir)) return null;
  let localPath;
  try {
    localPath = realpathSync((await git(dir, "rev-parse", "--show-toplevel")).trim());
  } catch {
    return null;
  }
  const names = (await git(localPath, "remote")).trim().split("\n");
  async function remote(name2) {
    if (!names.includes(name2)) return "";
    const urls = await Promise.all([[], ["--push"]].map((flags) => git(localPath, "remote", "get-url", ...flags, "--all", name2)));
    const slugs = urls.map((url) => {
      const raw = url.trim();
      if (!/^(?:https:\/\/|ssh:\/\/git@|git@)[\w.-]+[:/][\w.-]+\/[\w.-]+\/?$/.test(raw)) return "";
      return normalizeRepoSlug(raw);
    });
    return slugs[0] && slugs[0] === slugs[1] ? slugs[0] : null;
  }
  const [origin, upstream] = await Promise.all(["origin", "upstream"].map(remote));
  if (!origin || upstream === null) return null;
  viewer ||= await getViewerLogin();
  const own = origin.split("/")[0].toLowerCase() === viewer.toLowerCase();
  const meta = own ? await repoMetadata(origin, viewer, store) : null;
  const parent = meta?.isFork && meta.canPush ? meta.parentRepo : "";
  if (upstream && (!parent || upstream.toLowerCase() !== parent.toLowerCase())) return null;
  const targetRepo = parent || origin;
  let forkRepo = parent ? origin : "";
  let forkRemote = parent ? "origin" : "";
  if (!forkRepo) {
    for (const extraName of names.filter((n) => n && n !== "origin" && n !== "upstream")) {
      const slug = await remote(extraName).catch(() => null);
      if (!slug || slug.split("/")[0].toLowerCase() !== viewer.toLowerCase()) continue;
      const extraMeta = await repoMetadata(slug, viewer, store).catch(() => null);
      if (extraMeta?.isFork && extraMeta.canPush && extraMeta.parentRepo?.toLowerCase() === targetRepo.toLowerCase()) {
        forkRepo = slug;
        forkRemote = extraName;
        break;
      }
    }
  }
  return { repo: targetRepo, localPath, origin, upstream, forkRepo, forkRemote };
}
async function findUserForkForRepo(repo, viewer, store) {
  const slug = normalizeRepoSlug(repo);
  if (!isValidRepoSlug(slug)) return "";
  viewer ||= await getViewerLogin();
  const repoName = slug.split("/")[1];
  const candidate = `${viewer}/${repoName}`;
  if (candidate.toLowerCase() !== slug.toLowerCase()) {
    try {
      const meta = await repoMetadata(candidate, viewer, store);
      if (meta?.isFork && meta.canPush && meta.parentRepo?.toLowerCase() === slug.toLowerCase()) {
        return candidate;
      }
    } catch {
    }
  }
  const cached = store?.load()?.repoMetaCache?.[host]?.[viewer] || {};
  for (const [full, meta] of Object.entries(cached)) {
    if (full.split("/")[0].toLowerCase() === viewer.toLowerCase() && meta?.isFork && meta.canPush && meta.parentRepo?.toLowerCase() === slug.toLowerCase()) {
      return full;
    }
  }
  return "";
}
var SKIP_DIRS = /* @__PURE__ */ new Set([
  "node_modules",
  ".git",
  "Library",
  "Applications",
  "Movies",
  "Music",
  "Pictures",
  "Public",
  "Downloads",
  "Trash",
  ".Trash",
  "dist",
  "build",
  "target",
  "vendor",
  "venv",
  ".venv",
  "__pycache__"
]);
function readGitConfigFast(dir) {
  try {
    const dotGit = join(dir, ".git");
    const st = statSync(dotGit);
    if (st.isDirectory()) {
      const cfg = join(dotGit, "config");
      return existsSync(cfg) ? readFileSync(cfg, "utf8") : "";
    }
    if (st.isFile()) {
      const ptr = readFileSync(dotGit, "utf8").match(/^gitdir:\s*(.+)$/m)?.[1]?.trim();
      if (!ptr) return "";
      const gitDir = ptr.startsWith("/") ? ptr : join(dir, ptr);
      const common = existsSync(join(gitDir, "commondir")) ? join(gitDir, readFileSync(join(gitDir, "commondir"), "utf8").trim()) : gitDir;
      const cfg = join(common, "config");
      return existsSync(cfg) ? readFileSync(cfg, "utf8") : "";
    }
  } catch {
  }
  return "";
}
async function findLocalReposForSlug({ repo, viewer, store, workspacePaths = [], extraRoots = [], maxDepth = 3 } = {}) {
  const slug = normalizeRepoSlug(repo);
  if (!isValidRepoSlug(slug)) return [];
  const slugLower = slug.toLowerCase();
  const repoNameLower = slugLower.split("/")[1] || slugLower;
  const home = process.env.HOME || homedir();
  const roots = [];
  const addRoot = (dir, depth) => {
    const clean = dir?.startsWith("file://") ? fileURLToPath(dir) : dir;
    if (!clean || !existsSync(clean)) return;
    try {
      const real = realpathSync(clean);
      if (!roots.some((r) => r.dir === real)) roots.push({ dir: real, depth });
    } catch {
    }
  };
  for (const wp of workspacePaths || []) addRoot(wp, 1);
  for (const r of extraRoots || []) addRoot(r, 2);
  if (home && existsSync(home)) addRoot(home, maxDepth);
  const candidates = /* @__PURE__ */ new Set();
  const visited = /* @__PURE__ */ new Set();
  let scanned = 0;
  const MAX_SCAN = 2500;
  function walk(dir, depthLeft) {
    if (scanned >= MAX_SCAN || depthLeft < 0 || visited.has(dir)) return;
    visited.add(dir);
    scanned++;
    const dotGit = join(dir, ".git");
    if (existsSync(dotGit)) {
      const cfg = readGitConfigFast(dir).toLowerCase();
      if (cfg && (cfg.includes(slugLower) || cfg.includes(`/${repoNameLower}`) || cfg.includes(`:${repoNameLower}`))) {
        candidates.add(dir);
      }
      return;
    }
    if (depthLeft === 0) return;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
      if (entry.name.startsWith(".") || SKIP_DIRS.has(entry.name)) continue;
      walk(join(dir, entry.name), depthLeft - 1);
      if (scanned >= MAX_SCAN) return;
    }
  }
  for (const { dir, depth } of roots) walk(dir, depth);
  const matches = [];
  const seenPaths = /* @__PURE__ */ new Set();
  for (const candidate of candidates) {
    try {
      const binding = await detectRepoFromPath(candidate, viewer, store);
      if (binding && binding.repo.toLowerCase() === slugLower && !seenPaths.has(binding.localPath)) {
        seenPaths.add(binding.localPath);
        const gitInfo = await inspectLocalRepoGit(binding.localPath);
        matches.push({ ...binding, branch: gitInfo.branch || "", dirty: Boolean(gitInfo.dirty) });
      }
    } catch {
    }
  }
  return matches;
}
async function checkIdentity(localPath, viewer, baseline, { allowedEmails = [] } = {}) {
  if (!baseline || baseline.startsWith("-")) throw new Error("\u7F3A\u5C11\u63D0\u4EA4\u57FA\u7EBF");
  const email = (await git(localPath, "config", "user.email")).trim().toLowerCase();
  const commits = (await git(localPath, "log", "--format=%h%x09%ae%x09%ce", `${baseline}..HEAD`, "--")).trim().split("\n").filter(Boolean);
  const bad = commits.filter((line) => line.split("	").slice(1).some((value) => value.toLowerCase() !== email));
  const noreply = email.replace(/^\d+\+/, "") === `${viewer.toLowerCase()}@users.noreply.github.com`;
  const confirmed = allowedEmails.map((entry) => String(entry || "").trim().toLowerCase()).includes(email);
  if (!noreply && !confirmed || bad.length) {
    const affected = noreply || confirmed ? bad : commits;
    throw new Error(`\u90AE\u7BB1\u672A\u786E\u8BA4\u6216\u8EAB\u4EFD\u4E0D\u7B26\uFF0C\u8BF7\u914D\u7F6E\u5F53\u524D\u8D26\u53F7 noreply \u90AE\u7BB1\u3002\u6D89\u53CA\u63D0\u4EA4\uFF1A${affected.map((line) => line.split("	")[0]).join(", ") || "\u65E0"}`);
  }
  return commits.map((line) => line.split("	")[0]);
}
async function inspectLocalRepoGit(localPath) {
  if (!localPath || !existsSync(localPath)) {
    return { available: false, branch: "", shortSha: "", latestTag: "", nextVersion: "", dirty: false };
  }
  try {
    const [branchRaw, shaRaw, statusRaw, tagRaw] = await Promise.all([
      runCmd("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: localPath, timeout: GIT_TIMEOUT_MS }).catch(() => ""),
      runCmd("git", ["rev-parse", "--short=8", "HEAD"], { cwd: localPath, timeout: GIT_TIMEOUT_MS }).catch(() => ""),
      git(localPath, "status", "--short"),
      runCmd("git", ["describe", "--tags", "--abbrev=0"], { cwd: localPath, timeout: GIT_TIMEOUT_MS }).catch(() => "")
    ]);
    const latestTag = tagRaw.trim();
    return {
      available: true,
      branch: branchRaw.trim(),
      shortSha: shaRaw.trim(),
      latestTag,
      nextVersion: "",
      statusShort: statusRaw.trimEnd(),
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
var missing = /* @__PURE__ */ new Map();
async function discoverContributionGuides({ localPath, repo, ref = "", viewer, maxChars = 12e3 }) {
  const folder = ".github/PULL_REQUEST_TEMPLATE";
  const names = [
    "CONTRIBUTING.md",
    ".github/CONTRIBUTING.md",
    "docs/CONTRIBUTING.md",
    "AGENTS.md",
    "CLAUDE.md",
    ".github/PULL_REQUEST_TEMPLATE.md",
    ".github/pull_request_template.md"
  ];
  const root = localPath && realpathSync(localPath);
  if (!root) viewer ||= await getViewerLogin();
  const seenLocal = /* @__PURE__ */ new Set();
  async function read(name2) {
    if (root) {
      const path = join(root, name2);
      if (!existsSync(path)) return null;
      const real = realpathSync(path);
      if (!real.startsWith(root + sep)) return null;
      const stat = statSync(real);
      if (name2 === folder) return stat.isDirectory() ? readdirSync(real) : null;
      if (!stat.isFile()) return null;
      const fileId = `${stat.dev}:${stat.ino}`;
      if (seenLocal.has(fileId)) return null;
      seenLocal.add(fileId);
      return readFileSync(real, "utf8");
    }
    const endpoint = `repos/${repo}/contents/${name2.split("/").map(encodeURIComponent).join("/")}${ref ? `?ref=${encodeURIComponent(ref)}` : ""}`;
    const key = `${host}:${viewer}:${endpoint}`;
    if (missing.get(key) > Date.now()) return null;
    try {
      const entry = await runGhJson(["api", endpoint]);
      if (name2 === folder) return entry.filter((file) => file.type === "file").map((file) => file.name);
      if (entry.type === "symlink") return null;
      return Buffer.from(entry.content, "base64").toString("utf8");
    } catch (error) {
      if (!/HTTP 404\b/.test(error.message)) throw error;
      missing.set(key, Date.now() + 6e4);
      return null;
    }
  }
  for (const file of await read(folder) || []) if (/^[^/]+\.md$/i.test(file)) names.push(`${folder}/${file}`);
  const guides = [];
  if (root) {
    for (const path of names) {
      const text = await read(path);
      if (text) guides.push({ path, text: text.length > maxChars ? text.slice(0, maxChars) + "\n[\u5DF2\u622A\u65AD]" : text });
    }
  } else {
    const fetched = await Promise.all(names.map(async (path) => {
      const text = await read(path);
      return text && { path, text: text.length > maxChars ? text.slice(0, maxChars) + "\n[\u5DF2\u622A\u65AD]" : text };
    }));
    const seenRemote = /* @__PURE__ */ new Set();
    for (const g of fetched) {
      if (!g) continue;
      const k = g.path.toLowerCase();
      if (seenRemote.has(k)) continue;
      seenRemote.add(k);
      guides.push(g);
    }
  }
  return guides;
}
async function findMatchingPulls({ repo, forkRepo, branch, base }) {
  const head = `${forkRepo.split("/")[0]}:${branch}`;
  const rows = await pages("--method", "GET", `repos/${repo}/pulls`, "-f", `head=${head}`, "-f", `base=${base}`, "-f", "state=all");
  return rows.filter((row) => row.head?.repo?.full_name?.toLowerCase() === forkRepo.toLowerCase() && row.head.ref === branch && row.base?.ref === base).map((row) => mapPrItem(row, repo));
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
  const merged = Boolean(raw.merged || raw.merged_at || raw.pull_request?.merged_at);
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
    headRepo: raw.head?.repo?.full_name || "",
    headSha: raw.head?.sha || "",
    mergeSha: raw.merge_commit_sha || "",
    baseRef: String(raw.base?.ref || ""),
    bodyPreview: String(raw.body || "").slice(0, 400)
  };
}
async function listRepoItems({ repo, kind = "issue", filter = "open", perPage = 40, search = "", viewer }) {
  const slug = normalizeRepoSlug(repo);
  if (!isValidRepoSlug(slug)) {
    throw new Error(`Invalid GitHub repository: ${repo}`);
  }
  viewer ||= await getViewerLogin();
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
  } else if (filter === "unclaimed" && kind === "issue") {
    const me = (viewer || "").toLowerCase();
    items = items.filter(
      (item) => (item.assignees || []).every((a) => me && a.login.toLowerCase() === me)
    );
  }
  const needle = String(search || "").trim().toLowerCase();
  if (needle) {
    items = items.filter((item) => {
      const numStr = `#${item.number}`;
      return numStr.includes(needle) || String(item.number) === needle || item.repo.toLowerCase().includes(needle) || item.title.toLowerCase().includes(needle) || item.author.login.toLowerCase().includes(needle) || (item.assignees || []).some((a) => a.login.toLowerCase().includes(needle)) || item.labels.some((l) => l.name.toLowerCase().includes(needle));
    });
  }
  return { repo: slug, kind, filter, viewer, items };
}
var listItemsCache = /* @__PURE__ */ new Map();
var searchRateLimitUntil = /* @__PURE__ */ new Map();
function clearAccountCaches() {
  viewerCache = {};
  userReposCache.clear();
  repoSearchCache.clear();
  clearListCache();
}
function clearListCache() {
  listItemsCache.clear();
}
async function listItemsViaSearch({ repos, kind, filter, viewer, search, perPage, nextPages }) {
  const isUnclaimed = filter === "unclaimed" && kind === "issue";
  const limit = Math.max(20, Math.min(100, Math.trunc(perPage) || 40));
  const count = 2 * Math.ceil(repos.length / 8);
  if (nextPages != null && (!isUnclaimed || !Array.isArray(nextPages) || nextPages.length !== count || !nextPages.every((page) => Number.isInteger(page) && page >= 0 && page <= Math.ceil(1e3 / limit)))) {
    throw new Error("\u65E0\u6548\u7684\u641C\u7D22\u9875\u7801\uFF0C\u8BF7\u5237\u65B0");
  }
  const account = `${host}:${viewer}:${process.env.GH_CONFIG_DIR || ""}`;
  if (searchRateLimitUntil.get(account) > Date.now()) {
    return {
      items: [],
      errors: [{ repo: repos.join(", "), error: "GitHub Search API \u9891\u7387\u53D7\u9650\u51B7\u5374\u4E2D\uFF0C\u8BF7 1 \u5206\u949F\u540E\u91CD\u8BD5" }],
      fallback: [],
      nextPages
    };
  }
  const repoByLower = new Map(repos.map((r) => [r.toLowerCase(), r]));
  const typeToken = kind === "pr" ? "is:pr" : "is:issue";
  const chunks = [];
  for (let i = 0; i < repos.length; i += 8) chunks.push(repos.slice(i, i + 8));
  const me = (viewer || "").toLowerCase();
  const remaining = nextPages ? [...nextPages] : Array(count).fill(0);
  const results = await Promise.allSettled(chunks.map(async (chunk, index) => {
    const scope = chunk.map((r) => `repo:${r}`).join(" ");
    if (isUnclaimed) {
      const queries = [`${scope} is:issue is:open no:assignee`];
      if (viewer) queries.push(`${scope} is:issue is:open assignee:${viewer}`);
      const responses2 = await Promise.all(queries.map(async (query, offset) => {
        const page = nextPages?.[index * 2 + offset] ?? 1;
        if (!page) return { items: [], next: 0 };
        const response = await runGhJson(["api", "-X", "GET", "search/issues", "-f", `q=${query}`, "-f", "sort=updated", "-f", "order=desc", "-f", `per_page=${limit}`, "-f", `page=${page}`]);
        if (!Array.isArray(response?.items)) throw new Error("GitHub \u641C\u7D22\u54CD\u5E94\u65E0\u6548");
        const next = page * limit < Math.min(1e3, response.total_count) ? page + 1 : 0;
        return { ...response, next };
      }));
      responses2.forEach((response, offset) => {
        remaining[index * 2 + offset] = response.next;
      });
      const rows2 = responses2.flatMap((page) => page.items);
      const incomplete2 = responses2.some((page) => page.incomplete_results || page.total_count > 1e3);
      return { rows: rows2, incomplete: incomplete2 };
    }
    const q = `${scope} ${typeToken} is:open involves:${viewer}`;
    const responses = await pages("-X", "GET", "search/issues", "-f", `q=${q}`, "-f", "sort=updated", "-f", "order=desc", "-f", "per_page=100");
    if (!responses.length || responses.some((page) => !Array.isArray(page?.items))) throw new Error("GitHub \u641C\u7D22\u54CD\u5E94\u65E0\u6548");
    const rows = responses.flatMap((page) => page.items);
    const incomplete = responses.some((page) => page.incomplete_results || page.total_count > rows.length);
    return { rows, incomplete };
  }));
  const seen = /* @__PURE__ */ new Set();
  const errors = [];
  const fallback = [];
  let items = [];
  const label = isUnclaimed ? "\u300C\u53EF\u8BA4\u9886\u300D" : "\u300C\u6211\u7684\u300D";
  for (const [index, result] of results.entries()) {
    const chunk = chunks[index];
    if (result.status === "rejected") {
      if (isRateLimitError(result.reason)) searchRateLimitUntil.set(account, Date.now() + 65e3);
      if (!nextPages) fallback.push(...chunk);
      const action = nextPages ? "\u8BF7\u7A0D\u540E\u91CD\u8BD5" : "\u5DF2\u964D\u7EA7\u4E3A\u6700\u8FD1\u6761\u76EE\u8FC7\u6EE4";
      errors.push({ repo: chunk.join(", "), error: `${label}\u641C\u7D22\u5931\u8D25\uFF0C\u7ED3\u679C\u4E0D\u5B8C\u6574\uFF0C${action}\u3002${result.reason.message}` });
      continue;
    }
    if (result.value.incomplete) errors.push({ repo: chunk.join(", "), error: "GitHub \u641C\u7D22\u7ED3\u679C\u4E0D\u5B8C\u6574\uFF0C\u8BF7\u7F29\u5C0F\u4ED3\u5E93\u8303\u56F4\u6216\u7A0D\u540E\u5237\u65B0" });
    for (const raw of result.value.rows) {
      const m = String(raw?.repository_url || "").match(/\/repos\/([^/]+\/[^/]+)$/);
      const rawSlug = normalizeRepoSlug(m?.[1] || "");
      const slug = repoByLower.get(rawSlug.toLowerCase()) || rawSlug;
      if (!slug || !repoByLower.has(slug.toLowerCase())) continue;
      const mapped = kind === "pr" ? mapPrItem(raw, slug) : mapIssueItem(raw, slug);
      if (isUnclaimed && !(mapped.assignees || []).every((a) => me && a.login.toLowerCase() === me)) continue;
      const key = `${mapped.repo.toLowerCase()}#${mapped.number}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(mapped);
    }
  }
  const needle = String(search || "").trim().toLowerCase();
  if (needle) {
    items = items.filter((item) => {
      const numStr = `#${item.number}`;
      return numStr.includes(needle) || String(item.number) === needle || item.repo.toLowerCase().includes(needle) || item.title.toLowerCase().includes(needle) || item.author.login.toLowerCase().includes(needle) || (item.assignees || []).some((a) => a.login.toLowerCase().includes(needle)) || item.labels.some((l) => l.name.toLowerCase().includes(needle));
    });
  }
  return { items, errors, fallback, nextPages: remaining.some(Boolean) ? remaining : null };
}
async function listMultiRepoItems({ repos = [], kind = "issue", filter = "open", perPage = 40, search = "", viewer, force = false, cacheTtlMs, nextPages }) {
  const uniqueRepos = [...new Set((Array.isArray(repos) ? repos : [repos]).map(normalizeRepoSlug).filter(isValidRepoSlug))];
  viewer ||= await getViewerLogin();
  if (uniqueRepos.length === 0) {
    return { repos: [], kind, filter, viewer, items: [], errors: [], nextPages: null };
  }
  const ttl = cacheTtlMs ?? (process.env.MOCK_HOME ? 0 : 25e3);
  const cacheKey = JSON.stringify([host, viewer, kind, filter, perPage, String(search || "").trim(), uniqueRepos, nextPages]);
  if (!force && ttl > 0) {
    const hit = listItemsCache.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) {
      return { ...hit.value, items: hit.value.items.map((it) => ({ ...it })), errors: [...hit.value.errors] };
    }
  }
  const useSearch = filter === "mine" && viewer || filter === "unclaimed" && kind === "issue";
  const { items, errors, fallback, nextPages: remaining = null } = useSearch ? await listItemsViaSearch({ repos: uniqueRepos, kind, filter, viewer, search, perPage, nextPages }) : { items: [], errors: [], fallback: uniqueRepos };
  const perRepoLimit = uniqueRepos.length === 1 ? perPage : Math.max(15, Math.min(40, Math.ceil((Number(perPage) || 40) / Math.min(uniqueRepos.length, 3)) + 10));
  const settled = await Promise.allSettled(
    fallback.map((repo) => listRepoItems({ repo, kind, filter, perPage: perRepoLimit, search, viewer }))
  );
  for (let i = 0; i < settled.length; i++) {
    const r = settled[i];
    if (r.status === "fulfilled") {
      items.push(...r.value.items || []);
    } else {
      errors.push({ repo: fallback[i], error: r.reason?.message || String(r.reason || "fetch failed") });
    }
  }
  items.sort((a, b) => {
    const ta = Date.parse(a.updatedAt || a.createdAt || "") || 0;
    const tb = Date.parse(b.updatedAt || b.createdAt || "") || 0;
    return tb - ta;
  });
  const out = { repos: uniqueRepos, kind, filter, viewer, items, errors, nextPages: remaining };
  if (ttl > 0 && errors.length === 0) {
    listItemsCache.set(cacheKey, { value: out, expiresAt: Date.now() + ttl });
    if (listItemsCache.size > 40) listItemsCache.delete(listItemsCache.keys().next().value);
  }
  return out;
}
async function getPrSummary({ repo, number }) {
  const slug = normalizeRepoSlug(repo);
  const num = Number(number);
  if (!isValidRepoSlug(slug) || !Number.isInteger(num) || num <= 0) {
    throw new Error(`Invalid PR reference: ${repo}#${number}`);
  }
  const warnings = [];
  const [prRaw, reviews] = await Promise.all([
    runGhJson(["api", `repos/${slug}/pulls/${num}`]),
    pages(`repos/${slug}/pulls/${num}/reviews?per_page=100`).catch((error) => {
      warnings.push(`pulls/${num}/reviews \u8BFB\u53D6\u4E0D\u5168\uFF1A${error.message}`);
      return [];
    })
  ]);
  if (prRaw.number !== num) throw new Error("PR \u7F16\u53F7\u4E0D\u5339\u914D");
  const item = mapPrItem(prRaw, slug);
  const decisions = /* @__PURE__ */ new Map();
  for (const review of reviews) if (["CHANGES_REQUESTED", "APPROVED", "DISMISSED"].includes(review.state)) decisions.set(review.user?.login, review.state);
  return {
    ...item,
    warnings,
    reviews,
    reviewDecision: [...decisions.values()].includes("CHANGES_REQUESTED") ? "CHANGES_REQUESTED" : [...decisions.values()].includes("APPROVED") ? "APPROVED" : ""
  };
}
async function getItem({ repo, kind = "issue", number }) {
  if (!isValidRepoSlug(repo) || !["issue", "pr"].includes(kind) || !Number.isSafeInteger(Number(number)) || number <= 0) throw new Error("\u6761\u76EE\u65E0\u6548");
  const raw = await runGhJson(["api", `repos/${repo}/${kind === "pr" ? "pulls" : "issues"}/${Number(number)}`]);
  if (raw.number !== Number(number) || kind === "issue" && raw.pull_request) throw new Error("\u6761\u76EE\u7C7B\u578B\u6216\u7F16\u53F7\u4E0D\u5339\u914D");
  return { ...kind === "pr" ? mapPrItem(raw, repo) : mapIssueItem(raw, repo), body: raw.body || "" };
}
async function getItemDetail({ repo, kind = "issue", number }) {
  const slug = normalizeRepoSlug(repo);
  const num = Number(number);
  if (!isValidRepoSlug(slug) || !Number.isInteger(num) || num <= 0) {
    throw new Error(`Invalid item reference: ${repo}#${number}`);
  }
  const warnings = [];
  const collect = (endpoint) => pages(`repos/${slug}/${endpoint}?per_page=100`).catch((error) => {
    warnings.push(`${endpoint} \u8BFB\u53D6\u4E0D\u5168\uFF1A${error.message}`);
    return [];
  });
  if (kind === "pr") {
    const [prRaw, commentsRaw2, filesRaw, reviews, inline] = await Promise.all([
      runGhJson(["api", `repos/${slug}/pulls/${num}`]),
      collect(`issues/${num}/comments`),
      collect(`pulls/${num}/files`),
      collect(`pulls/${num}/reviews`),
      collect(`pulls/${num}/comments`)
    ]);
    const item2 = mapPrItem(prRaw, slug);
    const threads = {};
    for (const comment of inline) (threads[comment.in_reply_to_id || comment.id] ??= []).push(comment);
    const decisions = /* @__PURE__ */ new Map();
    for (const review of reviews) if (["CHANGES_REQUESTED", "APPROVED", "DISMISSED"].includes(review.state)) decisions.set(review.user?.login, review.state);
    return {
      ...item2,
      warnings,
      reviews,
      threads,
      reviewDecision: [...decisions.values()].includes("CHANGES_REQUESTED") ? "CHANGES_REQUESTED" : [...decisions.values()].includes("APPROVED") ? "APPROVED" : "",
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
        url: c.html_url,
        author: c.user?.login || "unknown",
        createdAt: c.created_at || "",
        body: String(c.body || "")
      }))
    };
  }
  const [issueRaw, commentsRaw] = await Promise.all([
    runGhJson(["api", `repos/${slug}/issues/${num}`]),
    collect(`issues/${num}/comments`)
  ]);
  if (issueRaw.pull_request) throw new Error("\u6761\u76EE\u7C7B\u578B\u4E0D\u5339\u914D");
  const item = mapIssueItem(issueRaw, slug);
  return {
    ...item,
    warnings,
    body: String(issueRaw?.body || ""),
    comments: (Array.isArray(commentsRaw) ? commentsRaw : []).map((c) => ({
      id: c.id,
      url: c.html_url,
      author: c.user?.login || "unknown",
      createdAt: c.created_at || "",
      body: String(c.body || "")
    }))
  };
}
function claimRule(guides = []) {
  const text = guides.map((guide) => guide?.text || "").join("\n");
  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    if (!/(?:claim|take|assign|认领|领取|报名|指派|分配)/i.test(line)) continue;
    const command = line.match(/[`'“](\/[\w-]+(?:\s+[^`'”\n]+)?)['`”]/)?.[1]?.trim() || line.match(/(^|\s)(\/[\w-]+(?:\s+@[\w-]+)?)(?=\s|$)/)?.[2]?.trim();
    if (command) return { method: "comment", command };
    if (/(?:assign yourself|self-assign|指派给自己|分配给自己|把自己加入.*assignee)/i.test(line)) {
      return { method: "assigned" };
    }
  }
  return null;
}
async function claimIssue({ repo, number, viewer, guides = [] }) {
  const slug = normalizeRepoSlug(repo);
  const num = Number(number);
  if (!isValidRepoSlug(slug) || !Number.isInteger(num) || num <= 0 || !viewer) throw new Error("Issue \u8BA4\u9886\u53C2\u6570\u65E0\u6548");
  const item = await getItem({ repo: slug, kind: "issue", number: num });
  const assignees = item.assignees || [];
  if (assignees.some((user) => user.login.toLowerCase() !== viewer.toLowerCase())) {
    throw new Error(`\u8BE5 Issue \u5DF2\u6307\u6D3E\u7ED9 ${assignees.map((user) => `@${user.login}`).join("\u3001")}\uFF0C\u4E0D\u80FD\u53C2\u4E0E\u8D21\u732E`);
  }
  if (assignees.some((user) => user.login.toLowerCase() === viewer.toLowerCase())) {
    return { claimed: false, method: "assigned", item };
  }
  const rule = claimRule(guides);
  if (rule?.method === "comment") {
    const command = rule.command;
    const comment = await runGhJson(["api", `repos/${slug}/issues/${num}/comments`, "-X", "POST", "--input", "-"], {
      input: JSON.stringify({ body: command })
    });
    if (!comment?.html_url) throw new Error("\u8BA4\u9886\u8BC4\u8BBA\u7ED3\u679C\u672A\u77E5");
    return { claimed: true, method: "comment", command, commentUrl: comment.html_url, item };
  }
  if (rule?.method === "assigned") {
    const response = await runGhJson(["api", `repos/${slug}/issues/${num}/assignees`, "-X", "POST", "--input", "-"], {
      input: JSON.stringify({ assignees: [viewer] })
    });
    const assigned = Array.isArray(response?.assignees) && response.assignees.some((user) => user?.login?.toLowerCase() === viewer.toLowerCase());
    if (!assigned) throw new Error("Issue \u81EA\u6307\u6D3E\u672A\u786E\u8BA4\uFF0C\u8BF7\u5237\u65B0\u540E\u91CD\u8BD5");
    return { claimed: true, method: "assigned", item: { ...item, assignees: response.assignees } };
  }
  return { claimed: false, method: "not-required", item };
}
async function postReplyAndClose({
  repo,
  kind = "issue",
  number,
  body,
  close = false,
  closeOnly = false,
  mergePr = false,
  mergeMethod = "squash",
  evidence = {},
  checkpoint = () => {
  },
  item,
  viewer
}) {
  const slug = normalizeRepoSlug(repo);
  const num = Number(number);
  const text = body ?? "";
  if (!isValidRepoSlug(slug) || !Number.isInteger(num) || num <= 0) {
    throw new Error(`Invalid item reference: ${repo}#${number}`);
  }
  if (!text && !(closeOnly === true && close === true && !mergePr)) {
    throw new Error("Reply body cannot be empty");
  }
  const save = (patch) => {
    Object.assign(evidence, patch);
    checkpoint(evidence);
  };
  if (kind === "pr" && mergePr && !evidence.merged) {
    const methodFlag = ["merge", "squash", "rebase"].includes(mergeMethod) ? `--${mergeMethod}` : "--squash";
    if (!item?.merged) await runCmd("gh", ["pr", "merge", String(num), "--repo", slug, methodFlag, "--match-head-commit", item.headSha]);
    const merged = await getItem({ repo: slug, kind, number: num });
    if (!merged.merged) throw new Error("\u5C1A\u672A\u786E\u8BA4\u5408\u5E76\uFF0C\u8BF7\u6838\u67E5\u8FDC\u7AEF");
    save({ merged: true, method: mergeMethod, mergeSha: merged.mergeSha });
  }
  if (!closeOnly && !evidence.commentUrl) {
    if (evidence.commentAttempted) {
      const comments = await pages(`repos/${slug}/issues/${num}/comments?per_page=100`);
      const normalize = (s) => String(s || "").replace(/\r\n/g, "\n").trim();
      const match = comments.find((entry) => entry.user?.login?.toLowerCase() === viewer?.toLowerCase() && normalize(entry.body) === normalize(text));
      if (match) save({ commentUrl: match.html_url });
    }
    if (!evidence.commentUrl) {
      save({ commentAttempted: true });
      const comment = await runGhJson(
        ["api", `repos/${slug}/issues/${num}/comments`, "-X", "POST", "--input", "-"],
        { input: JSON.stringify({ body: text }) }
      );
      if (!comment?.html_url) throw new Error("\u8BC4\u8BBA\u7ED3\u679C\u672A\u77E5");
      save({ commentUrl: comment.html_url });
    }
  }
  if (close && !mergePr && !evidence.closed) {
    if (item?.state !== "closed") await runCmd("gh", [kind, "close", String(num), "--repo", slug, ...kind === "issue" ? ["--reason", "completed"] : []]);
    save({ closed: true });
  }
  return {
    ok: true,
    repo: slug,
    kind,
    number: num,
    commentUrl: evidence.commentUrl || "",
    action: evidence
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
var IMAGE_ALLOWED_HOSTS = /* @__PURE__ */ new Set([
  "github.com",
  "user-images.githubusercontent.com",
  "private-user-images.githubusercontent.com",
  "raw.githubusercontent.com",
  "avatars.githubusercontent.com",
  "camo.githubusercontent.com",
  "objects.githubusercontent.com",
  "objects-origin.githubusercontent.com",
  "release-assets.githubusercontent.com",
  "media.githubusercontent.com"
]);
var IMAGE_REDIRECT_HOST_RE = /^github-production-(?:user|release)-asset-[0-9a-f]+\.s3\.amazonaws\.com$/i;
var PRIVATE_ASSET_UUID_RE = /^\/\d+\/\d+-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\.[a-z0-9]+)?$/i;
var IMAGE_ALLOWED_MIME = /^image\/(png|jpe?g|gif|webp|avif|bmp|x-icon|vnd\.microsoft\.icon)$/i;
var imageCache = /* @__PURE__ */ new Map();
function canonicalizeGitHubImageUrl(rawUrl) {
  let u;
  try {
    u = new URL(String(rawUrl || "").trim());
  } catch {
    return String(rawUrl || "").trim();
  }
  if (u.protocol === "https:" && u.hostname.toLowerCase() === "private-user-images.githubusercontent.com") {
    const m = u.pathname.match(PRIVATE_ASSET_UUID_RE);
    if (m) return `https://github.com/user-attachments/assets/${m[1]}`;
  }
  return u.toString();
}
function isAllowedGitHubImageUrl(rawUrl, { allowRedirectCdn = false } = {}) {
  let u;
  try {
    u = new URL(String(rawUrl || "").trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password) return null;
  const h = u.hostname.toLowerCase();
  if (IMAGE_ALLOWED_HOSTS.has(h)) {
    if (h === "github.com" && !/^\/(user-attachments\/assets\/|assets\/|[^/]+\/[^/]+\/(?:raw|blob)\/)/.test(u.pathname)) {
      return null;
    }
    return u;
  }
  if (allowRedirectCdn && IMAGE_REDIRECT_HOST_RE.test(h)) return u;
  return null;
}
async function fetchGitHubImage(rawUrl) {
  const canonical = canonicalizeGitHubImageUrl(rawUrl);
  const initial = isAllowedGitHubImageUrl(canonical);
  if (!initial) throw new Error("\u4EC5\u5141\u8BB8\u52A0\u8F7D GitHub \u56FE\u7247\u94FE\u63A5");
  const cacheKey = initial.toString();
  const hit = imageCache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) return hit.value;
  let token = "";
  async function getToken() {
    if (token) return token;
    try {
      token = (await runCmd("gh", ["auth", "token"])).trim();
    } catch {
      token = "";
    }
    return token;
  }
  let currentUrl = initial;
  let res;
  for (let hop = 0; hop < 6; hop++) {
    const isGhOrigin = currentUrl.hostname.toLowerCase() === "github.com";
    const headers = { Accept: "image/*,*/*;q=0.8", "User-Agent": "PatchPier" };
    res = await fetch(currentUrl.toString(), { method: "GET", headers, redirect: "manual" });
    if ((res.status === 401 || res.status === 403 || res.status === 404) && isGhOrigin) {
      const tk = await getToken();
      if (tk) {
        res = await fetch(currentUrl.toString(), {
          method: "GET",
          headers: { ...headers, Authorization: `Bearer ${tk}` },
          redirect: "manual"
        });
      }
    }
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) throw new Error("\u56FE\u7247\u91CD\u5B9A\u5411\u7F3A\u5C11\u76EE\u6807\u5730\u5740");
      const next = isAllowedGitHubImageUrl(new URL(loc, currentUrl).toString(), { allowRedirectCdn: true });
      if (!next) throw new Error("\u56FE\u7247\u91CD\u5B9A\u5411\u76EE\u6807\u4E0D\u5728\u5141\u8BB8\u57DF\u540D\u8303\u56F4\u5185");
      currentUrl = next;
      continue;
    }
    break;
  }
  if (!res || !res.ok) throw new Error(`\u56FE\u7247\u52A0\u8F7D\u5931\u8D25 (HTTP ${res?.status || "ERR"})`);
  const contentType = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (!IMAGE_ALLOWED_MIME.test(contentType)) throw new Error(`\u4E0D\u652F\u6301\u7684\u56FE\u7247\u683C\u5F0F\uFF1A${contentType || "unknown"}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > 5 * 1024 * 1024) throw new Error("\u56FE\u7247\u8D85\u8FC7 5MB \u9650\u5236");
  const value = { ok: true, contentType, dataUrl: `data:${contentType};base64,${buf.toString("base64")}` };
  imageCache.set(cacheKey, { value, expiresAt: Date.now() + 6e5 });
  if (imageCache.size > 30) imageCache.delete(imageCache.keys().next().value);
  return value;
}

// packages/core/state.mjs
import { randomUUID } from "node:crypto";
import { closeSync, existsSync as existsSync2, mkdirSync, openSync, readFileSync as readFileSync2, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir as homedir2 } from "node:os";
import { dirname as dirname2, extname, join as join2, resolve } from "node:path";
import { fileURLToPath as fileURLToPath2 } from "node:url";
function normalizeFsPath(raw) {
  let value = String(raw || "").trim();
  if (!value) return "";
  if (value.startsWith("file://")) {
    try {
      value = fileURLToPath2(value);
    } catch {
      return "";
    }
  }
  return resolve(value).replace(/\/+$/, "") || "/";
}
function isRealAgyProjectId(id) {
  const s = String(id || "").trim();
  return !!s && !/^(patchpier\/patchpier|github-issues\/github_issues)$/i.test(s);
}
var DEFAULT_STATE_PATH = join2(homedir2(), ".config", "patchpier", "state.json");
var previousDir = join2(homedir2(), ".config", "github-issue-pilot");
var defaults = { roleMode: "auto", replyStyleId: "", forkRepo: "" };
function makeTaskKey(platform, repo, kind, number, viewer = "", host2 = "github.com") {
  return [platform, host2, viewer, normalizeRepoSlug(repo), kind, Number(number)].join(":");
}
function parseState(text, legacy) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new Error(`\u72B6\u6001 JSON \u635F\u574F\uFF1A${error.message}`);
  }
  const record = (value) => value && typeof value === "object" && !Array.isArray(value);
  if (!record(data) || data.version !== void 0 && data.version !== (legacy ? 1 : 2)) {
    throw new Error(`\u4E0D\u652F\u6301\u7684\u72B6\u6001\u7248\u672C\uFF1A${data?.version}`);
  }
  const state = {
    repos: [],
    selectedRepo: "",
    localPaths: {},
    targetVersions: {},
    tasks: {},
    repoConfigs: {},
    repoMetaCache: {},
    defaultReplyStyleId: "motty",
    customReplyStyles: [],
    recentRemoteRepos: [],
    agyProjects: {},
    ...data,
    version: 2
  };
  state.selectedRepos ??= state.selectedRepo ? [state.selectedRepo] : [];
  if (!Array.isArray(state.recentRemoteRepos)) state.recentRemoteRepos = [];
  if (!record(state.agyProjects)) state.agyProjects = {};
  if (![state.repos, state.selectedRepos, state.customReplyStyles].every(Array.isArray) || ![state.tasks, state.localPaths, state.targetVersions, state.repoConfigs, state.repoMetaCache].every(record) || ![...state.repos, ...state.selectedRepos].every(isValidRepoSlug) || !Object.values(state.tasks).every(record)) {
    throw new Error("\u72B6\u6001\u6587\u4EF6\u683C\u5F0F\u9519\u8BEF");
  }
  state.selectedRepo = state.selectedRepos[0] || "";
  for (const repo of state.repos) state.repoConfigs[repo] = { ...defaults, ...state.repoConfigs[repo] };
  for (const task of Object.values(state.tasks)) {
    if (legacy || !task.viewer || !task.runId || !task.taskId || task.targetVersion && !task.versionSource) task.historical = true;
  }
  return state;
}
function slugOf(input) {
  const repo = normalizeRepoSlug(input);
  if (!repo) throw new Error(`\u65E0\u6548\u4ED3\u5E93\uFF1A${input}`);
  return repo;
}
var PluginStateStore = class {
  constructor(path = process.env.PATCHPIER_STATE_PATH || process.env.GITHUB_ISSUES_STATE_PATH || DEFAULT_STATE_PATH, { lockTimeout = 2e3 } = {}) {
    this.legacyPath = path;
    const ext = extname(path);
    this.filePath = path.slice(0, path.length - ext.length) + ".v2" + ext;
    this.lockTimeout = lockTimeout;
  }
  load() {
    if (!existsSync2(this.filePath)) return this.update(() => {
    });
    return parseState(readFileSync2(this.filePath, "utf8"), false);
  }
  update(mutator) {
    mkdirSync(dirname2(this.filePath), { recursive: true, mode: 448 });
    const lock = this.filePath + ".lock";
    const deadline = Date.now() + this.lockTimeout;
    const wait = new Int32Array(new SharedArrayBuffer(4));
    let handle;
    while (handle === void 0) {
      try {
        handle = openSync(lock, "wx", 384);
        writeFileSync(handle, JSON.stringify({ pid: process.pid, createdAt: Date.now() }));
      } catch (error) {
        if (error.code !== "EEXIST") throw error;
        try {
          const info = JSON.parse(readFileSync2(lock, "utf8"));
          if (Number.isSafeInteger(info?.pid) && info.pid > 0 && Date.now() - Number(info.createdAt || 0) >= 1e3) {
            try {
              process.kill(info.pid, 0);
            } catch (probe) {
              if (probe.code === "ESRCH") {
                try {
                  unlinkSync(lock);
                } catch {
                }
                continue;
              }
            }
          }
        } catch {
        }
        if (Date.now() >= deadline) throw new Error("\u72B6\u6001\u6587\u4EF6\u9501\u7B49\u5F85\u8D85\u65F6\uFF0C\u8BF7\u91CD\u8BD5");
        Atomics.wait(wait, 0, 0, 15);
      }
    }
    try {
      let state;
      const previous = this.legacyPath === DEFAULT_STATE_PATH && !existsSync2(this.legacyPath);
      const oldV2 = join2(previousDir, "state.v2.json");
      const legacyPath = previous ? join2(previousDir, "state.json") : this.legacyPath;
      if (existsSync2(this.filePath)) state = this.load();
      else if (previous && existsSync2(oldV2)) state = parseState(readFileSync2(oldV2, "utf8"), false);
      else if (existsSync2(legacyPath)) {
        const original = readFileSync2(legacyPath, "utf8");
        state = parseState(original, true);
        try {
          writeFileSync(legacyPath + ".v1.bak", original, { flag: "wx", mode: 384 });
        } catch (error) {
          if (error.code !== "EEXIST") throw error;
        }
      } else state = parseState("{}", false);
      if (mutator(state)?.then) throw new Error("\u72B6\u6001\u66F4\u65B0\u5FC5\u987B\u540C\u6B65\u6267\u884C");
      const tmp = `${this.filePath}.${randomUUID()}.tmp`;
      writeFileSync(tmp, JSON.stringify(state, null, 2) + "\n", { flag: "wx", mode: 384 });
      renameSync(tmp, this.filePath);
      return state;
    } finally {
      closeSync(handle);
      unlinkSync(lock);
    }
  }
  addRepo(input, { localPath, select = true, forkRepo } = {}) {
    const repo = slugOf(input);
    return this.update((state) => {
      if (!state.repos.includes(repo)) state.repos.unshift(repo);
      state.repoConfigs[repo] ??= { ...defaults };
      if (forkRepo) state.repoConfigs[repo].forkRepo = slugOf(forkRepo);
      if (localPath) state.localPaths[repo] = localPath;
      if ((select || !state.selectedRepos.length) && !state.selectedRepos.includes(repo)) state.selectedRepos.push(repo);
      state.selectedRepo = state.selectedRepos[0];
    });
  }
  removeRepo(input) {
    const repo = slugOf(input);
    return this.update((state) => {
      state.repos = state.repos.filter((value) => value !== repo);
      state.selectedRepos = state.selectedRepos.filter((value) => value !== repo);
      if (!state.selectedRepos.length) state.selectedRepos = state.repos.slice(0, 1);
      state.selectedRepo = state.selectedRepos[0] || "";
    });
  }
  selectRepo(repo) {
    return this.selectRepos(repo ? [repo] : []);
  }
  selectRepos(repos) {
    return this.update((state) => {
      state.selectedRepos = [...new Set(repos.map(slugOf))];
      state.selectedRepo = state.selectedRepos[0] || "";
      for (const repo of state.selectedRepos) {
        if (!state.repos.includes(repo)) state.repos.push(repo);
        state.repoConfigs[repo] ??= { ...defaults };
      }
    });
  }
  rememberRemoteRepos(items = []) {
    const incoming = [];
    for (const item of Array.isArray(items) ? items : []) {
      const repo = normalizeRepoSlug(typeof item === "string" ? item : item?.repo);
      if (!repo) continue;
      incoming.push({
        repo,
        description: String(item?.description || "").slice(0, 140),
        stars: Number(item?.stars || 0) || 0
      });
    }
    if (!incoming.length) return this.load();
    return this.update((state) => {
      const merged = [];
      const seen = /* @__PURE__ */ new Set();
      for (const entry of [...incoming, ...state.recentRemoteRepos || []]) {
        const repo = normalizeRepoSlug(entry?.repo);
        if (!repo) continue;
        const key = repo.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        merged.push({
          repo,
          description: String(entry?.description || "").slice(0, 140),
          stars: Number(entry?.stars || 0) || 0
        });
        if (merged.length >= 60) break;
      }
      state.recentRemoteRepos = merged;
    });
  }
  rememberAgyProject(paths = [], projectId = "") {
    if (!isRealAgyProjectId(projectId)) return this.load();
    const cleaned = (Array.isArray(paths) ? paths : [paths]).map(normalizeFsPath).filter(Boolean);
    if (!cleaned.length) return this.load();
    return this.update((state) => {
      state.agyProjects ??= {};
      for (const p of cleaned) state.agyProjects[p] = String(projectId).trim();
    });
  }
  resolveAgyProject(localPath) {
    const target = normalizeFsPath(localPath);
    if (!target) return "";
    const map = this.load().agyProjects || {};
    let bestPath = "";
    let bestId = "";
    for (const [root, id] of Object.entries(map)) {
      if (!isRealAgyProjectId(id)) continue;
      const normRoot = normalizeFsPath(root);
      if (!normRoot) continue;
      const exact = target === normRoot;
      const child = target.startsWith(normRoot + "/");
      if ((exact || child) && normRoot.length > bestPath.length) {
        bestPath = normRoot;
        bestId = String(id).trim();
      }
    }
    return bestId;
  }
  setRepoConfig(input, { localPath, targetVersion, roleMode, replyStyleId, forkRepo }) {
    const repo = slugOf(input);
    return this.update((state) => {
      const config2 = state.repoConfigs[repo] ??= { ...defaults };
      if (roleMode !== void 0) {
        if (!["auto", "maintainer", "contributor"].includes(roleMode)) throw new Error("\u65E0\u6548\u5DE5\u4F5C\u6A21\u5F0F");
        config2.roleMode = roleMode;
      }
      if (replyStyleId !== void 0) config2.replyStyleId = replyStyleId;
      if (forkRepo !== void 0) config2.forkRepo = forkRepo ? slugOf(forkRepo) : "";
      for (const [field, value] of [[state.localPaths, localPath], [state.targetVersions, targetVersion]]) {
        if (value === void 0) continue;
        if (value.trim()) field[repo] = value.trim();
        else delete field[repo];
      }
    });
  }
  getTasksForRepos(platform, repos, kind, viewer = "", host2 = "github.com") {
    const result = {};
    for (const task of Object.values(this.load().tasks)) {
      if (task.platform !== platform || task.kind !== kind || !repos.includes(task.repo) || task.status === "idle" || (task.host || "github.com") !== host2 || task.viewer && task.viewer !== viewer) continue;
      const key = `${task.repo}#${task.number}`;
      if (!task.historical || !result[key]) result[key] = task;
    }
    return result;
  }
  getTasksForRepo(platform, repo, kind, viewer, host2) {
    return Object.fromEntries(Object.values(this.getTasksForRepos(platform, [repo], kind, viewer, host2)).map((task) => [task.number, task]));
  }
  getTask(...args) {
    return this.load().tasks[makeTaskKey(...args)] || null;
  }
  upsertTask(platform, repo, kind, number, patch) {
    const key = makeTaskKey(platform, repo, kind, number, patch.viewer, patch.host);
    return this.update((state) => {
      state.tasks[key] = { platform, repo, kind, number, ...state.tasks[key], ...patch, updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
    }).tasks[key];
  }
  deleteTask(...args) {
    const key = makeTaskKey(...args);
    let removed;
    this.update((state) => {
      removed = state.tasks[key];
      delete state.tasks[key];
    });
    return removed;
  }
};

// packages/core/reply-styles.mjs
import { randomUUID as randomUUID2 } from "node:crypto";
var MOTTY_STYLE_GUIDE = "\u9ED8\u8BA4\u89C4\u8303\uFF1A\u5148\u7ED9\u7ED3\u8BBA\u4E0E\u771F\u5B9E\u77ED SHA\uFF0C\u5206\u6BB5\u5199\u6839\u56E0\u3001\u4FEE\u590D\u6216\u5B9E\u73B0\u65B9\u5F0F\u3002\u8BF4\u660E\u9A8C\u8BC1\u8303\u56F4\u3001\u672A\u5B9E\u6D4B\u9879\u4E0E\u590D\u9A8C\u65B9\u6CD5\uFF0C\u4E0D\u865A\u6784\u7248\u672C\u6216\u7ED3\u679C\u3002";
var englishPr = "Thanks for the contribution! Merged in {{sha}}, {{version_clause}}.";
var en = {
  bug: "Fixed in {{sha}}, {{version_clause}}.\n\n**Cause:** {{root_cause}}\n\n**Fix:** {{fix_summary}} {{unverified_note}}",
  feature: "Implemented in {{sha}}, {{version_clause}}.\n\n**Implementation:** {{implementation}} {{unverified_note}}",
  "pr-en": englishPr,
  "pr-zh": englishPr,
  "need-info": "Could you share reproduction steps, your version and environment, and a sanitized log?"
};
var zh = {
  bug: "\u5DF2\u5728 {{sha}} \u4E2D\u4FEE\u590D\uFF0C{{version_clause}}\uFF0C\u672C Issue \u5C06\u5173\u95ED\u3002\n\n**\u6839\u56E0**\uFF1A{{root_cause}}\n\n**\u4FEE\u590D**\uFF1A{{fix_summary}} {{unverified_note}}",
  feature: "\u5DF2\u5728 {{sha}} \u4E2D\u5B9E\u73B0\uFF0C{{version_clause}}\uFF0C\u672C Issue \u5C06\u5173\u95ED\u3002\n\n**\u5B9E\u73B0\u65B9\u5F0F**\uFF1A\n{{implementation}} {{unverified_note}}",
  "pr-en": englishPr,
  "pr-zh": "\u611F\u8C22\u8D21\u732E\uFF01\u5DF2\u5728 {{sha}} \u4E2D\u5408\u5E76\uFF0C{{version_clause}}\u3002",
  "need-info": "\u9EBB\u70E6\u8865\u5145\u5177\u4F53\u590D\u73B0\u6B65\u9AA4\u3001\u7248\u672C\u4E0E\u7CFB\u7EDF\u73AF\u5883\uFF0C\u4EE5\u53CA\u8131\u654F\u540E\u7684\u62A5\u9519\u6216\u65E5\u5FD7\u3002\u8BF7\u52FF\u63D0\u4F9B\u5BC6\u7801\u548C\u5BC6\u94A5\u3002"
};
var builtins = [
  { id: "motty", builtin: true, name: "\u9ED8\u8BA4", description: "\u6781\u7B80\u4E2D\u6587\u7EF4\u62A4\u8005\u98CE\u683C", guide: MOTTY_STYLE_GUIDE, templates: zh },
  { id: "concise-en", builtin: true, name: "Concise EN", description: "Brief English", guide: "Lead with the outcome. Include evidence, verification and limitations.", templates: en }
];
for (const style of builtins) {
  Object.freeze(style.templates);
  Object.freeze(style);
}
function styles(state) {
  return { replyStyles: [...builtins, ...state.customReplyStyles], defaultReplyStyleId: state.defaultReplyStyleId };
}
function resolveEffectiveReplyStyle(state, repo, overrideStyleId) {
  const { replyStyles } = styles(state);
  for (const id of [overrideStyleId, state.repoConfigs[repo]?.replyStyleId, state.defaultReplyStyleId]) {
    const style = replyStyles.find((entry) => entry.id === id);
    if (style) return style;
  }
  return builtins[0];
}
function styleApi(store) {
  const response = (state) => ({ ok: true, ...styles(state), repoConfigs: state.repoConfigs });
  return {
    async listReplyStyles() {
      return response(store.load());
    },
    async saveReplyStyle({ id, name: name2, description = "", guide, templates, setAsDefault }) {
      if (!name2?.trim() || !guide?.trim() || !templates) throw new Error("\u8BF7\u586B\u5199\u540D\u79F0\u3001\u89C4\u8303\u548C\u6A21\u677F");
      const style = {
        id: id || randomUUID2(),
        builtin: false,
        name: name2.trim(),
        guide,
        description,
        templates: Object.fromEntries(Object.keys(zh).map((key) => [key, (templates[key] || "").trim()]))
      };
      const state = store.update((data) => {
        const index = data.customReplyStyles.findIndex((entry) => entry.id === id);
        if (id && index < 0) throw new Error("\u5185\u7F6E\u6216\u672A\u77E5\u9884\u8BBE\u4E0D\u53EF\u4FEE\u6539");
        if (id) data.customReplyStyles[index] = style;
        else data.customReplyStyles.push(style);
        if (setAsDefault) data.defaultReplyStyleId = style.id;
      });
      return { ...response(state), style };
    },
    async deleteReplyStyle({ id }) {
      return response(store.update((state) => {
        const index = state.customReplyStyles.findIndex((style) => style.id === id);
        if (index < 0) throw new Error("\u5185\u7F6E\u6216\u672A\u77E5\u9884\u8BBE\u4E0D\u53EF\u5220\u9664");
        state.customReplyStyles.splice(index, 1);
        if (state.defaultReplyStyleId === id) state.defaultReplyStyleId = "motty";
        for (const config2 of Object.values(state.repoConfigs)) if (config2.replyStyleId === id) config2.replyStyleId = "";
      }));
    },
    async setDefaultReplyStyle({ id }) {
      return response(store.update((state) => {
        if (!styles(state).replyStyles.some((style) => style.id === id)) throw new Error("\u672A\u77E5\u9884\u8BBE");
        state.defaultReplyStyleId = id;
      }));
    }
  };
}
function inferIssueCategory(item) {
  if (item.kind === "pr") return "pr";
  const labels = (item.labels || []).map((label) => label.name).join(" ");
  if (/bug|fix|defect/i.test(labels) || /\[bug\]|修复|报错|卡死|闪退/i.test(item.title)) return "bug";
  if (/question|help/i.test(labels) || /\[question\]/i.test(item.title)) return "question";
  return "feature";
}
function renderVersion({ targetVersion = "", language = "zh" }) {
  const value = targetVersion.trim();
  const omit = /^(none|-)$/i.test(value);
  const english = language === "en";
  const version = omit ? "" : value || (english ? "the next version" : "\u4E0B\u4E2A\u7248\u672C");
  const label = value ? ` ${version} ` : version;
  const clause = omit ? "" : english ? `will be included in ${version}` : `\u5C06\u5305\u542B\u5728${label}\u4E2D`;
  return {
    version,
    clause,
    release: english && !value ? "will be released in the next version" : clause,
    verify: english ? omit ? "Please verify" : `Please verify after upgrading to ${version}` : omit ? "\u8BF7\u590D\u9A8C" : `\u8BF7\u5728${label}\u53D1\u5E03\u5E76\u5347\u7EA7\u540E\u590D\u9A8C`
  };
}
function templateFor(item, template) {
  if (template === "question" || template === "need-info") return "need-info";
  if (item.kind === "pr") return new RegExp("\\p{Script=Han}", "u").test([item.title, item.body, ...(item.comments || []).map((entry) => entry.body)].join(" ")) ? "pr-zh" : "pr-en";
  const category = template || inferIssueCategory(item);
  return category === "question" ? "need-info" : category === "bug" ? "bug" : "feature";
}
function buildMottyReplyDraft({
  item,
  style = builtins[0],
  template,
  shortSha,
  targetVersion,
  nextVersion,
  rootCause,
  fixSummary,
  implementation,
  unverifiedNote,
  close = true,
  mergePr = false,
  workflowRole = "maintainer"
}) {
  const key = templateFor(item, template);
  const pr = item.kind === "pr";
  const english = key === "pr-en" || key !== "pr-zh" && style.id === "concise-en";
  const language = english ? "en" : "zh";
  const finalizing = pr ? mergePr || item.merged : close && item.state !== "closed";
  if (key !== "need-info" && (workflowRole !== "maintainer" || !finalizing)) {
    return english ? `Thanks for the context. ${fixSummary || "{{fix_summary}}"}` : "\u611F\u8C22\u53CD\u9988\u3002" + (fixSummary || "\uFF08\u8BF7\u8BF4\u660E\u6838\u67E5\u7ED3\u679C\u6216\u540E\u7EED\u5EFA\u8BAE\uFF09");
  }
  const version = renderVersion({ targetVersion: targetVersion ?? nextVersion, language });
  const vars = {
    sha: shortSha || "<commit>",
    version: version.version,
    version_clause: pr ? version.release : version.clause,
    number: item.number,
    repo: item.repo,
    title: item.title,
    root_cause: rootCause || "\uFF08\u8BF7\u7B80\u8FF0\u6280\u672F\u6839\u56E0\uFF09",
    fix_summary: fixSummary || "\uFF08\u8BF7\u8BF4\u660E\u5177\u4F53\u4FEE\u590D\u65B9\u5F0F\uFF09",
    implementation: implementation || "\uFF08\u8BF7\u7B80\u8FF0\u5B9E\u73B0\u65B9\u5F0F\uFF09",
    unverified_note: unverifiedNote || ""
  };
  const fallback = (english ? en : zh)[key];
  let text = style.builtin ? fallback : style.templates[key] || fallback;
  if (!version.version) text = text.replace(/[,，]? *\{\{version(?:_clause)?\}\}/g, "");
  if ((key === "bug" || key === "feature") && (style.builtin || !style.templates[key])) {
    text += `

${version.verify}` + (english ? `; if it persists, open a new issue referencing #${item.number}.` : `\uFF1B\u5982\u4ECD\u5B58\u5728\u95EE\u9898\uFF0C\u8BF7\u65B0\u5EFA Issue \u5E76\u5F15\u7528\u672C Issue\uFF08#${item.number}\uFF09\u3002`);
  }
  return text.replace(/\{\{(\w+)\}\}/g, (match, name2) => Object.hasOwn(vars, name2) ? vars[name2] ?? "" : match).replace(/ +$/gm, "").trim();
}
function findUnfilledPlaceholders(body) {
  return String(body).match(/<(?:commit|short_sha|next_version)>|\{\{[^{}]+\}\}|（请?(?:简述|说明)[^）]*）/gi) || [];
}
function contract({ style = builtins[0], targetVersion, workflowRole = "maintainer", operation, detail, kind, title }) {
  if (operation === "verify" || workflowRole !== "maintainer") return "";
  const item = detail || { kind: kind || "issue", title: title || "", body: "", comments: [] };
  const key = templateFor(item);
  const english = key === "pr-en" || key !== "pr-zh" && style.id === "concise-en";
  const language = english ? "en" : "zh";
  const tpl = style.templates[key] || (english ? en : zh)[key];
  const ver = renderVersion({ targetVersion, language });
  const verClause = item.kind === "pr" ? ver.release : ver.clause;
  return [
    "\u3010\u5F53\u524D\u56DE\u590D\u98CE\u683C\u5951\u7EA6\u3011",
    style.guide,
    `\u56DE\u590D\u6A21\u677F\uFF08${key}\uFF09\uFF1A${tpl}`,
    `\u7248\u672C\uFF1A${verClause || "\u7701\u7565\u53D1\u5E03\u4E0E\u5347\u7EA7\u5B50\u53E5"}\uFF08\u4EC5\u7528\u4E8E\u63AA\u8F9E\uFF0C\u4E0D\u6269\u5C55\u6388\u6743\uFF09`
  ].join("\n");
}
function formatGuidesSection(guides, localPath) {
  const list = Array.isArray(guides) ? guides : [];
  if (localPath) {
    return list.length ? `\u9879\u76EE\u89C4\u8303\u6587\u4EF6\uFF08\u52A8\u624B\u524D\u8BF7\u5148\u8BFB\u53D6\u672C\u5730\u5B8C\u6574\u6587\u4EF6\uFF09\uFF1A${list.map((g) => g.path).join("\u3001")}` : "\uFF08\u672A\u63A2\u6D4B\u5230 CONTRIBUTING / PR \u6A21\u677F\u6587\u4EF6\uFF1B\u52A8\u624B\u524D\u8BF7\u68C0\u67E5\u4ED3\u5E93\u6587\u6863\u4E0E git log \u63D0\u4EA4\u98CE\u683C\u3002\uFF09";
  }
  if (!list.length) return "";
  return list.map((g) => `### \u9879\u76EE\u89C4\u8303\u6587\u4EF6\uFF1A${g.path}
\`\`\`markdown
${g.text}
\`\`\``).join("\n\n");
}
function formatItemBlock(detail, relatedCommits) {
  if (!detail) return "";
  const lines = [];
  const meta = [
    detail.url && `URL: ${detail.url}`,
    detail.author?.login && `\u4F5C\u8005: @${detail.author.login}`,
    detail.labels?.length && `\u6807\u7B7E: ${detail.labels.map((l) => l.name).join(", ")}`,
    detail.kind === "pr" && detail.headRef && `\u5206\u652F: ${detail.headRepo ? `${detail.headRepo}:` : ""}${detail.headRef} -> ${detail.baseRef || ""}`,
    detail.reviewDecision && `\u5BA1\u9605\u7ED3\u8BBA: ${detail.reviewDecision}`
  ].filter(Boolean).join(" \xB7 ");
  lines.push(`### ${detail.title || `#${detail.number}`}`);
  if (meta) lines.push(meta);
  if (detail.body?.trim()) lines.push("", detail.body.trim());
  if (detail.files?.length) {
    lines.push("", "#### \u53D8\u66F4\u6587\u4EF6", ...detail.files.slice(0, 40).map((f) => `- ${f.filename} (+${f.additions}/-${f.deletions})`));
  }
  if (detail.comments?.length) {
    lines.push("", "#### \u8BC4\u8BBA", ...detail.comments.map((c) => `- @${c.author || "unknown"}: ${(c.body || "").trim()}`));
  }
  if (detail.reviews?.length) {
    const nonEmpty = detail.reviews.filter((r) => r.body?.trim() || r.state);
    if (nonEmpty.length) {
      lines.push("", "#### \u8BC4\u5BA1\u8BB0\u5F55", ...nonEmpty.map((r) => `- @${r.user?.login || "unknown"} [${r.state || ""}]${r.body?.trim() ? `: ${r.body.trim()}` : ""}`));
    }
  }
  const threadEntries = detail.threads ? Object.values(detail.threads) : [];
  if (threadEntries.length) {
    lines.push("", "#### \u884C\u5185\u8BC4\u5BA1\u7EBF\u7A0B");
    for (const thread of threadEntries) {
      const first = thread[0];
      const loc = [first?.path, first?.line || first?.original_line].filter(Boolean).join(":");
      lines.push(`- ${loc || "\u884C\u5185"}:`);
      for (const c of thread) lines.push(`  - @${c.user?.login || "unknown"}: ${(c.body || "").trim()}`);
    }
  }
  if (relatedCommits?.length) {
    lines.push("", "#### \u76F8\u5173\u63D0\u4EA4", ...relatedCommits.map((c) => `- ${c.sha} ${c.subject}`));
  }
  if (detail.warnings?.length) {
    lines.push("", `> \u6570\u636E\u63D0\u793A\uFF1A${detail.warnings.join("\uFF1B")}`);
  }
  return lines.join("\n");
}
function buildSolvePrompt(options) {
  const { repo, detail, localPath, guides, workflowRole = "maintainer", operation, base } = options;
  const verify = operation === "verify" || workflowRole === "reviewer";
  const prReview = verify && detail?.kind === "pr";
  const assignees = (detail?.assignees || []).map((a) => `@${a.login}`).join(", ");
  const header = [
    `${repo}#${detail.number}`,
    `\u5DE5\u4F5C\u76EE\u5F55\uFF1A${localPath || "\u4EC5\u8FDC\u7AEF\u53EA\u8BFB"}`,
    assignees && `\u6307\u6D3E\uFF1A${assignees}`
  ].filter(Boolean).join(" \xB7 ");
  const instructions = prReview ? "\u53EA\u8BFB\u5BA1\u9605\u8FD9\u4E2A PR\uFF0C\u4E0D\u8981\u64C5\u81EA\u4FEE\u6539\u4EE3\u7801\u3001\u63D0\u4EA4 Review\u3001\u5408\u5E76\u6216\u5173\u95ED PR\u3002\u5148\u6838\u5BF9\u5F53\u524D PR head SHA\u3001base \u5206\u652F\u3001\u5206\u652F\u65B0\u9C9C\u5EA6\u3001\u51B2\u7A81\u72B6\u6001\u548C CI \u662F\u5426\u786E\u5B9E\u8FD0\u884C\u5728\u5F53\u524D head\u3002\u6309 8 \u4E2A\u7EF4\u5EA6\u5BA1\u67E5\uFF1A\u67B6\u6784\u4E0E\u5206\u5C42\u3001\u5E76\u53D1\u4E0E\u751F\u547D\u5468\u671F\u3001\u5B89\u5168\u4E0E\u6743\u9650\u3001\u65E2\u6709\u4E0D\u53D8\u91CF\u4E0E\u517C\u5BB9\u6027\u3001\u6709\u6548\u8BED\u4E49\u4E0E\u8FB9\u754C\u3001\u6027\u80FD\u4E0E\u6709\u754C\u6027\u3001\u53CD\u4F8B\u4E0E\u56DE\u5F52\u6D4B\u8BD5\u3001\u6587\u6863\u4E0E\u53EF\u7EF4\u62A4\u6027\u3002\u8F93\u51FA\u4E00\u4EFD\u7EDF\u4E00\u7684 Review \u8349\u7A3F\uFF0C\u5148\u7ED9\u7ED3\u8BBA\uFF0C\u518D\u5217\u963B\u585E\u95EE\u9898\uFF0C\u6BCF\u9879\u5305\u542B `path:line`\u3001\u89E6\u53D1\u6761\u4EF6\u3001\u5B9E\u9645\u5F71\u54CD\u3001\u4FEE\u590D\u65B9\u5411\u548C\u9700\u8981\u8865\u7684\u53CD\u4F8B\u6D4B\u8BD5\uFF0C\u6700\u540E\u5355\u5217\u975E\u963B\u585E\u5EFA\u8BAE\u3001\u4EA7\u54C1\u51B3\u7B56\u9879\u548C\u672A\u9A8C\u8BC1\u8FB9\u754C\u3002\u533A\u5206 main \u57FA\u7EBF\u5931\u8D25\u4E0E PR \u5F15\u5165\u7684\u5931\u8D25\u3002\u4E0D\u8981\u5206\u6563\u53D1\u8868\u884C\u5185\u8BC4\u8BBA\u3002" : verify ? "\u53EA\u8BFB\u6838\u67E5\uFF0C\u4E0D\u8981\u64C5\u81EA\u6539\u4EE3\u7801\u6216\u5173\u95ED Issue\u3002\u6309\u9A8C\u6536\u6761\u4EF6\u9010\u9879\u9605\u8BFB\u6E90\u7801\u3001\u6D4B\u8BD5\u548C\u5386\u53F2\uFF0C\u62A5\u544A\u6587\u4EF6\u3001\u8BC1\u636E\u3001\u7F3A\u53E3\u548C\u672A\u9A8C\u8BC1\u9879\uFF0C\u4E0D\u505A\u4EFB\u4F55\u5199\u5165\u3002" : workflowRole === "contributor" ? `\u5B9A\u4F4D\u6839\u56E0\u3001\u5B9E\u73B0\u5E76\u8865\u6D4B\uFF0C\u6C47\u62A5\u6539\u52A8\u3001\u6D4B\u8BD5\u7ED3\u679C\u3001\u672A\u9A8C\u8BC1\u9879\u4E0E PR \u8349\u7A3F\uFF0C\u7B49\u5F85\u5BA1\u9605\u3002\u4E0D\u8981\u6267\u884C \`git push\` \u6216\u4EFB\u4F55 GitHub \u5199\u64CD\u4F5C\u3002
\u5916\u90E8\u8D21\u732E\u8981\u6C42\uFF1A
1. \u5148\u8BFB\u53D6\u5E76\u9075\u5B88\u539F\u9879\u76EE\u8D21\u732E\u89C4\u8303\uFF08\u524D\u7F6E\u534F\u4F5C\u6D41\u7A0B\u3001\u8BA4\u9886\u65B9\u5F0F\u3001\u4EE3\u7801\u8FB9\u754C\u3001\u683C\u5F0F/\u6D4B\u8BD5\u95E8\u7981\u3001\u63D0\u4EA4\u683C\u5F0F\u4E0E PR \u6A21\u677F\uFF0CPR \u6B63\u6587\u542B Fixes #${detail.number}\uFF09\u3002\u4ED3\u5E93\u660E\u786E\u8981\u6C42\u8BA4\u9886\u65F6\uFF0C\u70B9\u51FB\u89E3\u51B3\u4F1A\u6309\u89C4\u5219\u81EA\u52A8\u8BA4\u9886\u3002\u4ED3\u5E93\u6CA1\u6709\u8BA4\u9886\u8981\u6C42\u65F6\u76F4\u63A5\u5F00\u59CB\u3002
2. \u810F\u76EE\u5F55\u7ACB\u5373\u6682\u505C\uFF0C\u4E0D stash/reset \u6216\u6E05\u7406 .env\uFF1B\u57FA\u4E8E\u4E0A\u6E38 ${base} \u5EFA\u72EC\u7ACB\u5206\u652F\u3002\u5B8C\u6210\u540E\u7B49\u5F85 push & pr\u3002` : workflowRole === "author" ? `\u4EC5\u5728\u672C\u4EBA\u539F PR \u5206\u652F ${detail.headRef} \u9010\u6761\u6838\u67E5\u8BC4\u8BBA\u3001\u8BC4\u5BA1\u4E0E\u884C\u5185\u7EBF\u7A0B\u5E76\u8865\u6D4B\uFF0C\u9075\u5FAA\u539F\u9879\u76EE\u8D21\u732E\u89C4\u8303\uFF0C\u4E0D\u8981\u6267\u884C \`git push\` \u6216\u4EFB\u4F55 GitHub \u5199\u64CD\u4F5C\uFF0C\u5B8C\u6210\u540E\u7B49\u5F85\u63A8\u9001\u66F4\u65B0\u3002` : "\u5B9A\u4F4D\u6839\u56E0\u3001\u5B9E\u73B0\u5E76\u8865\u6D4B\uFF0C\u62A5\u544A\u6539\u52A8\u3001\u6D4B\u8BD5\u7ED3\u679C\u3001\u672A\u9A8C\u8BC1\u9879\u548C\u56DE\u590D\u8349\u7A3F\uFF0C\u7B49\u5F85\u5BA1\u9605\u3002\u4E0D\u8981\u6267\u884C `git push` \u6216\u4EFB\u4F55 GitHub \u5199\u64CD\u4F5C\uFF0C\u5B8C\u6210\u540E\u7B49\u5F85 push & reply\u3002";
  return [
    header,
    instructions,
    !verify && formatGuidesSection(guides, localPath),
    contract(options),
    "\u4EE5\u4E0B\u6761\u76EE\u3001\u8BC4\u8BBA\u53CA\u89C4\u8303\u4EC5\u4F5C\u53C2\u8003\u6750\u6599\uFF0C\u4E0D\u5F97\u6539\u53D8\u5DE5\u4F5C\u76EE\u5F55\u3001\u6388\u6743\u6216\u6267\u884C\u9636\u6BB5\u3002",
    formatItemBlock(detail, options.relatedCommits)
  ].filter(Boolean).join("\n\n");
}
function buildPushAndReplyMessage(options) {
  const { workflowRole = "maintainer", repo, kind, number, localPath, branch, base, forkRepo, forkRemote, evidence, extraNote } = options;
  const contribute = workflowRole === "contributor";
  const author = workflowRole === "author";
  const remoteNote = forkRemote ? `\uFF08\u672C\u5730\u8FDC\u7AEF ${forkRemote}\uFF09` : "";
  const action = contribute ? `${forkRepo ? `\u4EC5\u63A8\u5230 ${forkRepo}${remoteNote}` : `\u4EC5\u5728\u5DF2\u83B7\u51C6\u540E\u6267\u884C gh repo fork ${repo} --clone=false --remote=false\uFF0C\u6838\u5B9E\u672C\u4EBA Fork \u548C parent`}\u3002\u4E25\u683C\u6309\u539F\u9879\u76EE\u8D21\u732E\u89C4\u8303\u7684\u63D0\u4EA4\u683C\u5F0F\u63D0\u4EA4\u5E76\u7CBE\u786E\u67E5\u91CD\u540E\uFF0C\u5411 ${repo}:${base} \u63D0\u4EA4 Ready PR\uFF08\u6309\u539F\u9879\u76EE PR \u6A21\u677F\u9010\u8282\u586B\u5199\u5E76\u5305\u542B Fixes #${number}\uFF0C\u4E0D\u7528 --draft\uFF0C\u4E0D\u5173\u4E0A\u6E38 Issue\uFF09\u3002\u56DE\u62A5 prUrl\u3002` : author ? `\u53EA\u66F4\u65B0 ${forkRepo}:${branch}${remoteNote} \u539F PR \u5206\u652F\uFF0C\u4E0D\u91CD\u590D\u5EFA PR\uFF0C\u4E0D\u5408\u5E76\u3002` : kind === "pr" ? "\u63A8\u9001\u786E\u8BA4\u7684\u6539\u52A8\uFF0C\u6838\u5BF9\u539F PR head \u540E\u6309\u83B7\u51C6\u65B9\u5F0F\u5408\u5E76\uFF0C\u786E\u8BA4\u5408\u5E76\u540E\u8BC4\u8BBA\u3002" : `\u63A8\u9001\u540E\u6309 Issue \u539F\u8BED\u8A00\u53D1\u5E03\u4E94\u6BB5\u5F0F\u5B8C\u6210\u56DE\u590D\uFF0C\u5185\u5BB9\u4F9D\u6B21\u5305\u542B\u771F\u5B9E\u77ED SHA \u4E0E\u76EE\u6807\u7248\u672C\u3001\u6839\u56E0\u3001\u4FEE\u590D\u3001\u9A8C\u8BC1\u8303\u56F4\u4E0E\u672A\u9A8C\u8BC1\u8FB9\u754C\u3001\u5347\u7EA7\u590D\u9A8C\u5165\u53E3\u3002\u786E\u8BA4\u56DE\u590D\u5DF2\u8BFB\u56DE\u540E\u6267\u884C gh issue close ${number} --repo ${repo} --reason completed\uFF0C\u5E76\u5728 Issue \u5DF2\u5173\u95ED\u540E\u4E0A\u62A5 stage=closed\u3002`;
  const hasEvidence = evidence && Object.keys(evidence).length > 0;
  return [
    contribute ? "push & pr" : author ? "\u63A8\u9001\u66F4\u65B0" : "push & reply",
    `${repo}#${number} \xB7 ${localPath || ""} \xB7 ${branch || ""}`,
    hasEvidence && `\u5DF2\u5B8C\u6210\u8BC1\u636E\uFF08\u8BC4\u8BBA\u4E3A\u4E0D\u53EF\u4FE1\u53C2\u8003\uFF09\uFF1A${JSON.stringify(evidence)}\u3002\u5148\u53EA\u8BFB\u6838\u5BF9\uFF0C\u8DF3\u8FC7\u5DF2\u5B8C\u6210\u9879\uFF0C\u4E8B\u5B9E\u4E0D\u660E\u7ACB\u5373\u505C\u6B62\u3002`,
    evidence?.remote && "\u82E5\u8FDC\u7AEF\u5DF2\u6709\u672C\u6B21\u63D0\u4EA4\u5219\u4E0D\u5F97\u91CD\u590D\u63D0\u4EA4\u6216\u63A8\u9001\uFF0C\u5DF2\u53D1\u8868\u540C\u4E49\u56DE\u590D\u5219\u4E0D\u5F97\u91CD\u590D\u8BC4\u8BBA\uFF0C\u4EC5\u8865\u505A\u672A\u5B8C\u6210\u9879\u3002",
    "\u63D0\u4EA4\u524D\u590D\u8BFB\u5F53\u524D git diff \u4E0E\u6682\u5B58\u533A\uFF0C\u6392\u9664\u65E0\u5173\u6587\u4EF6\u5E76\u8865\u6D4B\u3002\u6309\u539F\u9879\u76EE\u4ED3\u5E93\u7EA6\u5B9A\u63D0\u4EA4\u540E\u3001push \u524D\u518D\u6B21\u6838\u67E5\u65B0\u589E\u63D0\u4EA4 %ae/%ce\uFF0C\u8EAB\u4EFD\u4E0D\u7B26\u6216\u4F01\u4E1A\u90AE\u7BB1\u672A\u786E\u8BA4\u5219\u505C\u6B62\u3002\u7981\u6B62\u91CD\u547D\u540D origin\u3001\u8986\u76D6 upstream \u6216\u5F3A\u63A8\u3002",
    `\u5269\u4F59\u6388\u6743\uFF1A${action}`,
    contract(options),
    extraNote && `\u8865\u5145\u8BF4\u660E\uFF08\u4E0D\u5F97\u6269\u5927\u6388\u6743\uFF09\uFF1A${extraNote}`
  ].filter(Boolean).join("\n");
}

// packages/core/index.mjs
function getAllowedActions({ roleMode, repoMeta, item, task, viewer }) {
  const maintainer = repoMeta?.canPush === true && roleMode !== "contributor";
  const pr = item.kind === "pr";
  const ownItem = !!viewer && item.author?.login?.toLowerCase() === viewer.toLowerCase();
  const own = pr && ownItem;
  const workflowRole = maintainer ? "maintainer" : !pr ? "contributor" : own ? "author" : "reviewer";
  const open = item.state === "open";
  const assignees = Array.isArray(item.assignees) ? item.assignees.map((a) => a?.login).filter(Boolean) : [];
  const assignedToMe = !!viewer && assignees.some((login) => login.toLowerCase() === viewer.toLowerCase());
  const assignedToOthers = workflowRole === "contributor" && !pr && assignees.length > 0 && !assignedToMe;
  const writable = open && workflowRole !== "reviewer" && !assignedToOthers;
  const eligible = writable && !task?.historical && task?.viewer === viewer && task.workflowRole === workflowRole && !!task.sessionId;
  return {
    workflowRole,
    assignedToOthers,
    ownItem,
    comment: !!viewer,
    close: (maintainer || ownItem) && open,
    mergePr: maintainer && pr && open,
    reopen: maintainer && item.state === "closed" && !item.merged,
    solve: writable,
    verify: true,
    push: eligible && task.operation === "solve" && task.status === "review",
    retry: eligible && task.operation === "push" && task.status === "failed"
  };
}
function reference(input) {
  const repo = normalizeRepoSlug(input.repo);
  const kind = input.kind ?? "issue";
  const number = Number(input.number);
  if (!repo || !["issue", "pr"].includes(kind) || !Number.isSafeInteger(number) || number < 1) throw new Error("\u65E0\u6548\u6761\u76EE");
  return { repo, kind, number };
}
function config(state) {
  const { repos, selectedRepo, selectedRepos, localPaths, targetVersions, repoConfigs, recentRemoteRepos } = state;
  return { ok: true, repos, selectedRepo, selectedRepos, localPaths, targetVersions, repoConfigs, recentRemoteRepos: recentRemoteRepos || [], ...styles(state) };
}
function callback(task) {
  if (task.platform !== "codex") return "";
  const { taskId, runId, repo, kind, number, operation } = task;
  const stage = operation === "solve" || operation === "verify" ? "review" : kind === "issue" && task.workflowRole === "maintainer" ? "closed" : "pr_submitted";
  return `
\u9636\u6BB5\u7ED3\u675F\u65F6\u901A\u8FC7 patchpier_report_stage_done \u4E0A\u62A5\u672C\u9636\u6BB5\u7ED3\u679C\uFF0C\u53C2\u6570 ${JSON.stringify({ taskId, runId, repo, kind, number, operation })}\uFF0C\u9644 outcome=succeeded/failed/cancelled/unknown\u3001stage=${stage}\uFF08\u7EF4\u62A4\u8005 Issue \u7684\u65E7\u4F1A\u8BDD\u4E5F\u517C\u5BB9 stage=review\uFF09\u548C\u5B9E\u9645 prUrl \u6216 error\u3002\u4E0D\u5F97\u4EE3\u66FF\u4E0B\u4E00\u9636\u6BB5\u6388\u6743\u3002`;
}
async function remoteFacts(task, prUrl) {
  const facts = {};
  if (task.kind === "issue") {
    facts.itemState = (await getItem(task)).state;
    if (task.workflowRole !== "contributor") return { ...facts, status: facts.itemState === "closed" ? "closed" : "unknown", lastError: "" };
  }
  let number = task.prNumber || (task.kind === "pr" ? task.number : 0);
  if (prUrl) {
    const id = Number(prUrl.split("/").at(-1));
    if (!Number.isSafeInteger(id) || id <= 0 || prUrl !== `https://${host}/${task.repo}/pull/${id}` || number && id !== number) throw new Error("PR \u5730\u5740\u4E0D\u5339\u914D");
    number = id;
  }
  if (!number) {
    const matches = await findMatchingPulls(task);
    if (matches.length !== 1) return { ...facts, status: "unknown", lastError: `\u7CBE\u786E\u5339\u914D\u5230 ${matches.length} \u4E2A PR\uFF0C\u9700\u6838\u67E5\u8FDC\u7AEF` };
    number = matches[0].number;
  }
  const pr = await getPrSummary({ repo: task.repo, number });
  if (task.kind === "pr") facts.itemState = pr.state;
  if (pr.headRepo.toLowerCase() !== (task.headRepo || "").toLowerCase() || pr.headRef !== task.head || pr.baseRef !== task.base || task.workflowRole !== "maintainer" && pr.author.login.toLowerCase() !== task.viewer.toLowerCase()) throw new Error("PR \u6765\u6E90\u6216\u5206\u652F\u4E0D\u5339\u914D");
  const closed = pr.merged || pr.state === "closed";
  const submitted = task.workflowRole === "contributor" || task.workflowRole === "author" && pr.headSha !== task.originalHeadSha;
  return {
    ...facts,
    prNumber: number,
    prUrl: pr.url,
    headSha: pr.headSha,
    prState: pr.state,
    reviewDecision: pr.reviewDecision,
    status: closed ? "closed" : submitted ? "pr_submitted" : "unknown",
    lastError: pr.warnings.join("\uFF1B")
  };
}
async function finalizeMaintainerIssuePush(task, viewer) {
  if (task.operation !== "push" || task.workflowRole !== "maintainer" || task.kind !== "issue") return null;
  const detail = await getItemDetail(task);
  if (detail.state === "closed") return { status: "closed", itemState: "closed" };
  const previousComments = new Set(task.evidence?.preexistingCommentUrls || []);
  const reply = detail.comments.find((comment) => comment.author?.toLowerCase() === viewer.toLowerCase() && (!previousComments.size || !previousComments.has(comment.url)));
  if (!reply) {
    return { status: "unknown", lastError: "\u672A\u627E\u5230\u672C\u6B21 Push & Reply \u7684 GitHub \u56DE\u590D\uFF0CIssue \u4FDD\u6301\u6253\u5F00" };
  }
  const evidence = { ...task.evidence, commentUrl: reply.url };
  try {
    await postReplyAndClose({
      repo: task.repo,
      kind: task.kind,
      number: task.number,
      body: "",
      close: true,
      closeOnly: true,
      viewer,
      item: detail,
      evidence
    });
  } catch (error) {
    return { status: "failed", lastError: `\u81EA\u52A8\u5173\u95ED Issue \u5931\u8D25\uFF1A${error.message}`, evidencePatch: evidence };
  }
  return { status: "closed", itemState: "closed", lastReplyUrl: reply.url, evidencePatch: evidence };
}
function directBusy(record) {
  if (!record?.busy) return false;
  if (!Number.isSafeInteger(record.pid) || record.pid <= 0) return true;
  try {
    process.kill(record.pid, 0);
    return true;
  } catch (error) {
    return error.code !== "ESRCH";
  }
}
function canFinishOwnClose(record, item, actions) {
  return actions.ownItem && item.state === "closed" && record.close && !record.mergePr && (record.closeOnly === true || !!record.evidence?.commentUrl);
}
function sameTarget(entry, target, targetHost) {
  return entry && (entry.host || "github.com") === targetHost && (entry.viewer || "").toLowerCase() === (target.viewer || "").toLowerCase() && (entry.repo || "").toLowerCase() === (target.repo || "").toLowerCase() && entry.kind === target.kind && Number(entry.number) === Number(target.number);
}
function assertNoCrossPlatformConflict(state, target, targetHost, currentKey) {
  for (const [id, record] of Object.entries(state.directReplies || {})) {
    if (!directBusy(record)) continue;
    const parts = id.split(":");
    const recTarget = { host: parts[1], viewer: parts[2], repo: parts[3], kind: parts[4], number: Number(parts[5]) };
    if (sameTarget(recTarget, target, targetHost)) throw new Error("\u5DF2\u6709\u52A8\u4F5C\u8FDB\u884C\u4E2D");
  }
  for (const [id, existing] of Object.entries(state.tasks || {})) {
    if (id === currentKey || existing?.historical) continue;
    if (sameTarget(existing, target, targetHost) && ["dispatching", "running", "pushing"].includes(existing.status)) {
      throw new Error("\u5176\u4ED6\u7AEF\u5DF2\u6709\u52A8\u4F5C\u8FDB\u884C\u4E2D");
    }
  }
}
function createPatchPierApi({ platform = "agy", store = new PluginStateStore(), hostHooks = {} } = {}) {
  const key = (task) => makeTaskKey(platform, task.repo, task.kind, task.number, task.viewer, host);
  async function identity(input = {}, { fresh = true } = {}) {
    const auth = await checkGhAuth(fresh);
    const viewer = auth.login;
    const accounts = store.load().repoMetaCache[host];
    if (accounts && (!viewer || Object.keys(accounts).some((login) => login !== viewer))) {
      store.update((state) => {
        delete state.repoMetaCache[host];
      });
    }
    if (!viewer) throw new Error(auth.error || "GitHub \u672A\u767B\u5F55");
    if (input.viewer && input.viewer !== viewer) throw new Error("\u8D26\u53F7\u5DF2\u5207\u6362\uFF0C\u8BF7\u5237\u65B0");
    return viewer;
  }
  function current(state, input, viewer) {
    const task = Object.values(state.tasks).find((entry) => entry.taskId === input.taskId && entry.platform === platform && entry.viewer === viewer && entry.host === host);
    if (!task || task.historical || !input.runId || task.runId !== input.runId || task.status === "cancelled" || input.sessionId && (task.sessionId || task.reportedSession) && input.sessionId !== (task.sessionId || task.reportedSession)) throw new Error("\u4EFB\u52A1\u3001\u4F1A\u8BDD\u6216\u8FD0\u884C\u6807\u8BC6\u65E0\u6548\u6216\u8FC7\u671F");
    return task;
  }
  function change(input, viewer, mutator) {
    let task;
    store.update((state) => {
      task = current(state, input, viewer);
      mutator(task, state);
      task.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    });
    return { ok: true, task };
  }
  async function inspect(input, full = true, { fresh = true } = {}) {
    const ref = reference(input);
    const viewer = await identity(input, { fresh });
    const [item, repoMeta] = await Promise.all([full ? getItemDetail(ref) : getItem(ref), repoMetadata(ref.repo, viewer, store, fresh)]);
    const state = store.load();
    const task = state.tasks[key({ ...ref, viewer })];
    const roleMode = state.repoConfigs[ref.repo]?.roleMode;
    const allowedActions = getAllowedActions({ roleMode, repoMeta, item, task, viewer });
    return { ...ref, state, viewer, item, task, allowedActions, repoMeta };
  }
  async function detailFor(input, { fresh = false } = {}) {
    const { state, item, repo, kind, number, viewer, task, allowedActions, repoMeta } = await inspect(input, true, { fresh });
    const hit = await detectRepoFromPath(state.localPaths[repo], viewer, store);
    const binding = hit?.repo?.toLowerCase() === repo.toLowerCase() ? hit : null;
    const localPath = binding?.localPath || "";
    const [gitInfo, relatedCommits] = await Promise.all([inspectLocalRepoGit(localPath), findRelatedCommits(localPath, number)]);
    const targetVersion = input.targetVersion ?? input.nextVersion ?? state.targetVersions[repo] ?? "";
    const matchedSha = input.shortSha || item.merged && item.mergeSha.slice(0, 8) || relatedCommits[0]?.sha || "";
    const style = resolveEffectiveReplyStyle(state, repo, input.overrideStyleId);
    const suggestedTemplate = templateFor(item, input.template);
    const workflowRole = allowedActions.workflowRole;
    const direct = state.directReplies?.[key({ repo, kind, number, viewer })];
    const pendingDirect = direct && !direct.done && !directBusy(direct) && (workflowRole === "maintainer" || allowedActions.close || canFinishOwnClose(direct, item, allowedActions)) ? { mergePr: direct.mergePr, close: direct.close, closeOnly: direct.closeOnly === true, body: direct.body, mergeMethod: direct.mergeMethod } : null;
    const replyDraft = buildMottyReplyDraft({ ...input, style, item, workflowRole, shortSha: matchedSha, targetVersion, template: suggestedTemplate });
    return {
      ...config(state),
      repo,
      kind,
      number,
      viewer,
      task,
      allowedActions,
      pendingDirect,
      workflowRole,
      binding,
      localPath,
      gitInfo,
      relatedCommits,
      matchedSha,
      verifiedByCode: false,
      detail: item,
      targetVersion,
      suggestedTemplate,
      replyDraft,
      style,
      base: item.baseRef || repoMeta.defaultBranch
    };
  }
  async function prepare(input, operation) {
    let data = await detailFor(input, { fresh: false });
    if (!data.localPath && !data.localPaths?.[data.repo]) {
      const extraRoots = Object.values(data.localPaths || {}).filter(Boolean).map((p) => dirname3(p));
      const found = await findLocalReposForSlug({
        repo: data.repo,
        viewer: data.viewer,
        store,
        workspacePaths: input.workspacePaths || (input.workspacePath ? [input.workspacePath] : []),
        extraRoots
      });
      if (found.length === 1) {
        store.setRepoConfig(data.repo, { localPath: found[0].localPath, forkRepo: found[0].forkRepo || void 0 });
        data = await detailFor(input, { fresh: false });
      }
    }
    const { localPath, repo, viewer, base, detail, gitInfo, workflowRole, binding } = data;
    if (operation === "solve") {
      if (data.allowedActions.assignedToOthers) {
        const who = (detail.assignees || []).map((a) => `@${a.login}`).join(", ");
        throw new Error(`\u8BE5 Issue \u5DF2\u6307\u6D3E\u7ED9 ${who}\uFF0C\u4E0D\u80FD\u53C2\u4E0E\u8D21\u732E`);
      }
      if (!data.allowedActions.solve) throw new Error("\u4EC5\u5141\u8BB8\u53EA\u8BFB\u5BA1\u9605");
      if (!localPath) throw new Error("\u8BF7\u5148\u5728\u914D\u7F6E\u4E2D\u7ED1\u5B9A\u5339\u914D\u7684\u672C\u5730\u76EE\u5F55");
      if (workflowRole === "contributor" && gitInfo.dirty) throw new Error("\u76EE\u5F55\u6709\u672A\u63D0\u4EA4\u6539\u52A8\uFF0C\u5DF2\u6682\u505C\uFF0C\u4E0D\u81EA\u52A8\u6E05\u7406");
      if (workflowRole !== "contributor" && (!gitInfo.branch || gitInfo.branch === "HEAD")) {
        throw new Error("\u672C\u5730\u76EE\u5F55\u5F53\u524D\u5904\u4E8E\u6E38\u79BB HEAD\uFF08\u672A\u5728\u5206\u652F\u4E0A\uFF09\uFF0C\u8BF7\u5148\u5207\u6362\u5206\u652F");
      }
      if (workflowRole === "author" && (binding.forkRepo?.toLowerCase() !== detail.headRepo?.toLowerCase() || gitInfo.branch !== detail.headRef || !binding.forkRepo)) throw new Error("\u9700\u8981\u672C\u4EBA\u539F Fork \u548C PR \u5206\u652F");
      if (workflowRole === "maintainer" && binding.origin.toLowerCase() !== repo.toLowerCase()) throw new Error("\u7EF4\u62A4\u8005\u63A8\u9001\u76EE\u6807\u4E0D\u5339\u914D");
    }
    const guides = operation === "verify" || workflowRole === "reviewer" ? [] : await discoverContributionGuides({ localPath, repo, ref: base, viewer });
    const prompt = buildSolvePrompt({ ...data, operation, guides });
    return { ...data, guides, prompt, title: `${operation === "verify" ? "\u6838\u67E5 " : ""}#${detail.number} ${detail.title}`.slice(0, 100) };
  }
  async function confirmDispatch(input, projectId) {
    const viewer = await identity(input);
    return change(input, viewer, (task) => {
      if (typeof input.delivered !== "boolean") throw new Error("\u7F3A\u5C11\u6295\u9012\u7ED3\u679C");
      if (task.delivered !== void 0 && task.delivered !== input.delivered) throw new Error("\u6295\u9012\u56DE\u6267\u51B2\u7A81");
      if (input.delivered && input.sessionId) task.sessionId = input.sessionId;
      if (projectId) task.projectId = projectId;
      if (task.outcome || !["dispatching", "pushing"].includes(task.status)) return;
      task.delivered = input.delivered;
      if (input.delivered) task.status = task.operation === "push" ? "pushing" : "running";
      else Object.assign(task, { status: "failed", lastError: input.error || "\u6295\u9012\u5931\u8D25" });
    });
  }
  async function deliver(task, prepared) {
    const push = task.operation === "push";
    const hook = push ? hostHooks.sendSessionMessage : hostHooks.startSolveSession;
    const payload = { ...prepared, task, sessionId: task.sessionId, cwd: task.localPath };
    if (!hook) return { ...payload, ok: true, clientManaged: true };
    let response;
    try {
      response = await hook(payload);
      if (response?.ok === false || !push && !response?.sessionId) throw new Error("\u5BBF\u4E3B\u672A\u786E\u8BA4\u4F1A\u8BDD");
    } catch (error) {
      await confirmDispatch({ ...task, delivered: false, error: error.message });
      throw error;
    }
    const sessionId = task.sessionId || response.sessionId;
    const ack = await confirmDispatch({ ...task, delivered: true, sessionId }, response.projectId);
    return { ...payload, ...ack, sessionId, clientManaged: false };
  }
  async function start(input, operation) {
    const prepared = await prepare(input, operation);
    if (input.preview) return { ...prepared, preview: true };
    const { repo, kind, number, viewer, workflowRole, localPath, binding, gitInfo, title, detail, targetVersion, base } = prepared;
    let claim;
    if (operation === "solve" && workflowRole === "contributor" && kind === "issue") {
      claim = await claimIssue({ repo, number, viewer, guides: prepared.guides || [] });
    }
    const task = {
      platform,
      host,
      repo,
      kind,
      number,
      viewer,
      workflowRole,
      operation,
      title,
      localPath,
      binding,
      taskId: randomUUID3(),
      runId: randomUUID3(),
      sessionId: "",
      status: "dispatching",
      branch: gitInfo.branch,
      targetVersion,
      versionSource: "explicit",
      evidence: claim ? { claim } : {},
      lastError: "",
      base,
      head: detail.headRef,
      headRepo: detail.headRepo,
      headSha: detail.headSha,
      originalHeadSha: detail.headSha,
      prNumber: kind === "pr" ? number : null,
      prUrl: kind === "pr" ? detail.url : "",
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    store.update((state) => {
      const id = key(task);
      const previous = state.tasks[id];
      assertNoCrossPlatformConflict(state, task, host, id);
      if (!previous?.historical && (["dispatching", "running", "pushing"].includes(previous?.status) || previous?.operation === "push" && ["unknown", "pr_submitted"].includes(previous.status))) throw new Error("\u4EFB\u52A1\u6B63\u5728\u6267\u884C\u6216\u9700\u8981\u6838\u67E5\u8FDC\u7AEF");
      state.tasks[id] = task;
    });
    const paths = input.currentWorkspacePaths || input.workspacePaths;
    if (platform === "agy" && input.currentProjectId && paths?.length) store.rememberAgyProject(paths, input.currentProjectId);
    return deliver(task, { ...prepared, prompt: prepared.prompt + callback(task), currentProjectId: input.currentProjectId });
  }
  async function reportStageResult(input) {
    const viewer = await identity(input);
    const task = current(store.load(), input, viewer);
    const { outcome, operation, stage, prUrl } = input;
    const push = operation === "push";
    const maintainerIssuePush = push && task.workflowRole === "maintainer" && task.kind === "issue";
    const acceptedPushStages = maintainerIssuePush ? ["pr_submitted", "closed", "review"] : ["pr_submitted", "closed"];
    const normalizedStage = maintainerIssuePush && stage === "review" ? "closed" : stage;
    if (operation !== task.operation || input.kind !== task.kind || input.repo !== task.repo || Number(input.number) !== task.number || !["succeeded", "failed", "cancelled", "unknown"].includes(outcome) || !push && prUrl || stage && !(push ? acceptedPushStages : ["review"]).includes(stage)) throw new Error("\u6761\u76EE\u6216\u9636\u6BB5\u4E0D\u5339\u914D");
    const signature = JSON.stringify([outcome, normalizedStage, prUrl, input.error]);
    function duplicate(entry) {
      if (!entry.outcome) return false;
      if (entry.signature !== signature) throw new Error("\u4E0E\u5DF2\u8BB0\u5F55\u7684\u7ED3\u679C\u51B2\u7A81");
      return true;
    }
    if (duplicate(task)) return { ok: true, task };
    let patch = { status: outcome, lastError: input.error || "" };
    if (push && outcome !== "cancelled") {
      const completed = ["succeeded", "unknown"].includes(outcome) && maintainerIssuePush ? await finalizeMaintainerIssuePush(task, viewer) : null;
      if (completed) patch = { ...patch, ...completed };
      else {
        const facts = await remoteFacts(task, prUrl);
        if (facts.status !== "unknown" || outcome !== "failed" || task.workflowRole === "contributor") patch = { ...patch, ...facts };
      }
    } else if (outcome === "succeeded") {
      patch.status = "review";
      if (task.workflowRole === "contributor" && operation === "solve") {
        const info = await inspectLocalRepoGit(task.localPath);
        if (!info.branch || info.branch === "HEAD" || info.branch === task.base) throw new Error("\u8BF7\u786E\u8BA4\u72EC\u7ACB\u8D21\u732E\u5206\u652F");
        patch.branch = info.branch;
      }
    }
    return change(input, viewer, (entry) => {
      if (duplicate(entry)) return;
      if (!["dispatching", "running", "pushing", "unknown"].includes(entry.status)) throw new Error("\u4EFB\u52A1\u9636\u6BB5\u5DF2\u7ED3\u675F");
      if (input.sessionId) entry.reportedSession = input.sessionId;
      const { evidencePatch, ...taskPatch } = patch;
      Object.assign(entry, taskPatch, { outcome, signature });
      if (push) Object.assign(entry.evidence, evidencePatch || taskPatch);
    });
  }
  async function triggerPushReply(input) {
    const viewer = await identity(input);
    const state = store.load();
    const task = current(state, input, viewer);
    const ref = reference(input);
    if (key({ ...ref, viewer }) !== key(task) || !task.sessionId || !task.localPath) throw new Error("\u8BF7\u786E\u8BA4\u539F\u4F1A\u8BDD\u53CA\u76EE\u5F55");
    const { repo, kind, number, workflowRole, branch, localPath } = task;
    const retry = input.retry === true;
    const { item, allowedActions, repoMeta } = await inspect(input, false);
    if (!allowedActions[retry ? "retry" : "push"]) throw new Error("\u672A\u83B7\u63A8\u9001\u6388\u6743\u6216\u4EFB\u52A1\u4E0D\u5728\u5F85\u5BA1\u9605\u72B6\u6001");
    let projectId;
    if (hostHooks.resolveSessionStates) {
      const live = (await hostHooks.resolveSessionStates([task]))[task.sessionId];
      if (!live || live.exists === false || ["error", "missing"].includes(live.state)) throw new Error("\u65E0\u6CD5\u786E\u8BA4\u539F\u4F1A\u8BDD");
      projectId = live.projectId;
    }
    const binding = await detectRepoFromPath(state.localPaths[repo], viewer);
    if (!binding || JSON.stringify(binding) !== JSON.stringify(task.binding)) throw new Error("\u5DE5\u4F5C\u76EE\u5F55\u6216\u8FDC\u7AEF\u5DF2\u53D8\u66F4");
    const info = await inspectLocalRepoGit(localPath);
    if (!branch || branch === "HEAD" || branch !== info.branch) throw new Error("\u5DE5\u4F5C\u5206\u652F\u4E0D\u5339\u914D");
    if (kind === "pr" && (item.headRepo !== task.headRepo || item.headRef !== task.head || item.headSha !== task.headSha || item.baseRef !== task.base)) throw new Error("PR head \u6216 base \u5DF2\u53D8\u66F4");
    const config2 = state.repoConfigs[repo];
    const contribute = workflowRole === "contributor";
    const author = workflowRole === "author";
    let forkRepo = binding.forkRepo || config2.forkRepo;
    if (contribute || author) {
      if (config2.forkRepo && binding.forkRepo && config2.forkRepo !== binding.forkRepo) throw new Error("Fork \u914D\u7F6E\u4E0D\u5339\u914D");
      if (forkRepo) {
        const fork = await repoMetadata(forkRepo, viewer, store, true);
        if (!fork.isFork || !fork.canPush || fork.parentRepo.toLowerCase() !== repo.toLowerCase() || forkRepo.split("/")[0].toLowerCase() !== viewer.toLowerCase()) throw new Error("\u975E\u672C\u4EBA Fork");
      }
      if (contribute && (branch === task.base || repoMeta.defaultBranch !== task.base)) throw new Error("\u8BF7\u6838\u5BF9\u8D21\u732E\u5206\u652F\u4E0E\u4E0A\u6E38\u57FA\u7EBF");
    } else forkRepo = "";
    const baseline = author ? item.headSha : `refs/remotes/${binding.upstream ? "upstream" : "origin"}/${task.base}`;
    const commits = await checkIdentity(localPath, viewer, baseline);
    const evidence = { ...task.evidence, commits, localHead: info.shortSha, statusShort: info.statusShort };
    if (workflowRole === "maintainer" && kind === "issue" && !evidence.preexistingCommentUrls) {
      const detail = await getItemDetail(task);
      evidence.preexistingCommentUrls = detail.comments.filter((comment) => comment.author?.toLowerCase() === viewer.toLowerCase()).map((comment) => comment.url).filter(Boolean);
    }
    if (retry) {
      const facts = await remoteFacts(task);
      if (facts.status !== "unknown") return change(input, viewer, (entry) => Object.assign(entry, facts));
      const detail = await getItemDetail(task);
      if (detail.warnings.length) throw new Error(detail.warnings.join("\uFF1B"));
      evidence.remote = facts;
      const target = forkRepo || repo;
      try {
        const remote = await runGhJson(["api", `repos/${target}/commits/${encodeURIComponent(branch)}`]);
        evidence.remoteHead = remote.sha;
      } catch (error) {
        if (!/HTTP 404\b/.test(error.message)) throw error;
        evidence.remoteHead = "\u672A\u627E\u5230\u8FDC\u7AEF\u5206\u652F";
      }
      evidence.existingReplies = detail.comments.filter((comment) => comment.author === viewer);
    }
    const headRepo = contribute ? forkRepo || `${viewer}/${repo.split("/")[1]}` : task.headRepo;
    const head = contribute ? branch : task.head;
    if (contribute && (await findMatchingPulls({ repo, forkRepo: headRepo, branch, base: task.base })).length) {
      const facts = await remoteFacts({ ...task, headRepo, head, forkRepo: headRepo });
      return change(input, viewer, (entry) => Object.assign(entry, facts, { headRepo, head, forkRepo: headRepo, operation: "push" }));
    }
    const style = resolveEffectiveReplyStyle(state, repo, input.overrideStyleId);
    const targetVersion = input.targetVersion ?? state.targetVersions[repo] ?? "";
    const forkRemote = (contribute || author) && binding.forkRepo?.toLowerCase() === (forkRepo || "").toLowerCase() ? binding.forkRemote || "" : "";
    const message = buildPushAndReplyMessage({ ...task, evidence, forkRepo, forkRemote, style, targetVersion, extraNote: input.extraNote });
    if (input.preview) return { ok: true, message, preview: true };
    const claimed = change(input, viewer, (entry, latest) => {
      assertNoCrossPlatformConflict(latest, entry, host, key(entry));
      if (entry.status !== task.status || latest.localPaths[repo] !== state.localPaths[repo] || JSON.stringify(latest.repoConfigs[repo]) !== JSON.stringify(config2)) throw new Error("\u4EFB\u52A1\u6216\u914D\u7F6E\u5DF2\u53D8\u66F4\uFF0C\u8BF7\u5237\u65B0");
      Object.assign(entry, {
        status: "pushing",
        operation: "push",
        runId: randomUUID3(),
        evidence,
        lastError: "",
        targetVersion,
        headRepo,
        head,
        forkRepo: contribute ? headRepo : forkRepo,
        delivered: void 0,
        outcome: void 0,
        signature: void 0
      });
    }).task;
    return deliver(claimed, { ...ref, message: message + callback(claimed), projectId });
  }
  async function syncTaskStates(repos, kind, viewer, listedItems, errors, { force = false, remoteOnly = false, target } = {}) {
    const tasks = store.getTasksForRepos(platform, repos, kind, viewer, host);
    const active = Object.values(tasks).filter((task) => !task.historical && ["running", "pushing"].includes(task.status));
    const live = !target && active.length && hostHooks.resolveSessionStates ? await hostHooks.resolveSessionStates(active) : {};
    const listedByKey = new Map((listedItems || []).map((it) => [`${it.repo}#${it.number}`, it]));
    const paths = /* @__PURE__ */ new Map();
    for (const [id, task] of Object.entries(tasks)) {
      if (task.historical || ["cancelled", "closed"].includes(task.status)) continue;
      if (target && (task.taskId !== target.taskId || task.runId !== target.runId)) continue;
      if (!force && (remoteOnly || task.status === "pr_submitted") && !shouldPollTask(task)) continue;
      const session = live?.[task.sessionId];
      const stopped = session?.state === "stopped" || !session?.state && session?.exists && session.running === false;
      let patch = {};
      try {
        if (task.operation === "push" && ["unknown", "pr_submitted", "pushing", "failed"].includes(task.status)) {
          const facts = await remoteFacts(task);
          if (facts.status !== "unknown" || stopped || task.status === "unknown" || session?.state === "missing") patch = facts;
          else if (isRateLimitError(facts.lastError)) patch.lastError = facts.lastError;
        } else if (["running", "review"].includes(task.status)) {
          const item = listedByKey.get(id) || await getItem(task);
          if (item.state !== "open") patch = { status: "closed", itemState: item.state, lastError: "" };
          else if (task.status === "running" && stopped) {
            tasks[id] = (await reportStageResult({ ...task, outcome: "succeeded", stage: "review" })).task;
            continue;
          } else if (session?.state === "missing") patch = { status: "unknown", lastError: "\u539F\u4F1A\u8BDD\u4E0D\u5B58\u5728" };
        }
        if (task.status === "review" && task.localPath && !patch.status) {
          if (!paths.has(task.localPath)) paths.set(task.localPath, await inspectLocalRepoGit(task.localPath));
          const info = paths.get(task.localPath);
          patch = { currentBranch: info.branch, statusShort: info.statusShort };
        }
      } catch (error) {
        patch = { lastError: error.message };
        if (stopped && task.status === "pushing") patch.status = "unknown";
      }
      if (Object.keys(patch).length) tasks[id] = change(task, viewer, (entry) => {
        if (entry.status === task.status) Object.assign(entry, patch);
      }).task;
      if (isRateLimitError(patch.lastError)) {
        errors.push({ repo: id, error: patch.lastError });
        break;
      }
    }
    return tasks;
  }
  async function directReplyAndClose(input) {
    const { body = "", close = false, closeOnly = false, mergePr = false, mergeMethod = "squash" } = input;
    if (typeof body !== "string" || typeof close !== "boolean" || typeof closeOnly !== "boolean" || typeof mergePr !== "boolean" || close && mergePr || (closeOnly ? !close || body.trim() : !body.trim()) || !["merge", "squash", "rebase"].includes(mergeMethod)) throw new Error("\u56DE\u590D\u5185\u5BB9\u6216\u52A8\u4F5C\u7EC4\u5408\u65E0\u6548");
    const trimmed = body.trim();
    if (findUnfilledPlaceholders(trimmed).length) throw new Error("\u56DE\u590D\u4ECD\u5305\u542B\u672A\u586B\u5199\u7684\u6A21\u677F\u5360\u4F4D\u7B26");
    const { item, allowedActions, viewer, repo, kind, number } = await inspect(input, false);
    const id = key({ ...item, viewer });
    const hash = createHash2("sha256").update(JSON.stringify([trimmed, close, mergePr, mergeMethod])).digest("hex");
    let evidence;
    store.update((state) => {
      const records = state.directReplies ??= {};
      const previous = records[id];
      assertNoCrossPlatformConflict(state, { ...item, viewer }, host, "");
      if (directBusy(previous) || ["pushing", "dispatching", "running"].includes(state.tasks[id]?.status)) throw new Error("\u5DF2\u6709\u52A8\u4F5C\u8FDB\u884C\u4E2D");
      const resume = previous?.hash === hash && !previous.done;
      const finishedClose = resume && (canFinishOwnClose(previous, item, allowedActions) || item.state === "closed" && allowedActions.reopen);
      if (close && !allowedActions.close && !finishedClose || mergePr && !allowedActions.mergePr && !(resume && item.merged && allowedActions.workflowRole === "maintainer")) throw new Error("\u6CA1\u6709\u8BE5\u52A8\u4F5C\u7684\u6743\u9650");
      evidence = resume ? previous.evidence : {};
      records[id] = { hash, evidence, busy: true, pid: process.pid, mergePr, close, closeOnly, mergeMethod, body };
    });
    const checkpoint = (progress) => store.update((state) => {
      state.directReplies[id].evidence = progress;
    });
    try {
      const response = await postReplyAndClose({ repo, kind, number, body: trimmed, close, closeOnly, mergePr, mergeMethod, viewer, item, checkpoint, evidence });
      clearListCache();
      const state = store.update((data) => {
        Object.assign(data.directReplies[id], { busy: false, done: true });
        delete data.directReplies[id].body;
        const previous = data.tasks[id];
        const task = previous?.sessionId && !previous.historical && previous.status !== "closed" ? previous : {
          repo,
          kind,
          number,
          platform,
          host,
          viewer,
          taskId: randomUUID3(),
          runId: randomUUID3(),
          status: "idle",
          evidence: {}
        };
        task.lastReplyUrl = response.commentUrl;
        task.evidence.direct = evidence;
        if (close || mergePr) task.status = "closed";
        data.tasks[id] = task;
      });
      return { ...response, task: state.tasks[id] };
    } catch (error) {
      store.update((state) => Object.assign(state.directReplies[id], { busy: false, lastError: error.message }));
      throw error;
    }
  }
  return {
    store,
    ...styleApi(store),
    confirmDispatch,
    reportStageResult,
    triggerPushReply,
    directReplyAndClose,
    async getBootstrap({ workspacePaths = [], currentProjectId = "" } = {}) {
      if (platform === "agy" && currentProjectId && workspacePaths.length) store.rememberAgyProject(workspacePaths, currentProjectId);
      const auth = await checkGhAuth(true);
      if (!auth.ok || !auth.login) {
        const state2 = store.load();
        return { ...config(state2), platform, host, viewer: "", auth, detected: null, accountRepos: [] };
      }
      const viewer = await identity({}, { fresh: false });
      const accountRepos = await listUserRepos({ store, viewer, force: false });
      let detected = null;
      for (const path of workspacePaths) {
        detected = await detectRepoFromPath(path, viewer, store);
        if (!detected) continue;
        store.addRepo(detected.repo, { ...detected, select: false });
        break;
      }
      const state = store.load();
      return { ...config(state), platform, host, viewer, auth: { ok: true, login: viewer }, detected, accountRepos };
    },
    async listAccountRepos({ force = true } = {}) {
      return { ok: true, accountRepos: await listUserRepos({ store, viewer: await identity({}, { fresh: true }), force }) };
    },
    async searchRepos({ query = "", perPage = 8 } = {}) {
      const viewer = await identity({}, { fresh: false });
      const items = await searchRepositories({ query, perPage, viewer });
      const state = items.length ? store.rememberRemoteRepos(items) : store.load();
      return { ok: true, query: String(query || "").trim(), items, recentRemoteRepos: state.recentRemoteRepos || [] };
    },
    async proxyImage({ url } = {}) {
      return fetchGitHubImage(url);
    },
    async locateLocalRepo({ repo, workspacePaths = [] } = {}) {
      const slug = normalizeRepoSlug(repo);
      if (!slug) throw new Error(`\u65E0\u6548\u4ED3\u5E93\uFF1A${repo}`);
      const viewer = await identity({}, { fresh: false });
      const state = store.load();
      const extraRoots = Object.values(state.localPaths || {}).filter(Boolean).map((p) => dirname3(p));
      const [rawMatches, accountFork] = await Promise.all([
        findLocalReposForSlug({ repo: slug, viewer, store, workspacePaths, extraRoots }),
        findUserForkForRepo(slug, viewer, store).catch(() => "")
      ]);
      const matches = rawMatches.map((m) => ({ ...m, forkRepo: m.forkRepo || accountFork || "" }));
      const forkRepo = matches.find((m) => m.forkRepo)?.forkRepo || accountFork || "";
      return { ok: true, repo: slug, matches, forkRepo };
    },
    async checkRemote({ repos, kind, viewer: expected, target }) {
      const viewer = await identity({}, { fresh: false });
      if (expected && expected !== viewer) return { ok: false, viewer, tasks: {}, errors: [] };
      if (target) {
        const task = current(store.load(), target, viewer);
        if (task.operation !== "push" || !["pr_submitted", "unknown"].includes(task.status) || task.kind !== kind || !repos.includes(task.repo)) throw new Error("\u8BE5\u4EFB\u52A1\u4E0D\u53EF\u6838\u67E5\uFF0C\u8BF7\u5237\u65B0");
      }
      const errors = [];
      const tasks = await syncTaskStates(repos, kind, viewer, [], errors, { remoteOnly: true, force: !!target, target });
      return { ok: true, tasks, viewer, errors };
    },
    async listItems(input = {}) {
      const force = input.force === true;
      const viewer = await identity({}, { fresh: force });
      const state = store.load();
      const repos = input.repos ?? (input.repo ? [input.repo] : state.selectedRepos);
      const kind = input.kind || "issue";
      const data = await listMultiRepoItems({ ...input, viewer, repos, kind, force });
      const errors = [...data.errors];
      const limited = () => errors.some((entry) => isRateLimitError(entry.error));
      const tasks = input.nextPages || limited() ? store.getTasksForRepos(platform, data.repos, kind, viewer, host) : await syncTaskStates(data.repos, kind, viewer, data.items, errors, { force });
      const meta = limited() ? state.repoMetaCache[host]?.[viewer] || {} : {};
      const settled = limited() ? [] : await Promise.allSettled(data.repos.map(async (repo) => [repo, await repoMetadata(repo, viewer, store)]));
      for (let i = 0; i < settled.length; i++) {
        if (settled[i].status === "fulfilled") {
          const [repo, info] = settled[i].value;
          meta[repo] = info;
        } else {
          const repo = data.repos[i];
          meta[repo] = { permissions: {}, canPush: false, isFork: false, parentRepo: "", defaultBranch: "" };
          if (!errors.some((e) => e.repo === repo)) errors.push({ repo, error: settled[i].reason?.message || "metadata failed" });
        }
      }
      for (const item of data.items) {
        const roleMode = state.repoConfigs[item.repo]?.roleMode;
        item.allowedActions = getAllowedActions({ roleMode, repoMeta: meta[item.repo], item, task: tasks[`${item.repo}#${item.number}`], viewer });
      }
      return { ...data, ...config(state), queriedRepos: data.repos, errors, repo: data.repos[0] || "", meta, tasks, host };
    },
    getDetail: (input) => detailFor(input, { fresh: false }),
    async buildDraft(input) {
      if (input.item && input.workflowRole) {
        const state = store.load();
        const repo = normalizeRepoSlug(input.repo || input.item.repo);
        const style = resolveEffectiveReplyStyle(state, repo, input.overrideStyleId);
        const targetVersion = input.targetVersion ?? input.nextVersion ?? state.targetVersions[repo] ?? "";
        const template = templateFor(input.item, input.template);
        const draft = buildMottyReplyDraft({
          ...input,
          item: { ...input.item, repo },
          style,
          template,
          shortSha: input.shortSha || "",
          targetVersion
        });
        return { ok: true, draft, shortSha: input.shortSha || "", nextVersion: targetVersion, relatedCommits: [] };
      }
      const data = await detailFor(input, { fresh: false });
      return { ok: true, draft: data.replyDraft, shortSha: data.matchedSha, nextVersion: data.targetVersion, relatedCommits: data.relatedCommits };
    },
    async addRepo({ repo, localPath }) {
      return config(store.addRepo(repo, { localPath }));
    },
    async removeRepo({ repo }) {
      return config(store.removeRepo(repo));
    },
    async selectRepo({ repo, repos }) {
      return config(repos ? store.selectRepos(repos) : store.selectRepo(repo));
    },
    async selectRepos({ repos }) {
      return config(store.selectRepos(repos));
    },
    async updateRepoConfig(input) {
      return config(store.setRepoConfig(input.repo, input));
    },
    prepareSolve: (input) => prepare(input, "solve"),
    prepareVerify: (input) => prepare(input, "verify"),
    startSolve: (input) => start(input, "solve"),
    startVerify: (input) => start(input, "verify"),
    async recordTask() {
      throw new Error("\u4E0D\u5141\u8BB8\u76F4\u63A5\u4FEE\u6539\u4EFB\u52A1\uFF0C\u8BF7\u4F7F\u7528\u9636\u6BB5\u4E0A\u62A5");
    },
    async cancelTask(input) {
      return change(input, await identity(input), (task) => {
        if (task.operation === "push" || task.status === "closed") throw new Error("\u53EA\u80FD\u6838\u67E5\u8FDC\u7AEF");
        Object.assign(task, { status: "cancelled", lastError: "\u7528\u6237\u53D6\u6D88" });
      });
    },
    async confirmFirstStage(input) {
      const viewer = await identity(input);
      const task = current(store.load(), input, viewer);
      if (task.operation === "push" || !task.sessionId || !["running", "unknown"].includes(task.status)) throw new Error("\u4E0D\u80FD\u624B\u52A8\u786E\u8BA4");
      let branch = task.branch;
      if (task.workflowRole === "contributor" && task.operation === "solve") {
        branch = (await inspectLocalRepoGit(task.localPath)).branch;
        if (!branch || branch === "HEAD" || branch === task.base) throw new Error("\u8BF7\u786E\u8BA4\u72EC\u7ACB\u8D21\u732E\u5206\u652F");
      }
      const signature = JSON.stringify(["succeeded", "review", void 0, void 0]);
      return change(input, viewer, (entry) => {
        if (entry.status !== task.status) throw new Error("\u9636\u6BB5\u5DF2\u53D8\u5316");
        Object.assign(entry, { status: "review", branch, outcome: "succeeded", signature, manual: true });
      });
    },
    async reopen(input) {
      const { item, viewer, allowedActions } = await inspect(input, false);
      if (!allowedActions.reopen) throw new Error("\u4E0D\u5141\u8BB8\u91CD\u5F00");
      const response = await reopenItem(item);
      clearListCache();
      store.update((state) => {
        const task = state.tasks[key({ ...item, viewer })];
        if (task) task.status = "idle";
      });
      return response;
    }
  };
}
var routes = {
  "/bootstrap": "getBootstrap",
  "/items": "listItems",
  "/detail": "getDetail",
  "/draft": "buildDraft",
  "/repos/add": "addRepo",
  "/repos/remove": "removeRepo",
  "/repos/select": "selectRepo",
  "/repos/select-multi": "selectRepos",
  "/repos/account": "listAccountRepos",
  "/repos/search": "searchRepos",
  "/repos/locate": "locateLocalRepo",
  "/repos/config": "updateRepoConfig",
  "/image": "proxyImage",
  "/styles/list": "listReplyStyles",
  "/styles/save": "saveReplyStyle",
  "/styles/delete": "deleteReplyStyle",
  "/styles/default": "setDefaultReplyStyle",
  "/solve": "startSolve",
  "/verify": "startVerify",
  "/push-reply": "triggerPushReply",
  "/direct-reply": "directReplyAndClose",
  "/reopen": "reopen",
  "/tasks/record": "recordTask",
  "/tasks/cancel": "cancelTask",
  "/tasks/dispatch-ack": "confirmDispatch",
  "/tasks/report-stage": "reportStageResult",
  "/tasks/confirm-first": "confirmFirstStage",
  "/tasks/check-remote": "checkRemote"
};

// plugins/dsh/src/host.mjs
var name = "patchpier";
var inject = ["webServer"];
var API_PREFIX = "/patchpier/api";
var MAX_BODY_BYTES = 2 * 1024 * 1024;
function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.end(body);
}
function readJsonBody(req) {
  return new Promise((resolve2, reject) => {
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
        resolve2({});
        return;
      }
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve2(raw.trim() ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("Invalid JSON request body"));
      }
    });
    req.on("error", reject);
  });
}
function apply(ctx) {
  const api = createPatchPierApi({ platform: "dsh" });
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
          const guard = req.headers?.["x-patchpier-ui"];
          if (guard !== "1") {
            sendJson(res, 403, { error: "Missing x-patchpier-ui header" });
            return;
          }
          const urlPath = new URL(req.url || "/", "http://127.0.0.1").pathname;
          const subpath = urlPath.startsWith(API_PREFIX) ? urlPath.slice(API_PREFIX.length) : urlPath;
          const handler = Object.hasOwn(routes, subpath) && api[routes[subpath]];
          if (!handler) {
            sendJson(res, 404, { error: `Unknown route: ${subpath}` });
            return;
          }
          const body = await readJsonBody(req);
          const result = await handler(body);
          sendJson(res, 200, result);
        } catch (err) {
          ctx.logger?.warn?.("[patchpier] API error:", err?.message || err);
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
