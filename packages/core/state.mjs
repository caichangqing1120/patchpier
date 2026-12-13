import { randomUUID } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeRepoSlug, isValidRepoSlug } from './github.mjs';

function normalizeFsPath(raw) {
  let value = String(raw || '').trim();
  if (!value) return '';
  if (value.startsWith('file://')) {
    try { value = fileURLToPath(value); } catch { return ''; }
  }
  return resolve(value).replace(/\/+$/, '') || '/';
}

function isRealAgyProjectId(id) {
  const s = String(id || '').trim();
  return !!s && !/^(patchpier\/patchpier|github-issues\/github_issues)$/i.test(s);
}

export const DEFAULT_STATE_PATH = join(homedir(), '.config', 'patchpier', 'state.json');
const previousDir = join(homedir(), '.config', 'github-issue-pilot');
const defaults = { roleMode: 'auto', replyStyleId: '', forkRepo: '' };

export function makeTaskKey(platform, repo, kind, number, viewer = '', host = 'github.com') {
  return [platform, host, viewer, normalizeRepoSlug(repo), kind, Number(number)].join(':');
}

function parseState(text, legacy) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new Error(`状态 JSON 损坏：${error.message}`);
  }
  const record = value => value && typeof value === 'object' && !Array.isArray(value);
  if (!record(data) || (data.version !== undefined && data.version !== (legacy ? 1 : 2))) {
    throw new Error(`不支持的状态版本：${data?.version}`);
  }
  const state = { repos: [], selectedRepo: '', localPaths: {}, targetVersions: {}, tasks: {},
    repoConfigs: {}, repoMetaCache: {}, defaultReplyStyleId: 'motty', customReplyStyles: [], recentRemoteRepos: [], agyProjects: {}, ...data, version: 2 };
  state.selectedRepos ??= state.selectedRepo ? [state.selectedRepo] : [];
  if (!Array.isArray(state.recentRemoteRepos)) state.recentRemoteRepos = [];
  if (!record(state.agyProjects)) state.agyProjects = {};
  if (![state.repos, state.selectedRepos, state.customReplyStyles].every(Array.isArray) ||
      ![state.tasks, state.localPaths, state.targetVersions, state.repoConfigs, state.repoMetaCache].every(record) ||
      ![...state.repos, ...state.selectedRepos].every(isValidRepoSlug) || !Object.values(state.tasks).every(record)) {
    throw new Error('状态文件格式错误');
  }
  state.selectedRepo = state.selectedRepos[0] || '';
  for (const repo of state.repos) state.repoConfigs[repo] = { ...defaults, ...state.repoConfigs[repo] };
  for (const task of Object.values(state.tasks)) {
    if (legacy || !task.viewer || !task.runId || !task.taskId || (task.targetVersion && !task.versionSource)) task.historical = true;
  }
  return state;
}

function slugOf(input) {
  const repo = normalizeRepoSlug(input);
  if (!repo) throw new Error(`无效仓库：${input}`);
  return repo;
}

export class PluginStateStore {
  constructor(path = process.env.PATCHPIER_STATE_PATH || process.env.GITHUB_ISSUES_STATE_PATH || DEFAULT_STATE_PATH, { lockTimeout = 2000 } = {}) {
    this.legacyPath = path;
    const ext = extname(path);
    this.filePath = path.slice(0, path.length - ext.length) + '.v2' + ext;
    this.lockTimeout = lockTimeout;
  }

  load() {
    if (!existsSync(this.filePath)) return this.update(() => {});
    return parseState(readFileSync(this.filePath, 'utf8'), false);
  }

  update(mutator) {
    mkdirSync(dirname(this.filePath), { recursive: true, mode: 0o700 });
    const lock = this.filePath + '.lock';
    const deadline = Date.now() + this.lockTimeout;
    const wait = new Int32Array(new SharedArrayBuffer(4));
    let handle;
    while (handle === undefined) {
      try {
        handle = openSync(lock, 'wx', 0o600);
        writeFileSync(handle, JSON.stringify({ pid: process.pid, createdAt: Date.now() }));
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
        try {
          const info = JSON.parse(readFileSync(lock, 'utf8'));
          if (Number.isSafeInteger(info?.pid) && info.pid > 0 && Date.now() - Number(info.createdAt || 0) >= 1000) {
            try { process.kill(info.pid, 0); } catch (probe) {
              if (probe.code === 'ESRCH') {
                try { unlinkSync(lock); } catch {}
                continue;
              }
            }
          }
        } catch {}
        if (Date.now() >= deadline) throw new Error('状态文件锁等待超时，请重试');
        Atomics.wait(wait, 0, 0, 15);
      }
    }
    try {
      let state;
      const previous = this.legacyPath === DEFAULT_STATE_PATH && !existsSync(this.legacyPath);
      const oldV2 = join(previousDir, 'state.v2.json');
      const legacyPath = previous ? join(previousDir, 'state.json') : this.legacyPath;
      if (existsSync(this.filePath)) state = this.load();
      else if (previous && existsSync(oldV2)) state = parseState(readFileSync(oldV2, 'utf8'), false);
      else if (existsSync(legacyPath)) {
        const original = readFileSync(legacyPath, 'utf8');
        state = parseState(original, true);
        try {
          writeFileSync(legacyPath + '.v1.bak', original, { flag: 'wx', mode: 0o600 });
        } catch (error) {
          if (error.code !== 'EEXIST') throw error;
        }
      } else state = parseState('{}', false);
      if (mutator(state)?.then) throw new Error('状态更新必须同步执行');
      const tmp = `${this.filePath}.${randomUUID()}.tmp`;
      writeFileSync(tmp, JSON.stringify(state, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
      renameSync(tmp, this.filePath);
      return state;
    } finally {
      closeSync(handle);
      unlinkSync(lock);
    }
  }

  addRepo(input, { localPath, select = true, forkRepo } = {}) {
    const repo = slugOf(input);
    return this.update(state => {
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
    return this.update(state => {
      state.repos = state.repos.filter(value => value !== repo);
      state.selectedRepos = state.selectedRepos.filter(value => value !== repo);
      if (!state.selectedRepos.length) state.selectedRepos = state.repos.slice(0, 1);
      state.selectedRepo = state.selectedRepos[0] || '';
    });
  }

  selectRepo(repo) { return this.selectRepos(repo ? [repo] : []); }

  selectRepos(repos) {
    return this.update(state => {
      state.selectedRepos = [...new Set(repos.map(slugOf))];
      state.selectedRepo = state.selectedRepos[0] || '';
      for (const repo of state.selectedRepos) {
        if (!state.repos.includes(repo)) state.repos.push(repo);
        state.repoConfigs[repo] ??= { ...defaults };
      }
    });
  }

  rememberRemoteRepos(items = []) {
    const incoming = [];
    for (const item of Array.isArray(items) ? items : []) {
      const repo = normalizeRepoSlug(typeof item === 'string' ? item : item?.repo);
      if (!repo) continue;
      incoming.push({
        repo,
        description: String(item?.description || '').slice(0, 140),
        stars: Number(item?.stars || 0) || 0,
      });
    }
    if (!incoming.length) return this.load();
    return this.update(state => {
      const merged = [];
      const seen = new Set();
      for (const entry of [...incoming, ...(state.recentRemoteRepos || [])]) {
        const repo = normalizeRepoSlug(entry?.repo);
        if (!repo) continue;
        const key = repo.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        merged.push({
          repo,
          description: String(entry?.description || '').slice(0, 140),
          stars: Number(entry?.stars || 0) || 0,
        });
        if (merged.length >= 60) break;
      }
      state.recentRemoteRepos = merged;
    });
  }

  rememberAgyProject(paths = [], projectId = '') {
    if (!isRealAgyProjectId(projectId)) return this.load();
    const cleaned = (Array.isArray(paths) ? paths : [paths]).map(normalizeFsPath).filter(Boolean);
    if (!cleaned.length) return this.load();
    return this.update(state => {
      state.agyProjects ??= {};
      for (const p of cleaned) state.agyProjects[p] = String(projectId).trim();
    });
  }

  resolveAgyProject(localPath) {
    const target = normalizeFsPath(localPath);
    if (!target) return '';
    const map = this.load().agyProjects || {};
    let bestPath = '';
    let bestId = '';
    for (const [root, id] of Object.entries(map)) {
      if (!isRealAgyProjectId(id)) continue;
      const normRoot = normalizeFsPath(root);
      if (!normRoot) continue;
      const exact = target === normRoot;
      const child = target.startsWith(normRoot + '/');
      if ((exact || child) && normRoot.length > bestPath.length) {
        bestPath = normRoot;
        bestId = String(id).trim();
      }
    }
    return bestId;
  }

  setRepoConfig(input, { localPath, targetVersion, roleMode, replyStyleId, forkRepo }) {
    const repo = slugOf(input);
    return this.update(state => {
      const config = state.repoConfigs[repo] ??= { ...defaults };
      if (roleMode !== undefined) {
        if (!['auto', 'maintainer', 'contributor'].includes(roleMode)) throw new Error('无效工作模式');
        config.roleMode = roleMode;
      }
      if (replyStyleId !== undefined) config.replyStyleId = replyStyleId;
      if (forkRepo !== undefined) config.forkRepo = forkRepo ? slugOf(forkRepo) : '';
      for (const [field, value] of [[state.localPaths, localPath], [state.targetVersions, targetVersion]]) {
        if (value === undefined) continue;
        if (value.trim()) field[repo] = value.trim();
        else delete field[repo];
      }
    });
  }

  getTasksForRepos(platform, repos, kind, viewer = '', host = 'github.com') {
    const result = {};
    for (const task of Object.values(this.load().tasks)) {
      if (task.platform !== platform || task.kind !== kind || !repos.includes(task.repo) || task.status === 'idle' ||
          (task.host || 'github.com') !== host || (task.viewer && task.viewer !== viewer)) continue;
      const key = `${task.repo}#${task.number}`;
      if (!task.historical || !result[key]) result[key] = task;
    }
    return result;
  }

  getTasksForRepo(platform, repo, kind, viewer, host) {
    return Object.fromEntries(Object.values(this.getTasksForRepos(platform, [repo], kind, viewer, host)).map(task => [task.number, task]));
  }

  getTask(...args) { return this.load().tasks[makeTaskKey(...args)] || null; }

  upsertTask(platform, repo, kind, number, patch) {
    const key = makeTaskKey(platform, repo, kind, number, patch.viewer, patch.host);
    return this.update(state => {
      state.tasks[key] = { platform, repo, kind, number, ...state.tasks[key], ...patch, updatedAt: new Date().toISOString() };
    }).tasks[key];
  }

  deleteTask(...args) {
    const key = makeTaskKey(...args);
    let removed;
    this.update(state => {
      removed = state.tasks[key];
      delete state.tasks[key];
    });
    return removed;
  }
}
