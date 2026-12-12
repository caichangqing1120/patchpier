import {
  checkGhAuth,
  detectRepoFromPath,
  findRelatedCommits,
  getItemDetail,
  getViewerLogin,
  inspectLocalRepoGit,
  listMultiRepoItems,
  listRepoItems,
  listUserRepos,
  normalizeRepoSlug,
  postReplyAndClose,
  reopenItem,
} from './github.mjs';
import {
  MOTTY_STYLE_GUIDE,
  buildMottyReplyDraft,
  buildPushAndReplyMessage,
  buildSolvePrompt,
  buildVerifyPrompt,
  findUnfilledPlaceholders,
  inferIssueCategory,
} from './motty-style.mjs';
import { PluginStateStore, makeTaskKey } from './state.mjs';

export {
  MOTTY_STYLE_GUIDE,
  PluginStateStore,
  buildMottyReplyDraft,
  buildPushAndReplyMessage,
  buildSolvePrompt,
  buildVerifyPrompt,
  checkGhAuth,
  detectRepoFromPath,
  findRelatedCommits,
  findUnfilledPlaceholders,
  getItemDetail,
  getViewerLogin,
  inferIssueCategory,
  inspectLocalRepoGit,
  listMultiRepoItems,
  listRepoItems,
  listUserRepos,
  makeTaskKey,
  normalizeRepoSlug,
  postReplyAndClose,
  reopenItem,
};

/**
 * Create a platform-agnostic JSON API router for both Antigravity Sidecar and DSH Host.
 *
 * Host adapters inject optional `hostHooks`:
 * - `resolveSessionStates(tasks)` -> Map/Record of sessionId -> { running: boolean, exists: boolean }
 * - `startSolveSession({ title, prompt, cwd, repo, kind, number })` -> { sessionId }
 * - `sendSessionMessage({ sessionId, message, cwd, repo, kind, number })` -> { ok: true }
 */
export function createGithubIssuesApi({ platform = 'agy', store = new PluginStateStore(), hostHooks = {} } = {}) {
  async function syncTaskStates(repos, kind, items) {
    const tasks = store.getTasksForRepos(platform, repos, kind);
    const entries = Object.entries(tasks);
    if (entries.length === 0) return tasks;

    const itemByKey = new Map((items || []).map((it) => [`${it.repo}#${it.number}`, it]));
    let liveMap = {};
    if (typeof hostHooks.resolveSessionStates === 'function') {
      try {
        liveMap = (await hostHooks.resolveSessionStates(entries.map(([, t]) => t))) || {};
      } catch {
        liveMap = {};
      }
    }

    const nextTasks = {};
    for (const [key, task] of entries) {
      let updated = { ...task };
      const ghItem = itemByKey.get(key);
      const live = task.sessionId ? liveMap[task.sessionId] : null;

      if (ghItem && (ghItem.state === 'closed' || ghItem.state === 'merged')) {
        if (updated.status === 'pushing' || updated.status === 'review' || updated.status === 'running') {
          updated = store.upsertTask(platform, task.repo, kind, Number(task.number), { status: 'closed' });
        }
      } else if (live) {
        if (live.running && updated.status !== 'pushing') {
          if (updated.status !== 'running') {
            updated = store.upsertTask(platform, task.repo, kind, Number(task.number), { status: 'running' });
          }
        } else if (!live.running && updated.status === 'running') {
          updated = store.upsertTask(platform, task.repo, kind, Number(task.number), { status: 'review' });
        } else if (!live.running && updated.status === 'pushing') {
          updated = store.upsertTask(platform, task.repo, kind, Number(task.number), { status: 'review' });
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
        listUserRepos({ force: forceRefreshRepos }),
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

      const selectedRepos = state.selectedRepos.length > 0
        ? state.selectedRepos
        : (state.repos[0] ? [state.repos[0]] : (accountRepos[0]?.repo ? [accountRepos[0].repo] : []));
      const activeRepo = selectedRepos[0] || '';
      const localPath = activeRepo ? state.localPaths[activeRepo] || '' : '';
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
        gitInfo,
      };
    },

    async listAccountRepos({ force = true } = {}) {
      const accountRepos = await listUserRepos({ force });
      return { ok: true, accountRepos };
    },

    async listItems({ repos, repo, kind = 'issue', filter = 'open', search = '', perPage = 40 }) {
      const state = store.load();
      let targetRepos = [];
      if (Array.isArray(repos)) {
        targetRepos = repos.map(normalizeRepoSlug).filter(Boolean);
      } else if (repo) {
        const one = normalizeRepoSlug(repo);
        if (one) targetRepos = [one];
      } else {
        targetRepos = state.selectedRepos.length > 0 ? state.selectedRepos : (state.repos[0] ? [state.repos[0]] : []);
      }

      if (targetRepos.length === 0) {
        return {
          ok: true,
          repo: '',
          repos: [],
          kind,
          filter,
          viewer: await getViewerLogin(),
          items: [],
          tasks: {},
          errors: [],
          gitInfo: { available: false },
        };
      }

      const data = await listMultiRepoItems({ repos: targetRepos, kind, filter, search, perPage });
      const tasks = await syncTaskStates(targetRepos, kind, data.items);
      const primaryRepo = targetRepos[0] || '';
      const localPath = state.localPaths[primaryRepo] || '';
      const gitInfo = localPath ? await inspectLocalRepoGit(localPath) : { available: false };
      return {
        ok: true,
        repo: primaryRepo,
        ...data,
        tasks,
        localPath,
        targetVersion: state.targetVersions[primaryRepo] || gitInfo.nextVersion || '',
        gitInfo,
      };
    },

    async getDetail({ repo, kind = 'issue', number }) {
      const state = store.load();
      const slug = normalizeRepoSlug(repo);
      const detail = await getItemDetail({ repo: slug, kind, number });
      const localPath = state.localPaths[slug] || '';
      const [gitInfo, relatedCommits] = localPath
        ? await Promise.all([inspectLocalRepoGit(localPath), findRelatedCommits(localPath, number)])
        : [{ available: false }, []];
      const targetVersion = state.targetVersions[slug] || gitInfo.nextVersion || '';
      const task = store.getTask(platform, slug, kind, number);
      const suggestedTemplate = inferIssueCategory(detail);
      const matchedSha = relatedCommits[0]?.sha || '';
      const replyDraft = buildMottyReplyDraft({
        item: detail,
        template: suggestedTemplate,
        shortSha: matchedSha || '<commit>',
        nextVersion: targetVersion,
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
        replyDraft,
      };
    },

    async addRepo({ repo, localPath = '' }) {
      const state = store.addRepo(repo, { localPath, select: true });
      return {
        ok: true,
        repos: state.repos,
        selectedRepo: state.selectedRepo,
        selectedRepos: state.selectedRepos,
        localPaths: state.localPaths,
      };
    },

    async removeRepo({ repo }) {
      const state = store.removeRepo(repo);
      return {
        ok: true,
        repos: state.repos,
        selectedRepo: state.selectedRepo,
        selectedRepos: state.selectedRepos,
      };
    },

    async selectRepo({ repo, repos }) {
      const state = Array.isArray(repos) ? store.selectRepos(repos) : store.selectRepo(repo);
      return {
        ok: true,
        repos: state.repos,
        selectedRepo: state.selectedRepo,
        selectedRepos: state.selectedRepos,
      };
    },

    async selectRepos({ repos }) {
      const state = store.selectRepos(repos);
      return {
        ok: true,
        repos: state.repos,
        selectedRepo: state.selectedRepo,
        selectedRepos: state.selectedRepos,
      };
    },

    async updateRepoConfig({ repo, localPath, targetVersion }) {
      const state = store.setRepoConfig(repo, { localPath, targetVersion });
      return { ok: true, localPaths: state.localPaths, targetVersions: state.targetVersions };
    },

    async prepareSolve({ repo, kind = 'issue', number, workspacePath = '' }) {
      const state = store.load();
      const slug = normalizeRepoSlug(repo);
      const detail = await getItemDetail({ repo: slug, kind, number });
      const localPath = state.localPaths[slug] || workspacePath || '';
      const gitInfo = localPath ? await inspectLocalRepoGit(localPath) : { available: false };
      const targetVersion = state.targetVersions[slug] || gitInfo.nextVersion || '';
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
        detail,
      };
    },

    async startSolve({ repo, kind = 'issue', number, workspacePath = '', projectId = '' }) {
      const prepared = await this.prepareSolve({ repo, kind, number, workspacePath });
      if (typeof hostHooks.startSolveSession !== 'function') {
        // Client-driven host (e.g. DSH browser side creates the session via ctx.sessions.create)
        return { ...prepared, clientManaged: true };
      }
      const created = await hostHooks.startSolveSession({
        title: prepared.title,
        prompt: prepared.prompt,
        cwd: prepared.localPath,
        projectId,
        repo: prepared.repo,
        kind: prepared.kind,
        number: prepared.number,
      });
      const task = store.upsertTask(platform, prepared.repo, prepared.kind, prepared.number, {
        status: 'running',
        sessionId: created.sessionId,
        title: prepared.title,
        localPath: prepared.localPath,
        targetVersion: prepared.targetVersion,
      });
      return { ok: true, task, sessionId: created.sessionId, title: prepared.title };
    },

    async recordTask({ repo, kind = 'issue', number, status, sessionId, title, localPath, targetVersion }) {
      const patch = {};
      if (status !== undefined) patch.status = status;
      if (sessionId !== undefined) patch.sessionId = sessionId;
      if (title !== undefined) patch.title = title;
      if (localPath !== undefined) patch.localPath = localPath;
      if (targetVersion !== undefined) patch.targetVersion = targetVersion;
      const task = store.upsertTask(platform, repo, kind, number, patch);
      return { ok: true, task };
    },

    async cancelTask({ repo, kind = 'issue', number }) {
      const removed = store.deleteTask(platform, repo, kind, number);
      return { ok: true, removed, banner: '已取消会话' };
    },

    async triggerPushReply({ repo, kind = 'issue', number, extraNote = '', projectId = '' }) {
      const state = store.load();
      const slug = normalizeRepoSlug(repo);
      const task = store.getTask(platform, slug, kind, number);
      if (!task?.sessionId) {
        throw new Error('该条目尚未关联会话，请先点击「解决」或使用「直接回复并关闭」。');
      }
      const localPath = task.localPath || state.localPaths[slug] || '';
      const gitInfo = localPath ? await inspectLocalRepoGit(localPath) : { available: false };
      const targetVersion = task.targetVersion || state.targetVersions[slug] || gitInfo.nextVersion || '';
      const message = buildPushAndReplyMessage({ repo: slug, kind, number, targetVersion, extraNote });

      if (typeof hostHooks.sendSessionMessage === 'function') {
        await hostHooks.sendSessionMessage({
          sessionId: task.sessionId,
          message,
          projectId,
          repo: slug,
          kind,
          number,
        });
      }
      const updated = store.upsertTask(platform, slug, kind, number, { status: 'pushing' });
      return { ok: true, task: updated, sessionId: task.sessionId, message, clientManaged: typeof hostHooks.sendSessionMessage !== 'function' };
    },

    async prepareVerify({ repo, kind = 'issue', number, workspacePath = '' }) {
      const state = store.load();
      const slug = normalizeRepoSlug(repo);
      const detail = await getItemDetail({ repo: slug, kind, number });
      const localPath = state.localPaths[slug] || workspacePath || '';
      const [gitInfo, relatedCommits] = localPath
        ? await Promise.all([inspectLocalRepoGit(localPath), findRelatedCommits(localPath, number)])
        : [{ available: false }, []];
      const targetVersion = state.targetVersions[slug] || gitInfo.nextVersion || '';
      const prompt = buildVerifyPrompt({ repo: slug, detail, localPath, gitInfo, relatedCommits, targetVersion });
      const title = `核查 #${detail.number} ${detail.title}`.slice(0, 100);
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
        detail,
      };
    },

    async startVerify({ repo, kind = 'issue', number, workspacePath = '', projectId = '' }) {
      const prepared = await this.prepareVerify({ repo, kind, number, workspacePath });
      if (typeof hostHooks.startSolveSession !== 'function') {
        return { ...prepared, clientManaged: true };
      }
      const created = await hostHooks.startSolveSession({
        title: prepared.title,
        prompt: prepared.prompt,
        cwd: prepared.localPath,
        projectId,
        repo: prepared.repo,
        kind: prepared.kind,
        number: prepared.number,
      });
      const task = store.upsertTask(platform, prepared.repo, prepared.kind, prepared.number, {
        status: 'running',
        sessionId: created.sessionId,
        title: prepared.title,
        localPath: prepared.localPath,
        targetVersion: prepared.targetVersion,
      });
      return { ok: true, task, sessionId: created.sessionId, title: prepared.title };
    },

    async directReplyAndClose({ repo, kind = 'issue', number, body, close = true, mergePr = false, mergeMethod = 'squash' }) {
      const placeholders = findUnfilledPlaceholders(body);
      if (placeholders.length > 0) {
        throw new Error(`回复草稿仍包含未填写的模板占位符（${placeholders.join('、')}），请先核实代码并补全真实内容后再发布。`);
      }
      const result = await postReplyAndClose({ repo, kind, number, body, close, mergePr, mergeMethod });
      const task = store.upsertTask(platform, repo, kind, number, {
        status: close || mergePr ? 'closed' : 'review',
        lastReplyUrl: result.commentUrl,
      });
      return { ...result, task };
    },

    async reopen({ repo, kind = 'issue', number }) {
      const result = await reopenItem({ repo, kind, number });
      const existing = store.getTask(platform, repo, kind, number);
      if (existing) {
        store.upsertTask(platform, repo, kind, number, { status: 'review' });
      }
      return result;
    },

    async buildDraft({ repo, kind = 'issue', number, template, shortSha, nextVersion, rootCause, fixSummary, implementation, unverifiedNote }) {
      const state = store.load();
      const slug = normalizeRepoSlug(repo);
      const localPath = state.localPaths[slug] || '';
      const [gitInfo, relatedCommits] = localPath
        ? await Promise.all([inspectLocalRepoGit(localPath), findRelatedCommits(localPath, number)])
        : [{ available: false }, []];
      const resolvedSha = shortSha || relatedCommits[0]?.sha || '<commit>';
      const resolvedVer = nextVersion ?? (state.targetVersions[slug] || gitInfo.nextVersion || '');
      const draft = buildMottyReplyDraft({
        item: { kind, number: Number(number) },
        template,
        shortSha: resolvedSha,
        nextVersion: resolvedVer,
        rootCause,
        fixSummary,
        implementation,
        unverifiedNote,
      });
      return { ok: true, draft, shortSha: resolvedSha, nextVersion: resolvedVer, relatedCommits };
    },
  };
}
