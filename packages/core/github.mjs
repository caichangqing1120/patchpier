import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const GH_TIMEOUT_MS = 25_000;
const GIT_TIMEOUT_MS = 10_000;
const MAX_BUFFER = 8 * 1024 * 1024;

let cachedViewer = null;
let cachedViewerAt = 0;
const VIEWER_TTL_MS = 5 * 60 * 1000;

let cachedAccountRepos = null;
let cachedAccountReposAt = 0;
const ACCOUNT_REPOS_TTL_MS = 3 * 60 * 1000;

export function normalizeRepoSlug(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';
  // Support full GitHub URLs like https://github.com/owner/repo(.git) or git@github.com:owner/repo.git
  const urlMatch = raw.match(/(?:github\.com[:/])([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:\/.*)?$/i);
  if (urlMatch) {
    return `${urlMatch[1]}/${urlMatch[2]}`;
  }
  const slugMatch = raw.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (slugMatch) {
    return `${slugMatch[1]}/${slugMatch[2]}`;
  }
  return '';
}

export function isValidRepoSlug(repo) {
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(String(repo || ''));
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

export async function getViewerLogin(force = false) {
  const now = Date.now();
  if (!force && cachedViewer && now - cachedViewerAt < VIEWER_TTL_MS) {
    return cachedViewer;
  }
  try {
    const out = await runCmd('gh', ['api', 'user', '--jq', '.login']);
    const login = out.trim();
    if (login) {
      cachedViewer = login;
      cachedViewerAt = now;
      return login;
    }
  } catch {
    // Fallback if gh auth is missing or offline
  }
  return cachedViewer || '';
}

export async function checkGhAuth() {
  try {
    const login = await getViewerLogin(true);
    return { ok: Boolean(login), login };
  } catch (err) {
    return { ok: false, login: '', error: err.message };
  }
}

export async function listUserRepos({ force = false } = {}) {
  const now = Date.now();
  if (!force && Array.isArray(cachedAccountRepos) && now - cachedAccountReposAt < ACCOUNT_REPOS_TTL_MS) {
    return cachedAccountRepos;
  }
  try {
    const raw = await runGhJson([
      'api',
      'user/repos?affiliation=owner,collaborator,organization_member&sort=pushed&per_page=100',
    ]);
    const list = (Array.isArray(raw) ? raw : [])
      .map((r) => ({
        repo: normalizeRepoSlug(r?.full_name || ''),
        private: Boolean(r?.private),
        fork: Boolean(r?.fork),
        openIssuesCount: Number(r?.open_issues_count || 0),
        pushedAt: String(r?.pushed_at || r?.updated_at || ''),
      }))
      .filter((r) => isValidRepoSlug(r.repo));
    cachedAccountRepos = list;
    cachedAccountReposAt = now;
    return list;
  } catch {
    return Array.isArray(cachedAccountRepos) ? cachedAccountRepos : [];
  }
}

export async function detectRepoFromPath(dirPath) {
  const clean = String(dirPath || '').trim().replace(/^file:\/\//, '');
  const decoded = clean ? decodeURIComponent(clean) : '';
  if (!decoded || !existsSync(decoded)) return null;
  try {
    const topLevel = (await runCmd('git', ['rev-parse', '--show-toplevel'], { cwd: decoded, timeout: GIT_TIMEOUT_MS })).trim();
    const remoteUrl = (await runCmd('git', ['remote', 'get-url', 'origin'], { cwd: topLevel, timeout: GIT_TIMEOUT_MS })).trim();
    const repo = normalizeRepoSlug(remoteUrl);
    if (!repo) return null;
    return { repo, localPath: topLevel, remoteUrl };
  } catch {
    return null;
  }
}

export function bumpPatchVersion(tag) {
  const raw = String(tag || '').trim();
  const m = raw.match(/^(v?)(\d+)\.(\d+)\.(\d+)(.*)$/);
  if (!m) return '';
  const [, prefix, major, minor, patch] = m;
  return `${prefix}${major}.${minor}.${Number(patch) + 1}`;
}

export async function inspectLocalRepoGit(localPath) {
  if (!localPath || !existsSync(localPath)) {
    return { available: false, branch: '', shortSha: '', latestTag: '', nextVersion: '', dirty: false };
  }
  try {
    const [branchRaw, shaRaw, statusRaw, tagRaw] = await Promise.all([
      runCmd('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: localPath, timeout: GIT_TIMEOUT_MS }).catch(() => ''),
      runCmd('git', ['rev-parse', '--short=8', 'HEAD'], { cwd: localPath, timeout: GIT_TIMEOUT_MS }).catch(() => ''),
      runCmd('git', ['status', '--porcelain'], { cwd: localPath, timeout: GIT_TIMEOUT_MS }).catch(() => ''),
      runCmd('git', ['describe', '--tags', '--abbrev=0'], { cwd: localPath, timeout: GIT_TIMEOUT_MS }).catch(() => ''),
    ]);
    const latestTag = tagRaw.trim();
    return {
      available: true,
      branch: branchRaw.trim(),
      shortSha: shaRaw.trim(),
      latestTag,
      nextVersion: bumpPatchVersion(latestTag),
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
  const merged = Boolean(raw.merged_at || raw.pull_request?.merged_at);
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
    baseRef: String(raw.base?.ref || ''),
    bodyPreview: String(raw.body || '').slice(0, 400),
  };
}

export async function listRepoItems({ repo, kind = 'issue', filter = 'open', perPage = 40, search = '' }) {
  const slug = normalizeRepoSlug(repo);
  if (!isValidRepoSlug(slug)) {
    throw new Error(`Invalid GitHub repository: ${repo}`);
  }

  const viewer = await getViewerLogin();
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
        item.labels.some((l) => l.name.toLowerCase().includes(needle))
      );
    });
  }

  return { repo: slug, kind, filter, viewer, items };
}

export async function listMultiRepoItems({ repos = [], kind = 'issue', filter = 'open', perPage = 40, search = '' }) {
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
    if (r.status === 'fulfilled') {
      items.push(...(r.value.items || []));
    } else {
      errors.push({ repo: uniqueRepos[i], error: r.reason?.message || String(r.reason || 'fetch failed') });
    }
  }

  items.sort((a, b) => {
    const ta = Date.parse(a.updatedAt || a.createdAt || '') || 0;
    const tb = Date.parse(b.updatedAt || b.createdAt || '') || 0;
    return tb - ta;
  });

  return { repos: uniqueRepos, kind, filter, viewer, items, errors };
}

export async function getItemDetail({ repo, kind = 'issue', number }) {
  const slug = normalizeRepoSlug(repo);
  const num = Number(number);
  if (!isValidRepoSlug(slug) || !Number.isInteger(num) || num <= 0) {
    throw new Error(`Invalid item reference: ${repo}#${number}`);
  }

  if (kind === 'pr') {
    const [prRaw, commentsRaw, filesRaw] = await Promise.all([
      runGhJson(['api', `repos/${slug}/pulls/${num}`]),
      runGhJson(['api', `repos/${slug}/issues/${num}/comments?per_page=30`]).catch(() => []),
      runGhJson(['api', `repos/${slug}/pulls/${num}/files?per_page=50`]).catch(() => []),
    ]);
    const item = mapPrItem(prRaw, slug);
    return {
      ...item,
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
        author: c.user?.login || 'unknown',
        createdAt: c.created_at || '',
        body: String(c.body || ''),
      })),
    };
  }

  const [issueRaw, commentsRaw] = await Promise.all([
    runGhJson(['api', `repos/${slug}/issues/${num}`]),
    runGhJson(['api', `repos/${slug}/issues/${num}/comments?per_page=30`]).catch(() => []),
  ]);
  const item = mapIssueItem(issueRaw, slug);
  return {
    ...item,
    body: String(issueRaw?.body || ''),
    comments: (Array.isArray(commentsRaw) ? commentsRaw : []).map((c) => ({
      id: c.id,
      author: c.user?.login || 'unknown',
      createdAt: c.created_at || '',
      body: String(c.body || ''),
    })),
  };
}

export async function postReplyAndClose({
  repo,
  kind = 'issue',
  number,
  body,
  close = true,
  mergePr = false,
  mergeMethod = 'squash',
}) {
  const slug = normalizeRepoSlug(repo);
  const num = Number(number);
  const text = String(body || '').trim();
  if (!isValidRepoSlug(slug) || !Number.isInteger(num) || num <= 0) {
    throw new Error(`Invalid item reference: ${repo}#${number}`);
  }
  if (!text) {
    throw new Error('Reply body cannot be empty');
  }

  let commentResult = null;
  let actionResult = null;

  if (kind === 'pr' && mergePr) {
    const methodFlag = ['merge', 'squash', 'rebase'].includes(mergeMethod) ? `--${mergeMethod}` : '--squash';
    await runCmd('gh', ['pr', 'merge', String(num), '--repo', slug, methodFlag]);
    actionResult = { merged: true, method: mergeMethod };
  }

  commentResult = await runGhJson(
    ['api', `repos/${slug}/issues/${num}/comments`, '-X', 'POST', '--input', '-'],
    { input: JSON.stringify({ body: text }) }
  );

  if (close && !(kind === 'pr' && mergePr)) {
    if (kind === 'pr') {
      await runCmd('gh', ['pr', 'close', String(num), '--repo', slug]);
      actionResult = { closed: true };
    } else {
      await runCmd('gh', ['issue', 'close', String(num), '--repo', slug, '--reason', 'completed']);
      actionResult = { closed: true, reason: 'completed' };
    }
  }

  return {
    ok: true,
    repo: slug,
    kind,
    number: num,
    commentUrl: commentResult?.html_url || '',
    action: actionResult,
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
