import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, realpathSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { isRateLimitError } from './polling.mjs';

const execFileAsync = promisify(execFile);

const GH_TIMEOUT_MS = 25_000;
const GIT_TIMEOUT_MS = 10_000;
const MAX_BUFFER = 8 * 1024 * 1024;

const pending = new Map();
export const host = process.env.GH_HOST || 'github.com';

export function normalizeRepoSlug(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';
  // Support full GitHub URLs like https://github.com/owner/repo(.git) or git@github.com:owner/repo.git
  const url = raw.match(/^(?:https:\/\/|ssh:\/\/git@|git@)([\w.-]+)[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?(?:\/.*)?$/i);
  const slug = url && url[1].toLowerCase() === host ? url[2] : raw;
  return isValidRepoSlug(slug) ? slug : '';
}

export function isValidRepoSlug(repo) {
  return typeof repo === 'string' && /^[\w][\w.-]*\/(?!\.{1,2}$)[\w.-]+$/.test(repo);
}

async function runCmd(bin, args, { cwd, timeout = GH_TIMEOUT_MS, input } = {}) {
  try {
    const child = execFileAsync(bin, args, {
      cwd,
      timeout,
      maxBuffer: MAX_BUFFER,
      env: {
        ...process.env,
        GH_PROMPT_DISABLED: '1',
        GH_NO_UPDATE_NOTIFIER: '1',
        NO_COLOR: '1',
      },
    });
    if (input !== undefined && child.child?.stdin) {
      child.child.stdin.write(input);
      child.child.stdin.end();
    }
    const { stdout } = await child;
    return stdout;
  } catch (err) {
    const stderr = String(err?.stderr || '').trim();
    const stdout = String(err?.stdout || '').trim();
    const detail = stderr || stdout || err?.message || 'command failed';
    throw new Error(`${bin} ${args[0] || ''} failed: ${detail.split('\n')[0]}`);
  }
}

export async function runGhJson(args, opts = {}) {
  const out = await runCmd('gh', args, opts);
  const trimmed = out.trim();
  if (!trimmed) return null;
  return JSON.parse(trimmed);
}

function authScope() {
  const env = process.env;
  const config = env.GH_CONFIG_DIR || join(env.XDG_CONFIG_HOME || (process.platform === 'win32' && env.APPDATA) || join(homedir(), '.config'), 'gh');
  const stat = statSync(join(config, 'hosts.yml'), { throwIfNoEntry: false, bigint: true });
  const tokens = [env.GH_TOKEN, env.GITHUB_TOKEN, env.GH_ENTERPRISE_TOKEN, env.GITHUB_ENTERPRISE_TOKEN];
  return `${host}|${config}|${stat?.mtimeNs}|${stat?.ino}|${createHash('sha256').update(tokens.join('\0')).digest('hex')}`;
}

let viewerCache = {};
export async function getViewerLogin(fresh = false) {
  const scope = authScope();
  if (!fresh && viewerCache.scope === scope && viewerCache.expiresAt > Date.now()) {
    return viewerCache.login;
  }
  try {
    const login = (await runCmd('gh', ['api', 'user', '--jq', '.login'])).trim();
    if (!/^[\w-]+$/.test(login)) throw new Error('GitHub 未登录');
    if (scope !== authScope()) throw new Error('GitHub 账号已切换，请刷新');
    if (viewerCache.scope !== scope || viewerCache.login !== login) clearAccountCaches();
    viewerCache = { scope, login, expiresAt: Date.now() + 60_000 };
    return login;
  } catch (error) {
    clearAccountCaches();
    throw error;
  }
}

export async function checkGhAuth(fresh = true) {
  try {
    const login = await getViewerLogin(fresh);
    return { ok: Boolean(login), login };
  } catch (err) {
    return { ok: false, login: '', error: err.message };
  }
}

async function pages(...args) {
  const data = await runGhJson(['api', ...args, '--paginate', '--slurp']);
  if (!Array.isArray(data)) throw new Error('GitHub 分页响应不完整');
  return data.flat();
}

function metadata(raw) {
  const permissions = raw.permissions || {};
  return { permissions, canPush: [permissions.admin, permissions.maintain, permissions.push].includes(true),
    isFork: Boolean(raw.fork), parentRepo: raw.parent?.full_name || '', defaultBranch: raw.default_branch || '', fetchedAt: Date.now() };
}

function cache(store, viewer, entries) {
  store?.update(state => {
    const accounts = state.repoMetaCache[host] ??= {};
    Object.assign(accounts[viewer] ??= {}, entries);
  });
}

const userReposCache = new Map();
export async function listUserRepos({ store, viewer, force = false } = {}) {
  viewer ||= await getViewerLogin();
  const cacheKey = `${host}|${viewer}|${process.env.MOCK_HOME || ''}`;
  const cached = userReposCache.get(cacheKey);
  if (!force && !process.env.MOCK_HOME && cached && cached.expiresAt > Date.now()) {
    return cached.list;
  }
  const raw = await pages('user/repos?affiliation=owner,collaborator,organization_member&sort=pushed&per_page=100');
  const list = raw.filter(entry => isValidRepoSlug(entry.full_name)).map(entry => ({
    repo: entry.full_name, private: Boolean(entry.private), fork: Boolean(entry.fork), ...metadata(entry),
    openIssuesCount: Number(entry.open_issues_count || 0), pushedAt: entry.pushed_at || entry.updated_at || '',
  }));
  cache(store, viewer, Object.fromEntries(list.map(entry => [entry.repo, entry])));
  userReposCache.set(cacheKey, { list, expiresAt: Date.now() + 180_000 });
  return list;
}

const repoSearchCache = new Map();
export async function searchRepositories({ query, perPage = 8, viewer } = {}) {
  const q = String(query || '').trim();
  if (q.length < 2) return [];
  const limit = Math.max(1, Math.min(20, Number(perPage) || 8));
  const cacheKey = `${host}:${viewer || await getViewerLogin()}:${limit}:${q.toLowerCase()}`;
  const cached = repoSearchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.items;
  const raw = await runGhJson([
    'api', '--method', 'GET', 'search/repositories',
    '-f', `q=${q}`,
    '-f', `per_page=${limit}`,
    '-f', 'sort=stars',
  ]);
  const items = (Array.isArray(raw?.items) ? raw.items : [])
    .filter(entry => isValidRepoSlug(entry?.full_name))
    .map(entry => ({
      repo: entry.full_name,
      private: Boolean(entry.private),
      fork: Boolean(entry.fork),
      openIssuesCount: Number(entry.open_issues_count || 0),
      stars: Number(entry.stargazers_count || 0),
      description: String(entry.description || '').slice(0, 120),
    }));
  repoSearchCache.set(cacheKey, { items, expiresAt: Date.now() + 30_000 });
  if (repoSearchCache.size > 50) repoSearchCache.delete(repoSearchCache.keys().next().value);
  return items;
}

export async function repoMetadata(repo, viewer, store, fresh = false) {
  if (!isValidRepoSlug(repo)) throw new Error('无效仓库');
  const previous = store?.load().repoMetaCache[host]?.[viewer]?.[repo];
  if (!fresh && previous && Object.keys(previous.permissions).length && Date.now() - previous.fetchedAt < 180000) return previous;
  const key = `${host}:${viewer}:${repo}`;
  if (!pending.has(key)) pending.set(key, runGhJson(['api', `repos/${repo}`]).then(raw => {
    if (raw.full_name?.toLowerCase() !== repo.toLowerCase()) throw new Error('仓库身份不匹配');
    return metadata(raw);
  }).finally(() => pending.delete(key)));
  const result = await pending.get(key);
  cache(store, viewer, { [repo]: result });
  return result;
}

const git = (cwd, ...args) => runCmd('git', args, { cwd, timeout: GIT_TIMEOUT_MS });

export async function detectRepoFromPath(dirPath, viewer, store) {
  const dir = dirPath?.startsWith('file://') ? fileURLToPath(dirPath) : dirPath;
  if (!dir || !existsSync(dir)) return null;
  let localPath;
  try {
    localPath = realpathSync((await git(dir, 'rev-parse', '--show-toplevel')).trim());
  } catch {
    return null;
  }
  const names = (await git(localPath, 'remote')).trim().split('\n');
  async function remote(name) {
    if (!names.includes(name)) return '';
    const urls = await Promise.all([[], ['--push']].map(flags => git(localPath, 'remote', 'get-url', ...flags, '--all', name)));
    const slugs = urls.map(url => {
      const raw = url.trim();
      if (!/^(?:https:\/\/|ssh:\/\/git@|git@)[\w.-]+[:/][\w.-]+\/[\w.-]+\/?$/.test(raw)) return '';
      return normalizeRepoSlug(raw);
    });
    return slugs[0] && slugs[0] === slugs[1] ? slugs[0] : null;
  }
  const [origin, upstream] = await Promise.all(['origin', 'upstream'].map(remote));
  if (!origin || upstream === null) return null;
  viewer ||= await getViewerLogin();
  const own = origin.split('/')[0].toLowerCase() === viewer.toLowerCase();
  const meta = own ? await repoMetadata(origin, viewer, store) : null;
  const parent = meta?.isFork && meta.canPush ? meta.parentRepo : '';
  if (upstream && (!parent || upstream.toLowerCase() !== parent.toLowerCase())) return null;
  const targetRepo = parent || origin;
  let forkRepo = parent ? origin : '';
  let forkRemote = parent ? 'origin' : '';
  if (!forkRepo) {
    for (const extraName of names.filter(n => n && n !== 'origin' && n !== 'upstream')) {
      const slug = await remote(extraName).catch(() => null);
      if (!slug || slug.split('/')[0].toLowerCase() !== viewer.toLowerCase()) continue;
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

export async function findUserForkForRepo(repo, viewer, store) {
  const slug = normalizeRepoSlug(repo);
  if (!isValidRepoSlug(slug)) return '';
  viewer ||= await getViewerLogin();
  const repoName = slug.split('/')[1];
  const candidate = `${viewer}/${repoName}`;
  if (candidate.toLowerCase() !== slug.toLowerCase()) {
    try {
      const meta = await repoMetadata(candidate, viewer, store);
      if (meta?.isFork && meta.canPush && meta.parentRepo?.toLowerCase() === slug.toLowerCase()) {
        return candidate;
      }
    } catch {}
  }
  const cached = store?.load()?.repoMetaCache?.[host]?.[viewer] || {};
  for (const [full, meta] of Object.entries(cached)) {
    if (full.split('/')[0].toLowerCase() === viewer.toLowerCase() &&
        meta?.isFork && meta.canPush && meta.parentRepo?.toLowerCase() === slug.toLowerCase()) {
      return full;
    }
  }
  return '';
}

const SKIP_DIRS = new Set([
  'node_modules', '.git', 'Library', 'Applications', 'Movies', 'Music', 'Pictures', 'Public',
  'Downloads', 'Trash', '.Trash', 'dist', 'build', 'target', 'vendor', 'venv', '.venv', '__pycache__',
]);

function readGitConfigFast(dir) {
  try {
    const dotGit = join(dir, '.git');
    const st = statSync(dotGit);
    if (st.isDirectory()) {
      const cfg = join(dotGit, 'config');
      return existsSync(cfg) ? readFileSync(cfg, 'utf8') : '';
    }
    if (st.isFile()) {
      const ptr = readFileSync(dotGit, 'utf8').match(/^gitdir:\s*(.+)$/m)?.[1]?.trim();
      if (!ptr) return '';
      const gitDir = ptr.startsWith('/') ? ptr : join(dir, ptr);
      const common = existsSync(join(gitDir, 'commondir'))
        ? join(gitDir, readFileSync(join(gitDir, 'commondir'), 'utf8').trim())
        : gitDir;
      const cfg = join(common, 'config');
      return existsSync(cfg) ? readFileSync(cfg, 'utf8') : '';
    }
  } catch {}
  return '';
}

export async function findLocalReposForSlug({ repo, viewer, store, workspacePaths = [], extraRoots = [], maxDepth = 3 } = {}) {
  const slug = normalizeRepoSlug(repo);
  if (!isValidRepoSlug(slug)) return [];
  const slugLower = slug.toLowerCase();
  const repoNameLower = slugLower.split('/')[1] || slugLower;
  const home = process.env.HOME || homedir();

  const roots = [];
  const addRoot = (dir, depth) => {
    const clean = dir?.startsWith('file://') ? fileURLToPath(dir) : dir;
    if (!clean || !existsSync(clean)) return;
    try {
      const real = realpathSync(clean);
      if (!roots.some(r => r.dir === real)) roots.push({ dir: real, depth });
    } catch {}
  };

  for (const wp of workspacePaths || []) addRoot(wp, 1);
  for (const r of extraRoots || []) addRoot(r, 2);
  if (home && existsSync(home)) addRoot(home, maxDepth);

  const candidates = new Set();
  const visited = new Set();
  let scanned = 0;
  const MAX_SCAN = 2500;

  function walk(dir, depthLeft) {
    if (scanned >= MAX_SCAN || depthLeft < 0 || visited.has(dir)) return;
    visited.add(dir);
    scanned++;
    const dotGit = join(dir, '.git');
    if (existsSync(dotGit)) {
      const cfg = readGitConfigFast(dir).toLowerCase();
      if (cfg && (cfg.includes(slugLower) || cfg.includes(`/${repoNameLower}`) || cfg.includes(`:${repoNameLower}`))) {
        candidates.add(dir);
      }
      return;
    }
    if (depthLeft === 0) return;
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
      if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue;
      walk(join(dir, entry.name), depthLeft - 1);
      if (scanned >= MAX_SCAN) return;
    }
  }

  for (const { dir, depth } of roots) walk(dir, depth);

  const matches = [];
  const seenPaths = new Set();
  for (const candidate of candidates) {
    try {
      const binding = await detectRepoFromPath(candidate, viewer, store);
      if (binding && binding.repo.toLowerCase() === slugLower && !seenPaths.has(binding.localPath)) {
        seenPaths.add(binding.localPath);
        const gitInfo = await inspectLocalRepoGit(binding.localPath);
        matches.push({ ...binding, branch: gitInfo.branch || '', dirty: Boolean(gitInfo.dirty) });
      }
    } catch {}
  }
  return matches;
}

export async function checkIdentity(localPath, viewer, baseline, { allowedEmails = [] } = {}) {
  if (!baseline || baseline.startsWith('-')) throw new Error('缺少提交基线');
  const email = (await git(localPath, 'config', 'user.email')).trim().toLowerCase();
  const commits = (await git(localPath, 'log', '--format=%h%x09%ae%x09%ce', `${baseline}..HEAD`, '--')).trim().split('\n').filter(Boolean);
  const bad = commits.filter(line => line.split('\t').slice(1).some(value => value.toLowerCase() !== email));
  const noreply = email.replace(/^\d+\+/, '') === `${viewer.toLowerCase()}@users.noreply.github.com`;
  const confirmed = allowedEmails.map(entry => String(entry || '').trim().toLowerCase()).includes(email);
  if ((!noreply && !confirmed) || bad.length) {
    const affected = (noreply || confirmed) ? bad : commits;
    throw new Error(`邮箱未确认或身份不符，请配置当前账号 noreply 邮箱。涉及提交：${affected.map(line => line.split('\t')[0]).join(', ') || '无'}`);
  }
  return commits.map(line => line.split('\t')[0]);
}

export async function inspectLocalRepoGit(localPath) {
  if (!localPath || !existsSync(localPath)) {
    return { available: false, branch: '', shortSha: '', latestTag: '', nextVersion: '', dirty: false };
  }
  try {
    const [branchRaw, shaRaw, statusRaw, tagRaw] = await Promise.all([
      runCmd('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: localPath, timeout: GIT_TIMEOUT_MS }).catch(() => ''),
      runCmd('git', ['rev-parse', '--short=8', 'HEAD'], { cwd: localPath, timeout: GIT_TIMEOUT_MS }).catch(() => ''),
      git(localPath, 'status', '--short'),
      runCmd('git', ['describe', '--tags', '--abbrev=0'], { cwd: localPath, timeout: GIT_TIMEOUT_MS }).catch(() => ''),
    ]);
    const latestTag = tagRaw.trim();
    return {
      available: true,
      branch: branchRaw.trim(),
      shortSha: shaRaw.trim(),
      latestTag,
      nextVersion: '',
      statusShort: statusRaw.trimEnd(),
      dirty: statusRaw.trim().length > 0,
    };
  } catch {
    return { available: false, branch: '', shortSha: '', latestTag: '', nextVersion: '', dirty: false };
  }
}

export async function findRelatedCommits(localPath, number) {
  const num = Number(number);
  if (!localPath || !existsSync(localPath) || !Number.isInteger(num) || num <= 0) {
    return [];
  }
  try {
    const out = await runCmd(
      'git',
      ['log', '-n', '5', '--extended-regexp', `--grep=#${num}([^0-9]|$)`, '--format=%h%x1f%s%x1f%cs'],
      { cwd: localPath, timeout: GIT_TIMEOUT_MS }
    );
    return out
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [sha = '', subject = '', date = ''] = line.split('\x1f');
        return { sha: sha.trim(), subject: subject.trim(), date: date.trim() };
      })
      .filter((c) => c.sha);
  } catch {
    return [];
  }
}

const missing = new Map();
export async function discoverContributionGuides({ localPath, repo, ref = '', viewer, maxChars = 12_000 }) {
  const folder = '.github/PULL_REQUEST_TEMPLATE';
  const names = ['CONTRIBUTING.md', '.github/CONTRIBUTING.md', 'docs/CONTRIBUTING.md', 'AGENTS.md', 'CLAUDE.md',
    '.github/PULL_REQUEST_TEMPLATE.md', '.github/pull_request_template.md'];
  const root = localPath && realpathSync(localPath);
  if (!root) viewer ||= await getViewerLogin();
  const seenLocal = new Set();
  async function read(name) {
    if (root) {
      const path = join(root, name);
      if (!existsSync(path)) return null;
      const real = realpathSync(path);
      if (!real.startsWith(root + sep)) return null;
      const stat = statSync(real);
      if (name === folder) return stat.isDirectory() ? readdirSync(real) : null;
      if (!stat.isFile()) return null;
      const fileId = `${stat.dev}:${stat.ino}`;
      if (seenLocal.has(fileId)) return null;
      seenLocal.add(fileId);
      return readFileSync(real, 'utf8');
    }
    const endpoint = `repos/${repo}/contents/${name.split('/').map(encodeURIComponent).join('/')}${ref ? `?ref=${encodeURIComponent(ref)}` : ''}`;
    const key = `${host}:${viewer}:${endpoint}`;
    if (missing.get(key) > Date.now()) return null;
    try {
      const entry = await runGhJson(['api', endpoint]);
      if (name === folder) return entry.filter(file => file.type === 'file').map(file => file.name);
      if (entry.type === 'symlink') return null;
      return Buffer.from(entry.content, 'base64').toString('utf8');
    } catch (error) {
      if (!/HTTP 404\b/.test(error.message)) throw error;
      missing.set(key, Date.now() + 60000);
      return null;
    }
  }
  for (const file of await read(folder) || []) if (/^[^/]+\.md$/i.test(file)) names.push(`${folder}/${file}`);
  const guides = [];
  if (root) {
    for (const path of names) {
      const text = await read(path);
      if (text) guides.push({ path, text: text.length > maxChars ? text.slice(0, maxChars) + '\n[已截断]' : text });
    }
  } else {
    const fetched = await Promise.all(names.map(async path => {
      const text = await read(path);
      return text && { path, text: text.length > maxChars ? text.slice(0, maxChars) + '\n[已截断]' : text };
    }));
    const seenRemote = new Set();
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

export async function findMatchingPulls({ repo, forkRepo, branch, base }) {
  const head = `${forkRepo.split('/')[0]}:${branch}`;
  const rows = await pages('--method', 'GET', `repos/${repo}/pulls`, '-f', `head=${head}`, '-f', `base=${base}`, '-f', 'state=all');
  return rows.filter(row => row.head?.repo?.full_name?.toLowerCase() === forkRepo.toLowerCase() && row.head.ref === branch && row.base?.ref === base)
    .map(row => mapPrItem(row, repo));
}

function normalizeLabel(label) {
  return {
    name: String(label?.name || ''),
    color: String(label?.color || '6b7280').replace(/^#/, ''),
  };
}

function normalizeUser(user) {
  if (!user || !user.login) return null;
  return {
    login: String(user.login),
    avatarUrl: String(user.avatar_url || user.avatarUrl || ''),
  };
}

function mapIssueItem(raw, repo = '') {
  return {
    repo,
    kind: 'issue',
    number: Number(raw.number),
    title: String(raw.title || ''),
    state: String(raw.state || 'open').toLowerCase(),
    stateReason: raw.state_reason || null,
    draft: false,
    merged: false,
    url: String(raw.html_url || ''),
    author: normalizeUser(raw.user) || { login: 'unknown', avatarUrl: '' },
    assignees: Array.isArray(raw.assignees) ? raw.assignees.map(normalizeUser).filter(Boolean) : [],
    labels: Array.isArray(raw.labels) ? raw.labels.map(normalizeLabel) : [],
    commentsCount: Number(raw.comments || 0),
    createdAt: String(raw.created_at || ''),
    updatedAt: String(raw.updated_at || ''),
    bodyPreview: String(raw.body || '').slice(0, 400),
  };
}

function mapPrItem(raw, repo = '') {
  const merged = Boolean(raw.merged || raw.merged_at || raw.pull_request?.merged_at);
  return {
    repo,
    kind: 'pr',
    number: Number(raw.number),
    title: String(raw.title || ''),
    state: merged ? 'merged' : String(raw.state || 'open').toLowerCase(),
    stateReason: null,
    draft: Boolean(raw.draft),
    merged,
    url: String(raw.html_url || ''),
    author: normalizeUser(raw.user) || { login: 'unknown', avatarUrl: '' },
    assignees: Array.isArray(raw.assignees) ? raw.assignees.map(normalizeUser).filter(Boolean) : [],
    labels: Array.isArray(raw.labels) ? raw.labels.map(normalizeLabel) : [],
    commentsCount: Number(raw.comments || 0),
    createdAt: String(raw.created_at || ''),
    updatedAt: String(raw.updated_at || ''),
    headRef: String(raw.head?.ref || ''),
    headRepo: raw.head?.repo?.full_name || '',
    headSha: raw.head?.sha || '',
    mergeSha: raw.merge_commit_sha || '',
    baseRef: String(raw.base?.ref || ''),
    bodyPreview: String(raw.body || '').slice(0, 400),
  };
}

export async function listRepoItems({ repo, kind = 'issue', filter = 'open', perPage = 40, search = '', viewer }) {
  const slug = normalizeRepoSlug(repo);
  if (!isValidRepoSlug(slug)) {
    throw new Error(`Invalid GitHub repository: ${repo}`);
  }

  viewer ||= await getViewerLogin();
  const stateParam = filter === 'all' ? 'all' : 'open';
  const limit = Math.max(10, Math.min(100, Number(perPage) || 40));

  let items = [];
  if (kind === 'pr') {
    const raw = await runGhJson([
      'api',
      `repos/${slug}/pulls?state=${stateParam}&sort=updated&direction=desc&per_page=${limit}`,
    ]);
    items = (Array.isArray(raw) ? raw : []).map((entry) => mapPrItem(entry, slug));
  } else {
    // GitHub's /issues endpoint includes PRs, so fetch extra and filter out pull_request entries.
    const fetchCount = Math.min(100, limit + 25);
    const raw = await runGhJson([
      'api',
      `repos/${slug}/issues?state=${stateParam}&sort=updated&direction=desc&per_page=${fetchCount}`,
    ]);
    items = (Array.isArray(raw) ? raw : [])
      .filter((entry) => !entry.pull_request)
      .slice(0, limit)
      .map((entry) => mapIssueItem(entry, slug));
  }

  if (filter === 'mine' && viewer) {
    const me = viewer.toLowerCase();
    items = items.filter((item) =>
      item.author.login.toLowerCase() === me ||
      item.assignees.some((a) => a.login.toLowerCase() === me)
    );
  } else if (filter === 'unclaimed' && kind === 'issue') {
    const me = (viewer || '').toLowerCase();
    items = items.filter((item) =>
      (item.assignees || []).every((a) => me && a.login.toLowerCase() === me)
    );
  }

  const needle = String(search || '').trim().toLowerCase();
  if (needle) {
    items = items.filter((item) => {
      const numStr = `#${item.number}`;
      return (
        numStr.includes(needle) ||
        String(item.number) === needle ||
        item.repo.toLowerCase().includes(needle) ||
        item.title.toLowerCase().includes(needle) ||
        item.author.login.toLowerCase().includes(needle) ||
        (item.assignees || []).some((a) => a.login.toLowerCase().includes(needle)) ||
        item.labels.some((l) => l.name.toLowerCase().includes(needle))
      );
    });
  }

  return { repo: slug, kind, filter, viewer, items };
}

const listItemsCache = new Map();
const searchRateLimitUntil = new Map();

function clearAccountCaches() {
  viewerCache = {};
  userReposCache.clear();
  repoSearchCache.clear();
  clearListCache();
}

export function clearListCache() {
  listItemsCache.clear();
}

async function listItemsViaSearch({ repos, kind, filter, viewer, search, perPage, nextPages }) {
  const isUnclaimed = filter === 'unclaimed' && kind === 'issue';
  const limit = Math.max(20, Math.min(100, Math.trunc(perPage) || 40));
  const count = 2 * Math.ceil(repos.length / 8);
  if (nextPages != null && (!isUnclaimed || !Array.isArray(nextPages) || nextPages.length !== count ||
      !nextPages.every(page => Number.isInteger(page) && page >= 0 && page <= Math.ceil(1000 / limit)))) {
    throw new Error('无效的搜索页码，请刷新');
  }
  const account = `${host}:${viewer}:${process.env.GH_CONFIG_DIR || ''}`;
  if (searchRateLimitUntil.get(account) > Date.now()) {
    return {
      items: [],
      errors: [{ repo: repos.join(', '), error: 'GitHub Search API 频率受限冷却中，请 1 分钟后重试' }],
      fallback: [], nextPages,
    };
  }
  const repoByLower = new Map(repos.map((r) => [r.toLowerCase(), r]));
  const typeToken = kind === 'pr' ? 'is:pr' : 'is:issue';
  const chunks = [];
  for (let i = 0; i < repos.length; i += 8) chunks.push(repos.slice(i, i + 8));

  const me = (viewer || '').toLowerCase();
  const remaining = nextPages ? [...nextPages] : Array(count).fill(0);
  const results = await Promise.allSettled(chunks.map(async (chunk, index) => {
    const scope = chunk.map((r) => `repo:${r}`).join(' ');
    if (isUnclaimed) {
      const queries = [`${scope} is:issue is:open no:assignee`];
      if (viewer) queries.push(`${scope} is:issue is:open assignee:${viewer}`);
      const responses = await Promise.all(queries.map(async (query, offset) => {
        const page = nextPages?.[index * 2 + offset] ?? 1;
        if (!page) return { items: [], next: 0 };
        const response = await runGhJson(['api', '-X', 'GET', 'search/issues', '-f', `q=${query}`, '-f', 'sort=updated', '-f', 'order=desc', '-f', `per_page=${limit}`, '-f', `page=${page}`]);
        if (!Array.isArray(response?.items)) throw new Error('GitHub 搜索响应无效');
        const next = page * limit < Math.min(1000, response.total_count) ? page + 1 : 0;
        return { ...response, next };
      }));
      responses.forEach((response, offset) => { remaining[index * 2 + offset] = response.next; });
      const rows = responses.flatMap(page => page.items);
      const incomplete = responses.some(page => page.incomplete_results || page.total_count > 1000);
      return { rows, incomplete };
    }
    const q = `${scope} ${typeToken} is:open involves:${viewer}`;
    const responses = await pages('-X', 'GET', 'search/issues', '-f', `q=${q}`, '-f', 'sort=updated', '-f', 'order=desc', '-f', 'per_page=100');
    if (!responses.length || responses.some(page => !Array.isArray(page?.items))) throw new Error('GitHub 搜索响应无效');
    const rows = responses.flatMap(page => page.items);
    const incomplete = responses.some(page => page.incomplete_results || page.total_count > rows.length);
    return { rows, incomplete };
  }));

  const seen = new Set();
  const errors = [];
  const fallback = [];
  let items = [];
  const label = isUnclaimed ? '「可认领」' : '「我的」';
  for (const [index, result] of results.entries()) {
    const chunk = chunks[index];
    if (result.status === 'rejected') {
      if (isRateLimitError(result.reason)) searchRateLimitUntil.set(account, Date.now() + 65_000);
      if (!nextPages) fallback.push(...chunk);
      const action = nextPages ? '请稍后重试' : '已降级为最近条目过滤';
      errors.push({ repo: chunk.join(', '), error: `${label}搜索失败，结果不完整，${action}。${result.reason.message}` });
      continue;
    }
    if (result.value.incomplete) errors.push({ repo: chunk.join(', '), error: 'GitHub 搜索结果不完整，请缩小仓库范围或稍后刷新' });
    for (const raw of result.value.rows) {
      const m = String(raw?.repository_url || '').match(/\/repos\/([^/]+\/[^/]+)$/);
      const rawSlug = normalizeRepoSlug(m?.[1] || '');
      const slug = repoByLower.get(rawSlug.toLowerCase()) || rawSlug;
      if (!slug || !repoByLower.has(slug.toLowerCase())) continue;
      const mapped = kind === 'pr' ? mapPrItem(raw, slug) : mapIssueItem(raw, slug);
      if (isUnclaimed && !(mapped.assignees || []).every((a) => me && a.login.toLowerCase() === me)) continue;
      const key = `${mapped.repo.toLowerCase()}#${mapped.number}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(mapped);
    }
  }

  const needle = String(search || '').trim().toLowerCase();
  if (needle) {
    items = items.filter((item) => {
      const numStr = `#${item.number}`;
      return (
        numStr.includes(needle) ||
        String(item.number) === needle ||
        item.repo.toLowerCase().includes(needle) ||
        item.title.toLowerCase().includes(needle) ||
        item.author.login.toLowerCase().includes(needle) ||
        (item.assignees || []).some((a) => a.login.toLowerCase().includes(needle)) ||
        item.labels.some((l) => l.name.toLowerCase().includes(needle))
      );
    });
  }

  return { items, errors, fallback, nextPages: remaining.some(Boolean) ? remaining : null };
}

export async function listMultiRepoItems({ repos = [], kind = 'issue', filter = 'open', perPage = 40, search = '', viewer, force = false, cacheTtlMs, nextPages }) {
  const uniqueRepos = [...new Set((Array.isArray(repos) ? repos : [repos]).map(normalizeRepoSlug).filter(isValidRepoSlug))];
  viewer ||= await getViewerLogin();
  if (uniqueRepos.length === 0) {
    return { repos: [], kind, filter, viewer, items: [], errors: [], nextPages: null };
  }

  const ttl = cacheTtlMs ?? (process.env.MOCK_HOME ? 0 : 25_000);
  const cacheKey = JSON.stringify([host, viewer, kind, filter, perPage, String(search || '').trim(), uniqueRepos, nextPages]);
  if (!force && ttl > 0) {
    const hit = listItemsCache.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) {
      return { ...hit.value, items: hit.value.items.map(it => ({ ...it })), errors: [...hit.value.errors] };
    }
  }

  const useSearch = (filter === 'mine' && viewer) || (filter === 'unclaimed' && kind === 'issue');
  const { items, errors, fallback, nextPages: remaining = null } = useSearch
    ? await listItemsViaSearch({ repos: uniqueRepos, kind, filter, viewer, search, perPage, nextPages })
    : { items: [], errors: [], fallback: uniqueRepos };

  const perRepoLimit = uniqueRepos.length === 1 ? perPage : Math.max(15, Math.min(40, Math.ceil((Number(perPage) || 40) / Math.min(uniqueRepos.length, 3)) + 10));
  const settled = await Promise.allSettled(
    fallback.map((repo) => listRepoItems({ repo, kind, filter, perPage: perRepoLimit, search, viewer }))
  );

  for (let i = 0; i < settled.length; i++) {
    const r = settled[i];
    if (r.status === 'fulfilled') {
      items.push(...(r.value.items || []));
    } else {
      errors.push({ repo: fallback[i], error: r.reason?.message || String(r.reason || 'fetch failed') });
    }
  }

  items.sort((a, b) => {
    const ta = Date.parse(a.updatedAt || a.createdAt || '') || 0;
    const tb = Date.parse(b.updatedAt || b.createdAt || '') || 0;
    return tb - ta;
  });

  const out = { repos: uniqueRepos, kind, filter, viewer, items, errors, nextPages: remaining };
  if (ttl > 0 && errors.length === 0) {
    listItemsCache.set(cacheKey, { value: out, expiresAt: Date.now() + ttl });
    if (listItemsCache.size > 40) listItemsCache.delete(listItemsCache.keys().next().value);
  }
  return out;
}

export async function getPrSummary({ repo, number }) {
  const slug = normalizeRepoSlug(repo);
  const num = Number(number);
  if (!isValidRepoSlug(slug) || !Number.isInteger(num) || num <= 0) {
    throw new Error(`Invalid PR reference: ${repo}#${number}`);
  }
  const warnings = [];
  const [prRaw, reviews] = await Promise.all([
    runGhJson(['api', `repos/${slug}/pulls/${num}`]),
    pages(`repos/${slug}/pulls/${num}/reviews?per_page=100`).catch(error => {
      warnings.push(`pulls/${num}/reviews 读取不全：${error.message}`);
      return [];
    }),
  ]);
  if (prRaw.number !== num) throw new Error('PR 编号不匹配');
  const item = mapPrItem(prRaw, slug);
  const decisions = new Map();
  for (const review of reviews) if (['CHANGES_REQUESTED', 'APPROVED', 'DISMISSED'].includes(review.state)) decisions.set(review.user?.login, review.state);
  return {
    ...item,
    warnings,
    reviews,
    reviewDecision: [...decisions.values()].includes('CHANGES_REQUESTED') ? 'CHANGES_REQUESTED' : [...decisions.values()].includes('APPROVED') ? 'APPROVED' : '',
  };
}

export async function getItem({ repo, kind = 'issue', number }) {
  if (!isValidRepoSlug(repo) || !['issue', 'pr'].includes(kind) || !Number.isSafeInteger(Number(number)) || number <= 0) throw new Error('条目无效');
  const raw = await runGhJson(['api', `repos/${repo}/${kind === 'pr' ? 'pulls' : 'issues'}/${Number(number)}`]);
  if (raw.number !== Number(number) || (kind === 'issue' && raw.pull_request)) throw new Error('条目类型或编号不匹配');
  return { ...(kind === 'pr' ? mapPrItem(raw, repo) : mapIssueItem(raw, repo)), body: raw.body || '' };
}

export async function getItemDetail({ repo, kind = 'issue', number }) {
  const slug = normalizeRepoSlug(repo);
  const num = Number(number);
  if (!isValidRepoSlug(slug) || !Number.isInteger(num) || num <= 0) {
    throw new Error(`Invalid item reference: ${repo}#${number}`);
  }

  const warnings = [];
  const collect = endpoint => pages(`repos/${slug}/${endpoint}?per_page=100`).catch(error => {
    warnings.push(`${endpoint} 读取不全：${error.message}`);
    return [];
  });
  if (kind === 'pr') {
    const [prRaw, commentsRaw, filesRaw, reviews, inline] = await Promise.all([
      runGhJson(['api', `repos/${slug}/pulls/${num}`]),
      collect(`issues/${num}/comments`), collect(`pulls/${num}/files`), collect(`pulls/${num}/reviews`), collect(`pulls/${num}/comments`),
    ]);
    const item = mapPrItem(prRaw, slug);
    const threads = {};
    for (const comment of inline) (threads[comment.in_reply_to_id || comment.id] ??= []).push(comment);
    const decisions = new Map();
    for (const review of reviews) if (['CHANGES_REQUESTED', 'APPROVED', 'DISMISSED'].includes(review.state)) decisions.set(review.user?.login, review.state);
    return {
      ...item, warnings, reviews, threads,
      reviewDecision: [...decisions.values()].includes('CHANGES_REQUESTED') ? 'CHANGES_REQUESTED' : [...decisions.values()].includes('APPROVED') ? 'APPROVED' : '',
      body: String(prRaw?.body || ''),
      additions: Number(prRaw?.additions || 0),
      deletions: Number(prRaw?.deletions || 0),
      changedFiles: Number(prRaw?.changed_files || 0),
      mergeableState: String(prRaw?.mergeable_state || ''),
      files: (Array.isArray(filesRaw) ? filesRaw : []).map((f) => ({
        filename: String(f.filename || ''),
        status: String(f.status || ''),
        additions: Number(f.additions || 0),
        deletions: Number(f.deletions || 0),
      })),
      comments: (Array.isArray(commentsRaw) ? commentsRaw : []).map((c) => ({
        id: c.id,
        url: c.html_url,
        author: c.user?.login || 'unknown',
        createdAt: c.created_at || '',
        body: String(c.body || ''),
      })),
    };
  }

  const [issueRaw, commentsRaw] = await Promise.all([
    runGhJson(['api', `repos/${slug}/issues/${num}`]),
    collect(`issues/${num}/comments`),
  ]);
  if (issueRaw.pull_request) throw new Error('条目类型不匹配');
  const item = mapIssueItem(issueRaw, slug);
  return {
    ...item, warnings,
    body: String(issueRaw?.body || ''),
    comments: (Array.isArray(commentsRaw) ? commentsRaw : []).map((c) => ({
      id: c.id,
      url: c.html_url,
      author: c.user?.login || 'unknown',
      createdAt: c.created_at || '',
      body: String(c.body || ''),
    })),
  };
}

function claimRule(guides = []) {
  const text = guides.map(guide => guide?.text || '').join('\n');
  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    if (!/(?:claim|take|assign|认领|领取|报名|指派|分配)/i.test(line)) continue;
    const command = line.match(/[`'“](\/[\w-]+(?:\s+[^`'”\n]+)?)['`”]/)?.[1]?.trim() ||
      line.match(/(^|\s)(\/[\w-]+(?:\s+@[\w-]+)?)(?=\s|$)/)?.[2]?.trim();
    if (command) return { method: 'comment', command };
    if (/(?:assign yourself|self-assign|指派给自己|分配给自己|把自己加入.*assignee)/i.test(line)) {
      return { method: 'assigned' };
    }
  }
  return null;
}

export async function claimIssue({ repo, number, viewer, guides = [] }) {
  const slug = normalizeRepoSlug(repo);
  const num = Number(number);
  if (!isValidRepoSlug(slug) || !Number.isInteger(num) || num <= 0 || !viewer) throw new Error('Issue 认领参数无效');
  const item = await getItem({ repo: slug, kind: 'issue', number: num });
  const assignees = item.assignees || [];
  if (assignees.some(user => user.login.toLowerCase() !== viewer.toLowerCase())) {
    throw new Error(`该 Issue 已指派给 ${assignees.map(user => `@${user.login}`).join('、')}，不能参与贡献`);
  }
  if (assignees.some(user => user.login.toLowerCase() === viewer.toLowerCase())) {
    return { claimed: false, method: 'assigned', item };
  }

  const rule = claimRule(guides);
  if (rule?.method === 'comment') {
    const command = rule.command;
    const comment = await runGhJson(['api', `repos/${slug}/issues/${num}/comments`, '-X', 'POST', '--input', '-'], {
      input: JSON.stringify({ body: command }),
    });
    if (!comment?.html_url) throw new Error('认领评论结果未知');
    return { claimed: true, method: 'comment', command, commentUrl: comment.html_url, item };
  }
  if (rule?.method === 'assigned') {
    const response = await runGhJson(['api', `repos/${slug}/issues/${num}/assignees`, '-X', 'POST', '--input', '-'], {
      input: JSON.stringify({ assignees: [viewer] }),
    });
    const assigned = Array.isArray(response?.assignees) && response.assignees.some(user => user?.login?.toLowerCase() === viewer.toLowerCase());
    if (!assigned) throw new Error('Issue 自指派未确认，请刷新后重试');
    return { claimed: true, method: 'assigned', item: { ...item, assignees: response.assignees } };
  }
  return { claimed: false, method: 'not-required', item };
}

export async function postReplyAndClose({
  repo,
  kind = 'issue',
  number,
  body,
  close = false,
  closeOnly = false,
  mergePr = false,
  mergeMethod = 'squash',
  evidence = {},
  checkpoint = () => {},
  item,
  viewer,
}) {
  const slug = normalizeRepoSlug(repo);
  const num = Number(number);
  const text = body ?? '';
  if (!isValidRepoSlug(slug) || !Number.isInteger(num) || num <= 0) {
    throw new Error(`Invalid item reference: ${repo}#${number}`);
  }
  if (!text && !(closeOnly === true && close === true && !mergePr)) {
    throw new Error('Reply body cannot be empty');
  }

  const save = patch => {
    Object.assign(evidence, patch);
    checkpoint(evidence);
  };
  if (kind === 'pr' && mergePr && !evidence.merged) {
    const methodFlag = ['merge', 'squash', 'rebase'].includes(mergeMethod) ? `--${mergeMethod}` : '--squash';
    if (!item?.merged) await runCmd('gh', ['pr', 'merge', String(num), '--repo', slug, methodFlag, '--match-head-commit', item.headSha]);
    const merged = await getItem({ repo: slug, kind, number: num });
    if (!merged.merged) throw new Error('尚未确认合并，请核查远端');
    save({ merged: true, method: mergeMethod, mergeSha: merged.mergeSha });
  }
  if (!closeOnly && !evidence.commentUrl) {
    if (evidence.commentAttempted) {
      const comments = await pages(`repos/${slug}/issues/${num}/comments?per_page=100`);
      const normalize = s => String(s || '').replace(/\r\n/g, '\n').trim();
      const match = comments.find(entry => entry.user?.login?.toLowerCase() === viewer?.toLowerCase() && normalize(entry.body) === normalize(text));
      if (match) save({ commentUrl: match.html_url });
    }
    if (!evidence.commentUrl) {
      save({ commentAttempted: true });
      const comment = await runGhJson(['api', `repos/${slug}/issues/${num}/comments`, '-X', 'POST', '--input', '-'],
        { input: JSON.stringify({ body: text }) });
      if (!comment?.html_url) throw new Error('评论结果未知');
      save({ commentUrl: comment.html_url });
    }
  }
  if (close && !mergePr && !evidence.closed) {
    if (item?.state !== 'closed') await runCmd('gh', [kind, 'close', String(num), '--repo', slug, ...(kind === 'issue' ? ['--reason', 'completed'] : [])]);
    save({ closed: true });
  }

  return {
    ok: true,
    repo: slug,
    kind,
    number: num,
    commentUrl: evidence.commentUrl || '',
    action: evidence,
  };
}

export async function reopenItem({ repo, kind = 'issue', number }) {
  const slug = normalizeRepoSlug(repo);
  const num = Number(number);
  if (!isValidRepoSlug(slug) || !Number.isInteger(num) || num <= 0) {
    throw new Error(`Invalid item reference: ${repo}#${number}`);
  }
  await runCmd('gh', [kind === 'pr' ? 'pr' : 'issue', 'reopen', String(num), '--repo', slug]);
  return { ok: true, repo: slug, kind, number: num };
}

const IMAGE_ALLOWED_HOSTS = new Set([
  'github.com',
  'user-images.githubusercontent.com',
  'private-user-images.githubusercontent.com',
  'raw.githubusercontent.com',
  'avatars.githubusercontent.com',
  'camo.githubusercontent.com',
  'objects.githubusercontent.com',
  'objects-origin.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'media.githubusercontent.com',
]);
const IMAGE_REDIRECT_HOST_RE = /^github-production-(?:user|release)-asset-[0-9a-f]+\.s3\.amazonaws\.com$/i;
const PRIVATE_ASSET_UUID_RE = /^\/\d+\/\d+-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\.[a-z0-9]+)?$/i;
const IMAGE_ALLOWED_MIME = /^image\/(png|jpe?g|gif|webp|avif|bmp|x-icon|vnd\.microsoft\.icon)$/i;
const imageCache = new Map();

export function canonicalizeGitHubImageUrl(rawUrl) {
  let u;
  try {
    u = new URL(String(rawUrl || '').trim());
  } catch {
    return String(rawUrl || '').trim();
  }
  if (u.protocol === 'https:' && u.hostname.toLowerCase() === 'private-user-images.githubusercontent.com') {
    const m = u.pathname.match(PRIVATE_ASSET_UUID_RE);
    if (m) return `https://github.com/user-attachments/assets/${m[1]}`;
  }
  return u.toString();
}

export function isAllowedGitHubImageUrl(rawUrl, { allowRedirectCdn = false } = {}) {
  let u;
  try {
    u = new URL(String(rawUrl || '').trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || u.username || u.password) return null;
  const h = u.hostname.toLowerCase();
  if (IMAGE_ALLOWED_HOSTS.has(h)) {
    if (h === 'github.com' && !/^\/(user-attachments\/assets\/|assets\/|[^/]+\/[^/]+\/(?:raw|blob)\/)/.test(u.pathname)) {
      return null;
    }
    return u;
  }
  if (allowRedirectCdn && IMAGE_REDIRECT_HOST_RE.test(h)) return u;
  return null;
}

export async function fetchGitHubImage(rawUrl) {
  const canonical = canonicalizeGitHubImageUrl(rawUrl);
  const initial = isAllowedGitHubImageUrl(canonical);
  if (!initial) throw new Error('仅允许加载 GitHub 图片链接');
  const cacheKey = initial.toString();
  const hit = imageCache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) return hit.value;

  let token = '';
  async function getToken() {
    if (token) return token;
    try { token = (await runCmd('gh', ['auth', 'token'])).trim(); } catch { token = ''; }
    return token;
  }

  let currentUrl = initial;
  let res;
  for (let hop = 0; hop < 6; hop++) {
    const isGhOrigin = currentUrl.hostname.toLowerCase() === 'github.com';
    const headers = { Accept: 'image/*,*/*;q=0.8', 'User-Agent': 'PatchPier' };
    res = await fetch(currentUrl.toString(), { method: 'GET', headers, redirect: 'manual' });
    if ((res.status === 401 || res.status === 403 || res.status === 404) && isGhOrigin) {
      const tk = await getToken();
      if (tk) {
        res = await fetch(currentUrl.toString(), {
          method: 'GET',
          headers: { ...headers, Authorization: `Bearer ${tk}` },
          redirect: 'manual',
        });
      }
    }
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) throw new Error('图片重定向缺少目标地址');
      const next = isAllowedGitHubImageUrl(new URL(loc, currentUrl).toString(), { allowRedirectCdn: true });
      if (!next) throw new Error('图片重定向目标不在允许域名范围内');
      currentUrl = next;
      continue;
    }
    break;
  }

  if (!res || !res.ok) throw new Error(`图片加载失败 (HTTP ${res?.status || 'ERR'})`);
  const contentType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!IMAGE_ALLOWED_MIME.test(contentType)) throw new Error(`不支持的图片格式：${contentType || 'unknown'}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > 5 * 1024 * 1024) throw new Error('图片超过 5MB 限制');
  const value = { ok: true, contentType, dataUrl: `data:${contentType};base64,${buf.toString('base64')}` };
  imageCache.set(cacheKey, { value, expiresAt: Date.now() + 600_000 });
  if (imageCache.size > 30) imageCache.delete(imageCache.keys().next().value);
  return value;
}
