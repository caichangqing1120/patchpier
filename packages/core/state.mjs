import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { isValidRepoSlug, normalizeRepoSlug } from './github.mjs';

export const DEFAULT_STATE_PATH = join(homedir(), '.config', 'github-issue-pilot', 'state.json');

export function makeTaskKey(platform, repo, kind, number) {
  return `${platform}:${normalizeRepoSlug(repo)}:${kind === 'pr' ? 'pr' : 'issue'}:${Number(number)}`;
}

function emptyState() {
  return {
    version: 1,
    repos: [],
    selectedRepo: '',
    selectedRepos: [],
    localPaths: {},
    targetVersions: {},
    tasks: {},
  };
}

export class PluginStateStore {
  constructor(filePath = process.env.GITHUB_ISSUES_STATE_PATH || DEFAULT_STATE_PATH) {
    this.filePath = filePath;
  }

  load() {
    if (!existsSync(this.filePath)) {
      return emptyState();
    }
    try {
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf8'));
      const repos = Array.isArray(parsed?.repos) ? [...new Set(parsed.repos.filter(isValidRepoSlug))] : [];
      const selectedRepo = isValidRepoSlug(parsed?.selectedRepo) && repos.includes(parsed.selectedRepo)
        ? parsed.selectedRepo
        : (repos[0] || '');
      let selectedRepos = Array.isArray(parsed?.selectedRepos)
        ? [...new Set(parsed.selectedRepos.filter((r) => isValidRepoSlug(r) && repos.includes(r)))]
        : [];
      if (selectedRepos.length === 0 && selectedRepo) {
        selectedRepos = [selectedRepo];
      }
      return {
        version: 1,
        repos,
        selectedRepo: selectedRepos[0] || selectedRepo,
        selectedRepos,
        localPaths: parsed?.localPaths && typeof parsed.localPaths === 'object' ? { ...parsed.localPaths } : {},
        targetVersions: parsed?.targetVersions && typeof parsed.targetVersions === 'object' ? { ...parsed.targetVersions } : {},
        tasks: parsed?.tasks && typeof parsed.tasks === 'object' ? { ...parsed.tasks } : {},
      };
    } catch {
      return emptyState();
    }
  }

  save(state) {
    mkdirSync(dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.tmp.${process.pid}.${Date.now()}`;
    writeFileSync(tmp, JSON.stringify(state, null, 2) + '\n', 'utf8');
    renameSync(tmp, this.filePath);
    return state;
  }

  addRepo(repoInput, { localPath = '', select = true } = {}) {
    const slug = normalizeRepoSlug(repoInput);
    if (!isValidRepoSlug(slug)) {
      throw new Error(`无效的仓库格式，请使用 owner/repo（收到：${repoInput}）`);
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
    state.selectedRepo = state.selectedRepos[0] || '';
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
    state.selectedRepo = list[0] || '';
    return this.save(state);
  }

  setRepoConfig(repoInput, { localPath, targetVersion } = {}) {
    const slug = normalizeRepoSlug(repoInput);
    if (!isValidRepoSlug(slug)) throw new Error(`无效仓库：${repoInput}`);
    const state = this.load();
    if (typeof localPath === 'string') {
      if (localPath.trim()) state.localPaths[slug] = localPath.trim();
      else delete state.localPaths[slug];
    }
    if (typeof targetVersion === 'string') {
      if (targetVersion.trim()) state.targetVersions[slug] = targetVersion.trim();
      else delete state.targetVersions[slug];
    }
    return this.save(state);
  }

  getTasksForRepos(platform, repos, kind) {
    const k = kind === 'pr' ? 'pr' : 'issue';
    const slugs = new Set((Array.isArray(repos) ? repos : [repos]).map(normalizeRepoSlug).filter(isValidRepoSlug));
    const state = this.load();
    const result = {};
    for (const value of Object.values(state.tasks)) {
      if (!value || value.status === 'idle') continue;
      if (value.platform === platform && value.kind === k && slugs.has(value.repo)) {
        result[`${value.repo}#${value.number}`] = value;
      }
    }
    return result;
  }

  getTasksForRepo(platform, repo, kind) {
    const slug = normalizeRepoSlug(repo);
    const k = kind === 'pr' ? 'pr' : 'issue';
    const prefix = `${platform}:${slug}:${k}:`;
    const state = this.load();
    const result = {};
    for (const [key, value] of Object.entries(state.tasks)) {
      if (key.startsWith(prefix) && value && value.status !== 'idle') {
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
      kind: kind === 'pr' ? 'pr' : 'issue',
      number: Number(number),
      status: 'idle',
      createdAt: new Date().toISOString(),
    };
    state.tasks[key] = {
      ...prev,
      ...patch,
      updatedAt: new Date().toISOString(),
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
}
