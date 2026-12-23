import { createHash, randomUUID } from 'node:crypto';
import { dirname } from 'node:path';
import * as gh from './github.mjs';
import { host } from './github.mjs';
import { isRateLimitError, shouldPollTask } from './polling.mjs';
import { PluginStateStore, makeTaskKey } from './state.mjs';
import { styleApi, styles, resolveEffectiveReplyStyle, templateFor, buildMottyReplyDraft, buildSolvePrompt,
  buildPushAndReplyMessage, findUnfilledPlaceholders } from './reply-styles.mjs';

export * from './state.mjs';
export * from './github.mjs';
export * from './reply-styles.mjs';

export function getAllowedActions({ roleMode, repoMeta, item, task, viewer }) {
  const maintainer = repoMeta?.canPush === true && roleMode !== 'contributor';
  const pr = item.kind === 'pr';
  const ownItem = !!viewer && item.author?.login?.toLowerCase() === viewer.toLowerCase();
  const own = pr && ownItem;
  const workflowRole = maintainer ? 'maintainer' : !pr ? 'contributor' : own ? 'author' : 'reviewer';
  const open = item.state === 'open';
  const assignees = Array.isArray(item.assignees) ? item.assignees.map(a => a?.login).filter(Boolean) : [];
  const assignedToMe = !!viewer && assignees.some(login => login.toLowerCase() === viewer.toLowerCase());
  const assignedToOthers = workflowRole === 'contributor' && !pr && assignees.length > 0 && !assignedToMe;
  const writable = open && workflowRole !== 'reviewer' && !assignedToOthers;
  const eligible = writable && !task?.historical && task?.viewer === viewer && task.workflowRole === workflowRole && !!task.sessionId;
  return { workflowRole, assignedToOthers, ownItem, comment: !!viewer, close: (maintainer || ownItem) && open, mergePr: maintainer && pr && open,
    reopen: maintainer && item.state === 'closed' && !item.merged, solve: writable, verify: true,
    push: eligible && task.operation === 'solve' && task.status === 'review',
    retry: eligible && task.operation === 'push' && task.status === 'failed' };
}

function reference(input) {
  const repo = gh.normalizeRepoSlug(input.repo);
  const kind = input.kind ?? 'issue';
  const number = Number(input.number);
  if (!repo || !['issue', 'pr'].includes(kind) || !Number.isSafeInteger(number) || number < 1) throw new Error('无效条目');
  return { repo, kind, number };
}

function config(state) {
  const { repos, selectedRepo, selectedRepos, localPaths, targetVersions, repoConfigs, recentRemoteRepos } = state;
  return { ok: true, repos, selectedRepo, selectedRepos, localPaths, targetVersions, repoConfigs, recentRemoteRepos: recentRemoteRepos || [], ...styles(state) };
}

function callback(task) {
  if (task.platform !== 'codex') return '';
  const { taskId, runId, repo, kind, number, operation } = task;
  const stage = operation === 'solve' || operation === 'verify' ? 'review' : kind === 'issue' && task.workflowRole === 'maintainer' ? 'closed' : 'pr_submitted';
  return `\n阶段结束时通过 patchpier_report_stage_done 上报本阶段结果，参数 ${JSON.stringify({ taskId, runId, repo, kind, number, operation })}，附 outcome=succeeded/failed/cancelled/unknown、stage=${stage}（维护者 Issue 的旧会话也兼容 stage=review）和实际 prUrl 或 error。不得代替下一阶段授权。`;
}

async function remoteFacts(task, prUrl) {
  const facts = {};
  if (task.kind === 'issue') {
    facts.itemState = (await gh.getItem(task)).state;
    if (task.workflowRole !== 'contributor') return { ...facts, status: facts.itemState === 'closed' ? 'closed' : 'unknown', lastError: '' };
  }
  let number = task.prNumber || (task.kind === 'pr' ? task.number : 0);
  if (prUrl) {
    const id = Number(prUrl.split('/').at(-1));
    if (!Number.isSafeInteger(id) || id <= 0 || prUrl !== `https://${host}/${task.repo}/pull/${id}` || (number && id !== number)) throw new Error('PR 地址不匹配');
    number = id;
  }
  if (!number) {
    const matches = await gh.findMatchingPulls(task);
    if (matches.length !== 1) return { ...facts, status: 'unknown', lastError: `精确匹配到 ${matches.length} 个 PR，需核查远端` };
    number = matches[0].number;
  }
  const pr = await gh.getPrSummary({ repo: task.repo, number });
  if (task.kind === 'pr') facts.itemState = pr.state;
  if (pr.headRepo.toLowerCase() !== (task.headRepo || '').toLowerCase() || pr.headRef !== task.head || pr.baseRef !== task.base ||
      (task.workflowRole !== 'maintainer' && pr.author.login.toLowerCase() !== task.viewer.toLowerCase())) throw new Error('PR 来源或分支不匹配');
  const closed = pr.merged || pr.state === 'closed';
  const submitted = task.workflowRole === 'contributor' || (task.workflowRole === 'author' && pr.headSha !== task.originalHeadSha);
  return { ...facts, prNumber: number, prUrl: pr.url, headSha: pr.headSha, prState: pr.state, reviewDecision: pr.reviewDecision,
    status: closed ? 'closed' : submitted ? 'pr_submitted' : 'unknown', lastError: pr.warnings.join('；') };
}

async function finalizeMaintainerIssuePush(task, viewer) {
  if (task.operation !== 'push' || task.workflowRole !== 'maintainer' || task.kind !== 'issue') return null;
  const detail = await gh.getItemDetail(task);
  if (detail.state === 'closed') return { status: 'closed', itemState: 'closed' };

  const previousComments = new Set(task.evidence?.preexistingCommentUrls || []);
  const reply = detail.comments.find(comment => comment.author?.toLowerCase() === viewer.toLowerCase() &&
    (!previousComments.size || !previousComments.has(comment.url)));
  if (!reply) {
    return { status: 'unknown', lastError: '未找到本次 Push & Reply 的 GitHub 回复，Issue 保持打开' };
  }

  const evidence = { ...task.evidence, commentUrl: reply.url };
  try {
    await gh.postReplyAndClose({
      repo: task.repo,
      kind: task.kind,
      number: task.number,
      body: '',
      close: true,
      closeOnly: true,
      viewer,
      item: detail,
      evidence,
    });
  } catch (error) {
    return { status: 'failed', lastError: `自动关闭 Issue 失败：${error.message}`, evidencePatch: evidence };
  }
  return { status: 'closed', itemState: 'closed', lastReplyUrl: reply.url, evidencePatch: evidence };
}

function directBusy(record) {
  if (!record?.busy) return false;
  if (!Number.isSafeInteger(record.pid) || record.pid <= 0) return true;
  try {
    process.kill(record.pid, 0);
    return true;
  } catch (error) {
    return error.code !== 'ESRCH';
  }
}

function canFinishOwnClose(record, item, actions) {
  return actions.ownItem && item.state === 'closed' && record.close && !record.mergePr &&
    (record.closeOnly === true || !!record.evidence?.commentUrl);
}

function sameTarget(entry, target, targetHost) {
  return entry && (entry.host || 'github.com') === targetHost &&
    (entry.viewer || '').toLowerCase() === (target.viewer || '').toLowerCase() &&
    (entry.repo || '').toLowerCase() === (target.repo || '').toLowerCase() &&
    entry.kind === target.kind && Number(entry.number) === Number(target.number);
}

function assertNoCrossPlatformConflict(state, target, targetHost, currentKey) {
  for (const [id, record] of Object.entries(state.directReplies || {})) {
    if (!directBusy(record)) continue;
    const parts = id.split(':');
    const recTarget = { host: parts[1], viewer: parts[2], repo: parts[3], kind: parts[4], number: Number(parts[5]) };
    if (sameTarget(recTarget, target, targetHost)) throw new Error('已有动作进行中');
  }
  for (const [id, existing] of Object.entries(state.tasks || {})) {
    if (id === currentKey || existing?.historical) continue;
    if (sameTarget(existing, target, targetHost) && ['dispatching', 'running', 'pushing'].includes(existing.status)) {
      throw new Error('其他端已有动作进行中');
    }
  }
}

export function createPatchPierApi({ platform = 'agy', store = new PluginStateStore(), hostHooks = {} } = {}) {
  const key = task => makeTaskKey(platform, task.repo, task.kind, task.number, task.viewer, host);
  async function identity(input = {}, { fresh = true } = {}) {
    const auth = await gh.checkGhAuth(fresh);
    const viewer = auth.login;
    const accounts = store.load().repoMetaCache[host];
    if (accounts && (!viewer || Object.keys(accounts).some(login => login !== viewer))) {
      store.update(state => { delete state.repoMetaCache[host]; });
    }
    if (!viewer) throw new Error(auth.error || 'GitHub 未登录');
    if (input.viewer && input.viewer !== viewer) throw new Error('账号已切换，请刷新');
    return viewer;
  }

  function current(state, input, viewer) {
    const task = Object.values(state.tasks).find(entry => entry.taskId === input.taskId && entry.platform === platform && entry.viewer === viewer && entry.host === host);
    if (!task || task.historical || !input.runId || task.runId !== input.runId || task.status === 'cancelled' ||
        (input.sessionId && (task.sessionId || task.reportedSession) && input.sessionId !== (task.sessionId || task.reportedSession))) throw new Error('任务、会话或运行标识无效或过期');
    return task;
  }

  function change(input, viewer, mutator) {
    let task;
    store.update(state => {
      task = current(state, input, viewer);
      mutator(task, state);
      task.updatedAt = new Date().toISOString();
    });
    return { ok: true, task };
  }

  async function inspect(input, full = true, { fresh = true } = {}) {
    const ref = reference(input);
    const viewer = await identity(input, { fresh });
    const [item, repoMeta] = await Promise.all([full ? gh.getItemDetail(ref) : gh.getItem(ref), gh.repoMetadata(ref.repo, viewer, store, fresh)]);
    const state = store.load();
    const task = state.tasks[key({ ...ref, viewer })];
    const roleMode = state.repoConfigs[ref.repo]?.roleMode;
    const allowedActions = getAllowedActions({ roleMode, repoMeta, item, task, viewer });
    return { ...ref, state, viewer, item, task, allowedActions, repoMeta };
  }

  async function detailFor(input, { fresh = false } = {}) {
    const { state, item, repo, kind, number, viewer, task, allowedActions, repoMeta } = await inspect(input, true, { fresh });
    const hit = await gh.detectRepoFromPath(state.localPaths[repo], viewer, store);
    const binding = hit?.repo?.toLowerCase() === repo.toLowerCase() ? hit : null;
    const localPath = binding?.localPath || '';
    const [gitInfo, relatedCommits] = await Promise.all([gh.inspectLocalRepoGit(localPath), gh.findRelatedCommits(localPath, number)]);
    const targetVersion = input.targetVersion ?? input.nextVersion ?? state.targetVersions[repo] ?? '';
    const matchedSha = input.shortSha || (item.merged && item.mergeSha.slice(0, 8)) || relatedCommits[0]?.sha || '';
    const style = resolveEffectiveReplyStyle(state, repo, input.overrideStyleId);
    const suggestedTemplate = templateFor(item, input.template);
    const workflowRole = allowedActions.workflowRole;
    const direct = state.directReplies?.[key({ repo, kind, number, viewer })];
    const pendingDirect = direct && !direct.done && !directBusy(direct) &&
      (workflowRole === 'maintainer' || allowedActions.close || canFinishOwnClose(direct, item, allowedActions))
      ? { mergePr: direct.mergePr, close: direct.close, closeOnly: direct.closeOnly === true, body: direct.body, mergeMethod: direct.mergeMethod } : null;
    const replyDraft = buildMottyReplyDraft({ ...input, style, item, workflowRole, shortSha: matchedSha, targetVersion, template: suggestedTemplate });
    return { ...config(state), repo, kind, number, viewer, task, allowedActions, pendingDirect, workflowRole, binding, localPath, gitInfo,
      relatedCommits, matchedSha, verifiedByCode: false, detail: item, targetVersion, suggestedTemplate, replyDraft, style, base: item.baseRef || repoMeta.defaultBranch };
  }

  async function prepare(input, operation) {
    let data = await detailFor(input, { fresh: false });
    if (!data.localPath && !data.localPaths?.[data.repo]) {
      const extraRoots = Object.values(data.localPaths || {}).filter(Boolean).map(p => dirname(p));
      const found = await gh.findLocalReposForSlug({
        repo: data.repo,
        viewer: data.viewer,
        store,
        workspacePaths: input.workspacePaths || (input.workspacePath ? [input.workspacePath] : []),
        extraRoots,
      });
      if (found.length === 1) {
        store.setRepoConfig(data.repo, { localPath: found[0].localPath, forkRepo: found[0].forkRepo || undefined });
        data = await detailFor(input, { fresh: false });
      }
    }
    const { localPath, repo, viewer, base, detail, gitInfo, workflowRole, binding } = data;
    if (operation === 'solve') {
      if (data.allowedActions.assignedToOthers) {
        const who = (detail.assignees || []).map(a => `@${a.login}`).join(', ');
        throw new Error(`该 Issue 已指派给 ${who}，不能参与贡献`);
      }
      if (!data.allowedActions.solve) throw new Error('仅允许只读审阅');
      if (!localPath) throw new Error('请先在配置中绑定匹配的本地目录');
      if (workflowRole === 'contributor' && gitInfo.dirty) throw new Error('目录有未提交改动，已暂停，不自动清理');
      if (workflowRole !== 'contributor' && (!gitInfo.branch || gitInfo.branch === 'HEAD')) {
        throw new Error('本地目录当前处于游离 HEAD（未在分支上），请先切换分支');
      }
      if (workflowRole === 'author' && (binding.forkRepo?.toLowerCase() !== detail.headRepo?.toLowerCase() || gitInfo.branch !== detail.headRef || !binding.forkRepo)) throw new Error('需要本人原 Fork 和 PR 分支');
      if (workflowRole === 'maintainer' && binding.origin.toLowerCase() !== repo.toLowerCase()) throw new Error('维护者推送目标不匹配');
    }
    const guides = operation === 'verify' || workflowRole === 'reviewer'
      ? []
      : await gh.discoverContributionGuides({ localPath, repo, ref: base, viewer });
    const prompt = buildSolvePrompt({ ...data, operation, guides });
    return { ...data, guides, prompt, title: `${operation === 'verify' ? '核查 ' : ''}#${detail.number} ${detail.title}`.slice(0, 100) };
  }

  async function confirmDispatch(input, projectId) {
    const viewer = await identity(input);
    return change(input, viewer, task => {
      if (typeof input.delivered !== 'boolean') throw new Error('缺少投递结果');
      if (task.delivered !== undefined && task.delivered !== input.delivered) throw new Error('投递回执冲突');
      if (input.delivered && input.sessionId) task.sessionId = input.sessionId;
      if (projectId) task.projectId = projectId;
      if (task.outcome || !['dispatching', 'pushing'].includes(task.status)) return;
      task.delivered = input.delivered;
      if (input.delivered) task.status = task.operation === 'push' ? 'pushing' : 'running';
      else Object.assign(task, { status: 'failed', lastError: input.error || '投递失败' });
    });
  }

  async function deliver(task, prepared) {
    const push = task.operation === 'push';
    const hook = push ? hostHooks.sendSessionMessage : hostHooks.startSolveSession;
    const payload = { ...prepared, task, sessionId: task.sessionId, cwd: task.localPath };
    if (!hook) return { ...payload, ok: true, clientManaged: true };
    let response;
    try {
      response = await hook(payload);
      if (response?.ok === false || (!push && !response?.sessionId)) throw new Error('宿主未确认会话');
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
    if (operation === 'solve' && workflowRole === 'contributor' && kind === 'issue') {
      claim = await gh.claimIssue({ repo, number, viewer, guides: prepared.guides || [] });
    }
    const task = { platform, host, repo, kind, number, viewer, workflowRole, operation, title, localPath, binding,
      taskId: randomUUID(), runId: randomUUID(), sessionId: '', status: 'dispatching', branch: gitInfo.branch,
      targetVersion, versionSource: 'explicit', evidence: claim ? { claim } : {}, lastError: '', base, head: detail.headRef, headRepo: detail.headRepo,
      headSha: detail.headSha, originalHeadSha: detail.headSha, prNumber: kind === 'pr' ? number : null, prUrl: kind === 'pr' ? detail.url : '',
      createdAt: new Date().toISOString() };
    store.update(state => {
      const id = key(task);
      const previous = state.tasks[id];
      assertNoCrossPlatformConflict(state, task, host, id);
      if (!previous?.historical && (['dispatching', 'running', 'pushing'].includes(previous?.status) ||
        (previous?.operation === 'push' && ['unknown', 'pr_submitted'].includes(previous.status)))) throw new Error('任务正在执行或需要核查远端');
      state.tasks[id] = task;
    });
    const paths = input.currentWorkspacePaths || input.workspacePaths;
    if (platform === 'agy' && input.currentProjectId && paths?.length) store.rememberAgyProject(paths, input.currentProjectId);
    return deliver(task, { ...prepared, prompt: prepared.prompt + callback(task), currentProjectId: input.currentProjectId });
  }

  async function reportStageResult(input) {
    const viewer = await identity(input);
    const task = current(store.load(), input, viewer);
    const { outcome, operation, stage, prUrl } = input;
    const push = operation === 'push';
    const maintainerIssuePush = push && task.workflowRole === 'maintainer' && task.kind === 'issue';
    const acceptedPushStages = maintainerIssuePush ? ['pr_submitted', 'closed', 'review'] : ['pr_submitted', 'closed'];
    const normalizedStage = maintainerIssuePush && stage === 'review' ? 'closed' : stage;
    if (operation !== task.operation || input.kind !== task.kind || input.repo !== task.repo || Number(input.number) !== task.number ||
        !['succeeded', 'failed', 'cancelled', 'unknown'].includes(outcome) || (!push && prUrl) ||
        (stage && !(push ? acceptedPushStages : ['review']).includes(stage))) throw new Error('条目或阶段不匹配');
    const signature = JSON.stringify([outcome, normalizedStage, prUrl, input.error]);
    function duplicate(entry) {
      if (!entry.outcome) return false;
      if (entry.signature !== signature) throw new Error('与已记录的结果冲突');
      return true;
    }
    if (duplicate(task)) return { ok: true, task };
    let patch = { status: outcome, lastError: input.error || '' };
    if (push && outcome !== 'cancelled') {
      const completed = ['succeeded', 'unknown'].includes(outcome) && maintainerIssuePush
        ? await finalizeMaintainerIssuePush(task, viewer)
        : null;
      if (completed) patch = { ...patch, ...completed };
      else {
        const facts = await remoteFacts(task, prUrl);
        if (facts.status !== 'unknown' || outcome !== 'failed' || task.workflowRole === 'contributor') patch = { ...patch, ...facts };
      }
    } else if (outcome === 'succeeded') {
      patch.status = 'review';
      if (task.workflowRole === 'contributor' && operation === 'solve') {
        const info = await gh.inspectLocalRepoGit(task.localPath);
        if (!info.branch || info.branch === 'HEAD' || info.branch === task.base) throw new Error('请确认独立贡献分支');
        patch.branch = info.branch;
      }
    }
    return change(input, viewer, entry => {
      if (duplicate(entry)) return;
      if (!['dispatching', 'running', 'pushing', 'unknown'].includes(entry.status)) throw new Error('任务阶段已结束');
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
    if (key({ ...ref, viewer }) !== key(task) || !task.sessionId || !task.localPath) throw new Error('请确认原会话及目录');
    const { repo, kind, number, workflowRole, branch, localPath } = task;
    const retry = input.retry === true;
    const { item, allowedActions, repoMeta } = await inspect(input, false);
    if (!allowedActions[retry ? 'retry' : 'push']) throw new Error('未获推送授权或任务不在待审阅状态');
    let projectId;
    if (hostHooks.resolveSessionStates) {
      const live = (await hostHooks.resolveSessionStates([task]))[task.sessionId];
      if (!live || live.exists === false || ['error', 'missing'].includes(live.state)) throw new Error('无法确认原会话');
      projectId = live.projectId;
    }
    const binding = await gh.detectRepoFromPath(state.localPaths[repo], viewer);
    if (!binding || JSON.stringify(binding) !== JSON.stringify(task.binding)) throw new Error('工作目录或远端已变更');
    const info = await gh.inspectLocalRepoGit(localPath);
    if (!branch || branch === 'HEAD' || branch !== info.branch) throw new Error('工作分支不匹配');
    if (kind === 'pr' && (item.headRepo !== task.headRepo || item.headRef !== task.head || item.headSha !== task.headSha || item.baseRef !== task.base)) throw new Error('PR head 或 base 已变更');
    const config = state.repoConfigs[repo];
    const contribute = workflowRole === 'contributor';
    const author = workflowRole === 'author';
    let forkRepo = binding.forkRepo || config.forkRepo;
    if (contribute || author) {
      if (config.forkRepo && binding.forkRepo && config.forkRepo !== binding.forkRepo) throw new Error('Fork 配置不匹配');
      if (forkRepo) {
        const fork = await gh.repoMetadata(forkRepo, viewer, store, true);
        if (!fork.isFork || !fork.canPush || fork.parentRepo.toLowerCase() !== repo.toLowerCase() || forkRepo.split('/')[0].toLowerCase() !== viewer.toLowerCase()) throw new Error('非本人 Fork');
      }
      if (contribute && (branch === task.base || repoMeta.defaultBranch !== task.base)) throw new Error('请核对贡献分支与上游基线');
    } else forkRepo = '';
    const baseline = author ? item.headSha : `refs/remotes/${binding.upstream ? 'upstream' : 'origin'}/${task.base}`;
    const commits = await gh.checkIdentity(localPath, viewer, baseline);
    const evidence = { ...task.evidence, commits, localHead: info.shortSha, statusShort: info.statusShort };
    if (workflowRole === 'maintainer' && kind === 'issue' && !evidence.preexistingCommentUrls) {
      const detail = await gh.getItemDetail(task);
      evidence.preexistingCommentUrls = detail.comments
        .filter(comment => comment.author?.toLowerCase() === viewer.toLowerCase())
        .map(comment => comment.url)
        .filter(Boolean);
    }
    if (retry) {
      const facts = await remoteFacts(task);
      if (facts.status !== 'unknown') return change(input, viewer, entry => Object.assign(entry, facts));
      const detail = await gh.getItemDetail(task);
      if (detail.warnings.length) throw new Error(detail.warnings.join('；'));
      evidence.remote = facts;
      const target = forkRepo || repo;
      try {
        const remote = await gh.runGhJson(['api', `repos/${target}/commits/${encodeURIComponent(branch)}`]);
        evidence.remoteHead = remote.sha;
      } catch (error) {
        if (!/HTTP 404\b/.test(error.message)) throw error;
        evidence.remoteHead = '未找到远端分支';
      }
      evidence.existingReplies = detail.comments.filter(comment => comment.author === viewer);
    }
    const headRepo = contribute ? forkRepo || `${viewer}/${repo.split('/')[1]}` : task.headRepo;
    const head = contribute ? branch : task.head;
    if (contribute && (await gh.findMatchingPulls({ repo, forkRepo: headRepo, branch, base: task.base })).length) {
      const facts = await remoteFacts({ ...task, headRepo, head, forkRepo: headRepo });
      return change(input, viewer, entry => Object.assign(entry, facts, { headRepo, head, forkRepo: headRepo, operation: 'push' }));
    }
    const style = resolveEffectiveReplyStyle(state, repo, input.overrideStyleId);
    const targetVersion = input.targetVersion ?? state.targetVersions[repo] ?? '';
    const forkRemote = (contribute || author) && binding.forkRepo?.toLowerCase() === (forkRepo || '').toLowerCase() ? (binding.forkRemote || '') : '';
    const message = buildPushAndReplyMessage({ ...task, evidence, forkRepo, forkRemote, style, targetVersion, extraNote: input.extraNote });
    if (input.preview) return { ok: true, message, preview: true };
    const claimed = change(input, viewer, (entry, latest) => {
      assertNoCrossPlatformConflict(latest, entry, host, key(entry));
      if (entry.status !== task.status || latest.localPaths[repo] !== state.localPaths[repo] ||
          JSON.stringify(latest.repoConfigs[repo]) !== JSON.stringify(config)) throw new Error('任务或配置已变更，请刷新');
      Object.assign(entry, { status: 'pushing', operation: 'push', runId: randomUUID(), evidence, lastError: '', targetVersion,
        headRepo, head, forkRepo: contribute ? headRepo : forkRepo, delivered: undefined, outcome: undefined, signature: undefined });
    }).task;
    return deliver(claimed, { ...ref, message: message + callback(claimed), projectId });
  }

  async function syncTaskStates(repos, kind, viewer, listedItems, errors, { force = false, remoteOnly = false, target } = {}) {
    const tasks = store.getTasksForRepos(platform, repos, kind, viewer, host);
    const active = Object.values(tasks).filter(task => !task.historical && ['running', 'pushing'].includes(task.status));
    const live = !target && active.length && hostHooks.resolveSessionStates ? await hostHooks.resolveSessionStates(active) : {};
    const listedByKey = new Map((listedItems || []).map(it => [`${it.repo}#${it.number}`, it]));
    const paths = new Map();
    for (const [id, task] of Object.entries(tasks)) {
      if (task.historical || ['cancelled', 'closed'].includes(task.status)) continue;
      if (target && (task.taskId !== target.taskId || task.runId !== target.runId)) continue;
      if (!force && (remoteOnly || task.status === 'pr_submitted') && !shouldPollTask(task)) continue;
      const session = live?.[task.sessionId];
      const stopped = session?.state === 'stopped' || (!session?.state && session?.exists && session.running === false);
      let patch = {};
      try {
        if (task.operation === 'push' && ['unknown', 'pr_submitted', 'pushing', 'failed'].includes(task.status)) {
          const facts = await remoteFacts(task);
          if (facts.status !== 'unknown' || stopped || task.status === 'unknown' || session?.state === 'missing') patch = facts;
          else if (isRateLimitError(facts.lastError)) patch.lastError = facts.lastError;
        } else if (['running', 'review'].includes(task.status)) {
          const item = listedByKey.get(id) || await gh.getItem(task);
          if (item.state !== 'open') patch = { status: 'closed', itemState: item.state, lastError: '' };
          else if (task.status === 'running' && stopped) {
            tasks[id] = (await reportStageResult({ ...task, outcome: 'succeeded', stage: 'review' })).task;
            continue;
          } else if (session?.state === 'missing') patch = { status: 'unknown', lastError: '原会话不存在' };
        }
        if (task.status === 'review' && task.localPath && !patch.status) {
          if (!paths.has(task.localPath)) paths.set(task.localPath, await gh.inspectLocalRepoGit(task.localPath));
          const info = paths.get(task.localPath);
          patch = { currentBranch: info.branch, statusShort: info.statusShort };
        }
      } catch (error) {
        patch = { lastError: error.message };
        if (stopped && task.status === 'pushing') patch.status = 'unknown';
      }
      if (Object.keys(patch).length) tasks[id] = change(task, viewer, entry => {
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
    const { body = '', close = false, closeOnly = false, mergePr = false, mergeMethod = 'squash' } = input;
    if (typeof body !== 'string' || typeof close !== 'boolean' || typeof closeOnly !== 'boolean' || typeof mergePr !== 'boolean' ||
        (close && mergePr) || (closeOnly ? !close || body.trim() : !body.trim()) ||
        !['merge', 'squash', 'rebase'].includes(mergeMethod)) throw new Error('回复内容或动作组合无效');
    const trimmed = body.trim();
    if (findUnfilledPlaceholders(trimmed).length) throw new Error('回复仍包含未填写的模板占位符');
    const { item, allowedActions, viewer, repo, kind, number } = await inspect(input, false);
    const id = key({ ...item, viewer });
    const hash = createHash('sha256').update(JSON.stringify([trimmed, close, mergePr, mergeMethod])).digest('hex');
    let evidence;
    store.update(state => {
      const records = state.directReplies ??= {};
      const previous = records[id];
      assertNoCrossPlatformConflict(state, { ...item, viewer }, host, '');
      if (directBusy(previous) || ['pushing', 'dispatching', 'running'].includes(state.tasks[id]?.status)) throw new Error('已有动作进行中');
      const resume = previous?.hash === hash && !previous.done;
      const finishedClose = resume && (canFinishOwnClose(previous, item, allowedActions) || (item.state === 'closed' && allowedActions.reopen));
      if ((close && !allowedActions.close && !finishedClose) ||
          (mergePr && !allowedActions.mergePr && !(resume && item.merged && allowedActions.workflowRole === 'maintainer'))) throw new Error('没有该动作的权限');
      evidence = resume ? previous.evidence : {};
      records[id] = { hash, evidence, busy: true, pid: process.pid, mergePr, close, closeOnly, mergeMethod, body };
    });
    const checkpoint = progress => store.update(state => { state.directReplies[id].evidence = progress; });
    try {
      const response = await gh.postReplyAndClose({ repo, kind, number, body: trimmed, close, closeOnly, mergePr, mergeMethod, viewer, item, checkpoint, evidence });
      gh.clearListCache();
      const state = store.update(data => {
        Object.assign(data.directReplies[id], { busy: false, done: true });
        delete data.directReplies[id].body;
        const previous = data.tasks[id];
        const task = previous?.sessionId && !previous.historical && previous.status !== 'closed' ? previous : {
          repo, kind, number, platform, host, viewer, taskId: randomUUID(), runId: randomUUID(), status: 'idle', evidence: {},
        };
        task.lastReplyUrl = response.commentUrl;
        task.evidence.direct = evidence;
        if (close || mergePr) task.status = 'closed';
        data.tasks[id] = task;
      });
      return { ...response, task: state.tasks[id] };
    } catch (error) {
      store.update(state => Object.assign(state.directReplies[id], { busy: false, lastError: error.message }));
      throw error;
    }
  }

  return {
    store, ...styleApi(store), confirmDispatch, reportStageResult, triggerPushReply, directReplyAndClose,
    async getBootstrap({ workspacePaths = [], currentProjectId = '' } = {}) {
      if (platform === 'agy' && currentProjectId && workspacePaths.length) store.rememberAgyProject(workspacePaths, currentProjectId);
      const auth = await gh.checkGhAuth(true);
      if (!auth.ok || !auth.login) {
        const state = store.load();
        return { ...config(state), platform, host, viewer: '', auth, detected: null, accountRepos: [] };
      }
      const viewer = await identity({}, { fresh: false });
      const accountRepos = await gh.listUserRepos({ store, viewer, force: false });
      let detected = null;
      for (const path of workspacePaths) {
        detected = await gh.detectRepoFromPath(path, viewer, store);
        if (!detected) continue;
        store.addRepo(detected.repo, { ...detected, select: false });
        break;
      }
      const state = store.load();
      return { ...config(state), platform, host, viewer, auth: { ok: true, login: viewer }, detected, accountRepos };
    },
    async listAccountRepos({ force = true } = {}) { return { ok: true, accountRepos: await gh.listUserRepos({ store, viewer: await identity({}, { fresh: true }), force }) }; },
    async searchRepos({ query = '', perPage = 8 } = {}) {
      const viewer = await identity({}, { fresh: false });
      const items = await gh.searchRepositories({ query, perPage, viewer });
      const state = items.length ? store.rememberRemoteRepos(items) : store.load();
      return { ok: true, query: String(query || '').trim(), items, recentRemoteRepos: state.recentRemoteRepos || [] };
    },
    async proxyImage({ url } = {}) {
      return gh.fetchGitHubImage(url);
    },
    async locateLocalRepo({ repo, workspacePaths = [] } = {}) {
      const slug = gh.normalizeRepoSlug(repo);
      if (!slug) throw new Error(`无效仓库：${repo}`);
      const viewer = await identity({}, { fresh: false });
      const state = store.load();
      const extraRoots = Object.values(state.localPaths || {}).filter(Boolean).map(p => dirname(p));
      const [rawMatches, accountFork] = await Promise.all([
        gh.findLocalReposForSlug({ repo: slug, viewer, store, workspacePaths, extraRoots }),
        gh.findUserForkForRepo(slug, viewer, store).catch(() => ''),
      ]);
      const matches = rawMatches.map(m => ({ ...m, forkRepo: m.forkRepo || accountFork || '' }));
      const forkRepo = matches.find(m => m.forkRepo)?.forkRepo || accountFork || '';
      return { ok: true, repo: slug, matches, forkRepo };
    },
    async checkRemote({ repos, kind, viewer: expected, target }) {
      const viewer = await identity({}, { fresh: false });
      if (expected && expected !== viewer) return { ok: false, viewer, tasks: {}, errors: [] };
      if (target) {
        const task = current(store.load(), target, viewer);
        if (task.operation !== 'push' || !['pr_submitted', 'unknown'].includes(task.status) ||
            task.kind !== kind || !repos.includes(task.repo)) throw new Error('该任务不可核查，请刷新');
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
      const kind = input.kind || 'issue';
      const data = await gh.listMultiRepoItems({ ...input, viewer, repos, kind, force });
      const errors = [...data.errors];
      const limited = () => errors.some(entry => isRateLimitError(entry.error));
      const tasks = input.nextPages || limited()
        ? store.getTasksForRepos(platform, data.repos, kind, viewer, host)
        : await syncTaskStates(data.repos, kind, viewer, data.items, errors, { force });
      const meta = limited() ? state.repoMetaCache[host]?.[viewer] || {} : {};
      const settled = limited() ? [] : await Promise.allSettled(data.repos.map(async repo => [repo, await gh.repoMetadata(repo, viewer, store)]));
      for (let i = 0; i < settled.length; i++) {
        if (settled[i].status === 'fulfilled') {
          const [repo, info] = settled[i].value;
          meta[repo] = info;
        } else {
          const repo = data.repos[i];
          meta[repo] = { permissions: {}, canPush: false, isFork: false, parentRepo: '', defaultBranch: '' };
          if (!errors.some(e => e.repo === repo)) errors.push({ repo, error: settled[i].reason?.message || 'metadata failed' });
        }
      }
      for (const item of data.items) {
        const roleMode = state.repoConfigs[item.repo]?.roleMode;
        item.allowedActions = getAllowedActions({ roleMode, repoMeta: meta[item.repo], item, task: tasks[`${item.repo}#${item.number}`], viewer });
      }
      return { ...data, ...config(state), queriedRepos: data.repos, errors, repo: data.repos[0] || '', meta, tasks, host };
    },
    getDetail: input => detailFor(input, { fresh: false }),
    async buildDraft(input) {
      if (input.item && input.workflowRole) {
        const state = store.load();
        const repo = gh.normalizeRepoSlug(input.repo || input.item.repo);
        const style = resolveEffectiveReplyStyle(state, repo, input.overrideStyleId);
        const targetVersion = input.targetVersion ?? input.nextVersion ?? state.targetVersions[repo] ?? '';
        const template = templateFor(input.item, input.template);
        const draft = buildMottyReplyDraft({
          ...input,
          item: { ...input.item, repo },
          style,
          template,
          shortSha: input.shortSha || '',
          targetVersion,
        });
        return { ok: true, draft, shortSha: input.shortSha || '', nextVersion: targetVersion, relatedCommits: [] };
      }
      const data = await detailFor(input, { fresh: false });
      return { ok: true, draft: data.replyDraft, shortSha: data.matchedSha, nextVersion: data.targetVersion, relatedCommits: data.relatedCommits };
    },
    async addRepo({ repo, localPath }) { return config(store.addRepo(repo, { localPath })); },
    async removeRepo({ repo }) { return config(store.removeRepo(repo)); },
    async selectRepo({ repo, repos }) { return config(repos ? store.selectRepos(repos) : store.selectRepo(repo)); },
    async selectRepos({ repos }) { return config(store.selectRepos(repos)); },
    async updateRepoConfig(input) { return config(store.setRepoConfig(input.repo, input)); },
    prepareSolve: input => prepare(input, 'solve'), prepareVerify: input => prepare(input, 'verify'),
    startSolve: input => start(input, 'solve'), startVerify: input => start(input, 'verify'),
    async recordTask() { throw new Error('不允许直接修改任务，请使用阶段上报'); },
    async cancelTask(input) {
      return change(input, await identity(input), task => {
        if (task.operation === 'push' || task.status === 'closed') throw new Error('只能核查远端');
        Object.assign(task, { status: 'cancelled', lastError: '用户取消' });
      });
    },
    async confirmFirstStage(input) {
      const viewer = await identity(input);
      const task = current(store.load(), input, viewer);
      if (task.operation === 'push' || !task.sessionId || !['running', 'unknown'].includes(task.status)) throw new Error('不能手动确认');
      let branch = task.branch;
      if (task.workflowRole === 'contributor' && task.operation === 'solve') {
        branch = (await gh.inspectLocalRepoGit(task.localPath)).branch;
        if (!branch || branch === 'HEAD' || branch === task.base) throw new Error('请确认独立贡献分支');
      }
      const signature = JSON.stringify(['succeeded', 'review', undefined, undefined]);
      return change(input, viewer, entry => {
        if (entry.status !== task.status) throw new Error('阶段已变化');
        Object.assign(entry, { status: 'review', branch, outcome: 'succeeded', signature, manual: true });
      });
    },
    async reopen(input) {
      const { item, viewer, allowedActions } = await inspect(input, false);
      if (!allowedActions.reopen) throw new Error('不允许重开');
      const response = await gh.reopenItem(item);
      gh.clearListCache();
      store.update(state => {
        const task = state.tasks[key({ ...item, viewer })];
        if (task) task.status = 'idle';
      });
      return response;
    },
  };
}

export const routes = {
  '/bootstrap': 'getBootstrap', '/items': 'listItems', '/detail': 'getDetail', '/draft': 'buildDraft',
  '/repos/add': 'addRepo', '/repos/remove': 'removeRepo', '/repos/select': 'selectRepo', '/repos/select-multi': 'selectRepos',
  '/repos/account': 'listAccountRepos', '/repos/search': 'searchRepos', '/repos/locate': 'locateLocalRepo', '/repos/config': 'updateRepoConfig', '/image': 'proxyImage', '/styles/list': 'listReplyStyles',
  '/styles/save': 'saveReplyStyle', '/styles/delete': 'deleteReplyStyle', '/styles/default': 'setDefaultReplyStyle',
  '/solve': 'startSolve', '/verify': 'startVerify', '/push-reply': 'triggerPushReply', '/direct-reply': 'directReplyAndClose',
  '/reopen': 'reopen', '/tasks/record': 'recordTask', '/tasks/cancel': 'cancelTask', '/tasks/dispatch-ack': 'confirmDispatch',
  '/tasks/report-stage': 'reportStageResult', '/tasks/confirm-first': 'confirmFirstStage', '/tasks/check-remote': 'checkRemote',
};
