import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import {
  PluginStateStore,
  buildMottyReplyDraft,
  buildPushAndReplyMessage,
  buildSolvePrompt,
  buildVerifyPrompt,
  createGithubIssuesApi,
  findUnfilledPlaceholders,
  inferIssueCategory,
  normalizeRepoSlug,
} from '../packages/core/index.mjs';
import { bumpPatchVersion } from '../packages/core/github.mjs';

test('normalizeRepoSlug parses slugs and GitHub URLs', () => {
  assert.equal(normalizeRepoSlug('t8y2/motty'), 't8y2/motty');
  assert.equal(normalizeRepoSlug('https://github.com/t8y2/motty.git'), 't8y2/motty');
  assert.equal(normalizeRepoSlug('git@github.com:t8y2/motty.git'), 't8y2/motty');
  assert.equal(normalizeRepoSlug('https://github.com/t8y2/motty/issues/1528'), 't8y2/motty');
  assert.equal(normalizeRepoSlug('not-a-repo'), '');
});

test('bumpPatchVersion increments semver patch preserving prefix', () => {
  assert.equal(bumpPatchVersion('v0.4.60'), 'v0.4.61');
  assert.equal(bumpPatchVersion('1.2.9'), '1.2.10');
  assert.equal(bumpPatchVersion('invalid'), '');
});

test('Motty reply drafts follow t8y2/motty style', () => {
  const bugDraft = buildMottyReplyDraft({
    item: { kind: 'issue', number: 2294, title: '[Bug] tooltip stuck', labels: [{ name: 'bug' }] },
    shortSha: 'bbfc367',
    nextVersion: 'v0.4.61',
    rootCause: 'macOS 状态栏提示在鼠标离开后未清除。',
    fixSummary: 'macOS 不再设置状态栏提示。',
  });
  assert.match(bugDraft, /^已在 bbfc367 中修复，将包含在 v0\.4\.61 中，本 Issue 将关闭。/);
  assert.match(bugDraft, /\*\*根因\*\*：/);
  assert.match(bugDraft, /\*\*修复\*\*：/);
  assert.match(bugDraft, /请在 v0\.4\.61 发布并升级后复验.*#2294/);

  const featDraft = buildMottyReplyDraft({
    item: { kind: 'issue', number: 2291, title: '[Feature] optional name', labels: [{ name: 'enhancement' }] },
    shortSha: 'f8052878',
    nextVersion: 'v0.4.61',
  });
  assert.match(featDraft, /^已在 f8052878 中实现，将包含在 v0\.4\.61 中，本 Issue 将关闭。/);
  assert.match(featDraft, /\*\*实现方式\*\*：/);

  const prDraft = buildMottyReplyDraft({
    item: { kind: 'pr', number: 2295, title: 'fix tooltip' },
    template: 'pr-en',
    shortSha: 'bbfc367',
  });
  assert.equal(prDraft, 'Thanks for the contribution! Merged in bbfc367, will be released in the next version.');
});

test('inferIssueCategory distinguishes bug, feature, question, and pr', () => {
  assert.equal(inferIssueCategory({ kind: 'pr', title: 'feat: x' }), 'pr');
  assert.equal(inferIssueCategory({ kind: 'issue', title: '[Bug] crash', labels: [] }), 'bug');
  assert.equal(inferIssueCategory({ kind: 'issue', title: 'x', labels: [{ name: 'question' }] }), 'question');
  assert.equal(inferIssueCategory({ kind: 'issue', title: '[Feature] add podman', labels: [{ name: 'enhancement' }] }), 'feature');
});

test('buildSolvePrompt and buildPushAndReplyMessage embed Motty contract', () => {
  const solvePrompt = buildSolvePrompt({
    repo: 't8y2/motty',
    localPath: '/tmp/motty',
    targetVersion: 'v0.4.61',
    detail: {
      kind: 'issue',
      number: 1528,
      title: '[Feature] 重新设计文件操作图标',
      state: 'open',
      url: 'https://github.com/t8y2/motty/issues/1528',
      author: { login: 'motty-community-bot' },
      labels: [{ name: 'enhancement' }],
      body: '希望提升图标辨识度',
      comments: [],
    },
  });
  assert.match(solvePrompt, /t8y2\/motty#1528/);
  assert.match(solvePrompt, /不要执行 `git push`/);
  assert.match(solvePrompt, /push & reply/);
  assert.match(solvePrompt, /t8y2\/motty 作者规范/);

  const pushMsg = buildPushAndReplyMessage({
    repo: 't8y2/motty',
    kind: 'issue',
    number: 1528,
    targetVersion: 'v0.4.61',
  });
  assert.match(pushMsg, /^push & reply/);
  assert.match(pushMsg, /gh issue close 1528 --repo t8y2\/motty --reason completed/);
});

test('PluginStateStore persists repos and task transitions per platform', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ghip-test-'));
  try {
    const store = new PluginStateStore(join(dir, 'state.json'));
    store.addRepo('t8y2/motty', { localPath: '/tmp/motty' });
    store.setRepoConfig('t8y2/motty', { targetVersion: 'v0.4.61' });

    const s1 = store.load();
    assert.deepEqual(s1.repos, ['t8y2/motty']);
    assert.equal(s1.selectedRepo, 't8y2/motty');
    assert.equal(s1.targetVersions['t8y2/motty'], 'v0.4.61');

    store.upsertTask('agy', 't8y2/motty', 'issue', 1528, { status: 'running', sessionId: 'conv-1' });
    store.upsertTask('dsh', 't8y2/motty', 'issue', 1528, { status: 'review', sessionId: 'sess-2' });

    assert.equal(store.getTasksForRepo('agy', 't8y2/motty', 'issue')['1528'].sessionId, 'conv-1');
    assert.equal(store.getTasksForRepo('dsh', 't8y2/motty', 'issue')['1528'].sessionId, 'sess-2');

    store.deleteTask('agy', 't8y2/motty', 'issue', 1528);
    assert.equal(store.getTask('agy', 't8y2/motty', 'issue', 1528), null);
    assert.equal(store.getTask('dsh', 't8y2/motty', 'issue', 1528).status, 'review');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createGithubIssuesApi triggerPushReply calls hostHook and transitions status to pushing', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ghip-api-'));
  try {
    const store = new PluginStateStore(join(dir, 'state.json'));
    store.addRepo('t8y2/motty');
    store.upsertTask('agy', 't8y2/motty', 'issue', 1528, { status: 'review', sessionId: 'conv-1528' });

    const sent = [];
    const api = createGithubIssuesApi({
      platform: 'agy',
      store,
      hostHooks: {
        async sendSessionMessage(req) {
          sent.push(req);
          return { ok: true };
        },
      },
    });

    const res = await api.triggerPushReply({ repo: 't8y2/motty', kind: 'issue', number: 1528 });
    assert.equal(res.ok, true);
    assert.equal(res.task.status, 'pushing');
    assert.equal(sent.length, 1);
    assert.equal(sent[0].sessionId, 'conv-1528');
    assert.match(sent[0].message, /^push & reply/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('PluginStateStore supports multi-repo selection and non-colliding repo#number task keys', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ghip-multi-'));
  try {
    const store = new PluginStateStore(join(dir, 'state.json'));
    store.addRepo('t8y2/motty');
    store.addRepo('acme/demo');

    const loaded = store.load();
    assert.deepEqual(loaded.selectedRepos, ['t8y2/motty', 'acme/demo']);

    store.selectRepos(['acme/demo', 't8y2/motty']);
    assert.deepEqual(store.load().selectedRepos, ['acme/demo', 't8y2/motty']);

    store.upsertTask('agy', 't8y2/motty', 'issue', 42, { status: 'review', sessionId: 'c-motty' });
    store.upsertTask('agy', 'acme/demo', 'issue', 42, { status: 'running', sessionId: 'c-acme' });

    const tasks = store.getTasksForRepos('agy', ['t8y2/motty', 'acme/demo'], 'issue');
    assert.equal(tasks['t8y2/motty#42'].sessionId, 'c-motty');
    assert.equal(tasks['acme/demo#42'].sessionId, 'c-acme');

    store.removeRepo('t8y2/motty');
    assert.deepEqual(store.load().selectedRepos, ['acme/demo']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('directReplyAndClose blocks unfilled template placeholders and buildVerifyPrompt stays read-only', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ghip-guard-'));
  try {
    const store = new PluginStateStore(join(dir, 'state.json'));
    const api = createGithubIssuesApi({ platform: 'agy', store });

    const draft = buildMottyReplyDraft({
      item: { kind: 'issue', number: 113, title: 'Rendered Markdown' },
      template: 'feature',
    });
    assert.ok(findUnfilledPlaceholders(draft).length >= 2);
    await assert.rejects(
      () => api.directReplyAndClose({ repo: 'caichangqing1120/markstack', kind: 'issue', number: 113, body: draft, close: true }),
      /未填写的模板占位符/
    );

    const verifyPrompt = buildVerifyPrompt({
      repo: 'caichangqing1120/markstack',
      localPath: '/Users/ccq/Documents/ChatGPT/markdown',
      detail: {
        kind: 'issue',
        number: 113,
        title: 'Rendered Markdown daily writing and beta update channel',
        state: 'open',
        url: 'https://github.com/caichangqing1120/markstack/issues/113',
        author: { login: 'caichangqing1120' },
        labels: [],
        body: 'Acceptance: focused and full Go tests',
        comments: [],
      },
      relatedCommits: [],
    });
    assert.match(verifyPrompt, /只读核查/);
    assert.match(verifyPrompt, /不要擅自改代码或关闭 Issue/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
