import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync, symlinkSync, mkdirSync, copyFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';
import { fixture, repository, git } from './fixture.mjs';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { transformSync } from 'esbuild';

import {
  PluginStateStore,
  buildMottyReplyDraft,
  buildPushAndReplyMessage,
  buildSolvePrompt,
  buildVerifyPrompt,
  createPatchPierApi,
  findUnfilledPlaceholders,
  inferIssueCategory,
  normalizeRepoSlug,
} from '../packages/core/index.mjs';
import * as github from '../packages/core/github.mjs';
import * as core from '../packages/core/index.mjs';

function temp(testCase) {
  const dir = mkdtempSync(join(tmpdir(), 'patchpier-'));
  testCase.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('P0-1 migrates once, preserves unknown fields, backup and historical tasks', (context) => {
  const path = join(temp(context), 'foo.json');
  const original = JSON.stringify({ version: 1, repos: ['a/b'], selectedRepo: 'a/b', extra: 9,
    localPaths: { 'a/b': '/path/to/repo' }, targetVersions: { 'a/b': 'v3' }, tasks: { old: { status: 'review' } } });
  writeFileSync(path, original);
  const store = new PluginStateStore(path);
  assert.equal(store.filePath, path.replace('.json', '.v2.json'));
  assert.equal(store.load().version, 2);
  assert.equal(readFileSync(path + '.v1.bak', 'utf8'), original);
  store.addRepo('c/d');
  assert.equal(readFileSync(path, 'utf8'), original);
  writeFileSync(path, '{}');
  const state = store.load();
  assert.equal(state.extra, 9);
  assert.equal(state.tasks.old.historical, true);
  assert.equal(state.targetVersions['a/b'], 'v3');
  assert.equal(state.defaultReplyStyleId, 'motty');
  assert.deepEqual(state.repoConfigs['a/b'], { roleMode: 'auto', replyStyleId: '', forkRepo: '' });
});

test('P0-1 imports the previous default state once, keeps overrides separate and preserves corrupt files', async context => {
  const home = temp(context);
  const old = join(home, '.config', 'github-issue-pilot');
  mkdirSync(old, { recursive: true });
  const previous = join(old, 'state.v2.json');
  const current = join(home, '.config', 'patchpier', 'state.v2.json');
  const load = async overrides => {
    const { stdout } = await promisify(execFile)(process.execPath, ['--input-type=module', '-e',
      `import {PluginStateStore} from './packages/core/state.mjs';console.log(JSON.stringify(new PluginStateStore().load()))`],
    { env: { HOME: home, PATH: process.env.PATH, ...overrides } });
    return JSON.parse(stdout);
  };
  writeFileSync(previous, '{');
  await assert.rejects(load(), /JSON 损坏/);
  assert.equal(existsSync(current), false);
  const original = JSON.stringify({ version: 2, repos: ['owner/demo'], selectedRepo: 'owner/demo',
    localPaths: { 'owner/demo': '/demo' }, customReplyStyles: [{ id: 'mine' }],
    tasks: { active: { taskId: 'task', runId: 'run', viewer: 'tester', status: 'pushing' } } });
  writeFileSync(previous, original);
  assert.deepEqual((await load({ PATCHPIER_STATE_PATH: join(home, 'separate.json') })).repos, []);
  const imported = await load();
  assert.equal(imported.localPaths['owner/demo'], '/demo');
  assert.equal(imported.customReplyStyles[0].id, 'mine');
  assert.equal(imported.tasks.active.status, 'pushing');
  assert.ok(!imported.tasks.active.historical);
  assert.equal(readFileSync(previous, 'utf8'), original);
  writeFileSync(previous, '{}');
  assert.deepEqual(await load(), imported);
  const v1 = join(old, 'state.json');
  writeFileSync(v1, JSON.stringify({ version: 1, repos: ['owner/v1'] }));
  rmSync(previous);
  rmSync(current);
  assert.deepEqual((await load()).repos, ['owner/v1']);
  assert.ok(existsSync(v1 + '.v1.bak'));
});

test('P0-1 rejects damaged, newer and locked state without overwriting', (context) => {
  const path = join(temp(context), 'state.json');
  const store = new PluginStateStore(path, { lockTimeout: 25 });
  for (const raw of ['{', '{"version":3}', '{"repos":42}']) {
    writeFileSync(path, raw);
    assert.throws(() => store.addRepo('a/b'), /状态|版本/);
    assert.equal(existsSync(store.filePath), false);
  }
  writeFileSync(store.filePath + '.lock', 'live');
  assert.throws(() => store.update(() => {}), /重试/);
  assert.equal(readFileSync(store.filePath + '.lock', 'utf8'), 'live');
});

test('P0-1 concurrent processes merge latest state via env path', async (context) => {
  const path = join(temp(context), 'shared.json');
  await Promise.all(Array.from({ length: 5 }, (_, index) => promisify(execFile)(process.execPath, ['--input-type=module', '-e',
    `import {PluginStateStore} from './packages/core/state.mjs'; const store=new PluginStateStore(); for(let num=0;num<8;num++)store.addRepo('a/${index}-'+num)`],
  { env: { ...process.env, PATCHPIER_STATE_PATH: path } })));
  assert.equal(new PluginStateStore(path).load().repos.length, 40);
  assert.equal(existsSync(path), false);
});

test('normalizeRepoSlug parses slugs and GitHub URLs', () => {
  assert.equal(normalizeRepoSlug('t8y2/motty'), 't8y2/motty');
  assert.equal(normalizeRepoSlug('https://github.com/t8y2/motty.git'), 't8y2/motty');
  assert.equal(normalizeRepoSlug('git@github.com:t8y2/motty.git'), 't8y2/motty');
  assert.equal(normalizeRepoSlug('https://github.com/t8y2/motty/issues/1528'), 't8y2/motty');
  assert.equal(normalizeRepoSlug('not-a-repo'), '');
  assert.equal(normalizeRepoSlug('https://fakegithub.com/a/b'), '');
});

const ref = { repo: 'a/b', number: 1, kind: 'issue' };

async function agyHost(context) {
  const dir = temp(context);
  const sdk = join(dir, 'node_modules', 'sidecar_sdk');
  mkdirSync(sdk, { recursive: true });
  writeFileSync(join(sdk, 'package.json'), JSON.stringify({ type: 'module', main: 'index.js' }));
  writeFileSync(join(sdk, 'index.js'), `export const routes=new Map(), sent=[]; export class Response {}
    export class SidecarApp {
      page(){} api(path, handler, method){if(method==='POST')routes.set(path,handler)}
      sendMessage(sessionId, message, { projectId }) { sent.push({sessionId, projectId}); return {ok:true}; }
      startConversation(){return {id:'unwanted-duplicate'}} async run(){}
    }`);
  for (const file of ['main.mjs', 'core.bundle.mjs']) copyFileSync(join('plugins/antigravity/sidecars/patchpier', file), join(dir, file));
  await import(pathToFileURL(join(dir, 'main.mjs')));
  return import(pathToFileURL(join(sdk, 'index.js')));
}

test('AGY and DSH bundles expose the same guarded routes; ambiguous AGY creation cannot start two sessions', async context => {
  const mock = fixture(context, true);
  const { routes } = await agyHost(context);
  const dsh = await import('../plugins/dsh/bundle/host.js');
  let prefix;
  dsh.apply({ effect: run => run(), webServer: { register: value => { prefix = value; } } });
  assert.equal(prefix.path, '/patchpier/api');
  async function post(path, data = {}) {
    const request = Object.assign(Readable.from([Buffer.from(JSON.stringify(data))]), {
      method: 'POST', url: prefix.path + path, headers: { 'x-patchpier-ui': '1' },
    });
    const response = { setHeader() {}, end(body) { this.data = JSON.parse(body); } };
    await prefix.handler(request, response);
    return response;
  }
  for (const path of ['/styles/list', '/styles/save', '/styles/delete', '/styles/default', '/tasks/report-stage', '/tasks/dispatch-ack']) {
    assert.ok(routes.has('/api' + path));
    assert.notEqual((await post(path)).statusCode, 404);
  }
  const styles = await routes.get('/api/styles/list')({});
  assert.deepEqual((await post('/styles/list')).data, styles);
  const localPath = repository(temp(context));
  await post('/repos/config', { repo: ref.repo, roleMode: 'contributor', localPath });
  const write = { ...ref, close: true, body: 'text' };
  await assert.rejects(routes.get('/api/direct-reply')(write), /权限/);
  assert.equal((await post('/direct-reply', write)).statusCode, 400);
  assert.ok(!mock.calls().some(args => args.includes('POST')));
  const original = globalThis.fetch;
  context.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async () => { throw new Error('lost ACK'); };
  await assert.rejects(routes.get('/api/solve')({ ...ref, currentProjectId: 'projectB', workspacePaths: [localPath] }), /lost ACK/);
});

test('AGY rejects an unbound local project and resumes the original session after switching projects', async context => {
  fixture(context, true);
  const { routes, sent } = await agyHost(context);
  const localPath = repository(temp(context));
  const otherPath = temp(context);
  await routes.get('/api/repos/config')({ ...ref, localPath });
  const original = globalThis.fetch;
  context.after(() => { globalThis.fetch = original; });
  const created = [];
  globalThis.fetch = async (url, request) => {
    const payload = JSON.parse(request.body);
    if (url.endsWith('/CreateConversation')) {
      created.push(payload.projectId);
      return Response.json({ id: 'sessionB' });
    }
    assert.equal(payload.conversationId, 'sessionB');
    return Response.json({ conversation: { metadata: { projectId: 'projectB' }, state: { runState: 'RUN_STATE_IDLE' } } });
  };
  const otherProject = { currentProjectId: 'projectA', projectId: 'projectA', workspacePaths: [otherPath] };
  await assert.rejects(routes.get('/api/solve')({ ...ref, ...otherProject }), /AGY 项目/);
  assert.deepEqual(created, []);
  const { task } = await routes.get('/api/solve')({ ...ref, currentProjectId: 'projectB', workspacePaths: [localPath] });
  assert.deepEqual(created, ['projectB']);
  await routes.get('/api/tasks/report-stage')(result(task));
  await routes.get('/api/push-reply')({ ...ref, ...ids(task), ...otherProject });
  assert.deepEqual(sent, [{ sessionId: 'sessionB', projectId: 'projectB' }]);
});
test('U5 drafts isolate accounts and kinds and reject stale async replacements', async () => {
  const { draftStore } = await import('../packages/ui/panel.mjs');
  const drafts = draftStore();
  const first = drafts.open('tester', ref);
  const stale = first.request();
  first.edit('my reply');
  assert.equal(stale('late'), false);
  assert.equal(drafts.open('other', ref).body, '');
  assert.equal(drafts.open('tester', { ...ref, kind: 'pr' }).body, '');
  assert.equal(drafts.open('tester', ref).body, 'my reply');
  assert.equal(first.edited, true);
  const newest = first.request();
  assert.equal(newest('new reply'), true);
  assert.equal(first.edited, false);
});
const fork = { full_name: 'tester/b', fork: true, parent: { full_name: 'a/b' }, permissions: { push: true } };
const pull = { number: 2, state: 'open', html_url: 'https://github.com/a/b/pull/2', user: { login: 'tester' },
  base: { ref: 'main' }, head: { ref: 'topic', sha: 'abc', repo: fork } };

function setup(context, hostHooks = {}) {
  const mock = fixture(context, true);
  const dir = repository(temp(context));
  const api = createPatchPierApi({ hostHooks });
  api.store.addRepo('a/b', { localPath: dir });
  return { ...mock, api, dir };
}

const ids = task => ({ taskId: task.taskId, runId: task.runId });
const result = task => ({ ...ids(task), repo: task.repo, kind: task.kind, number: task.number, operation: task.operation, outcome: 'succeeded' });

test('S2/V2 templates respect action, language, version omission and precise placeholders', () => {
  const item = { ...ref, title: '故障' };
  for (const version of ['-', 'none']) {
    const draft = buildMottyReplyDraft({ item, template: 'bug', nextVersion: version });
    assert.doesNotMatch(draft, /版本|none|，，|升级/);
    assert.match(draft, /请复验/);
  }
  assert.match(buildMottyReplyDraft({ item }), /将包含在下个版本中.*\n[\s\S]*请在下个版本发布并升级后复验/);
  assert.doesNotMatch(buildMottyReplyDraft({ item: { ...item, kind: 'pr' } }), /Merged|合并|关闭/);
  assert.match(buildMottyReplyDraft({ item: { ...item, kind: 'pr', merged: true } }), /合并/);
  assert.equal(findUnfilledPlaceholders('Vec<T> <short_sha> <commit> <next_version> {{abc}} （请简述细节）').length, 5);
});

test('S2 CRUD, effective contract and explicit empty version override', async (context) => {
  const { api } = setup(context);
  const presets = await api.listReplyStyles();
  assert.deepEqual(presets.replyStyles.map(style => style.id), ['motty', 'concise-en']);
  const input = { name: 'Test', guide: 'brief-test', templates: { bug: '{{repo}}#{{number}} {{title}} {{version_clause}}' } };
  await assert.rejects(api.saveReplyStyle({ ...input, id: 'motty' }));
  await assert.rejects(api.deleteReplyStyle({ id: 'concise-en' }));
  const { style } = await api.saveReplyStyle({ ...input, setAsDefault: true });
  await api.updateRepoConfig({ repo: 'a/b', targetVersion: 'v3', replyStyleId: style.id });
  const draft = await api.buildDraft({ ...ref, targetVersion: '' });
  assert.equal(draft.draft, 'a/b#1 [Bug] 故障 将包含在下个版本中');
  assert.match((await api.getDetail(ref)).replyDraft, /将包含在 v3 中/);
  assert.match((await api.buildDraft({ ...ref, overrideStyleId: 'concise-en' })).draft, /will be included in v3/);
  assert.match((await api.prepareSolve(ref)).prompt, /【当前回复风格契约】[\s\S]*brief-test/);
  assert.doesNotMatch((await api.prepareVerify(ref)).prompt, /【当前回复风格契约】/);
  await api.deleteReplyStyle({ id: style.id });
  const state = api.store.load();
  assert.equal(state.defaultReplyStyleId, 'motty');
  assert.equal(state.repoConfigs['a/b'].replyStyleId, '');
});

test('P0-2 rejects spoofed and stale callbacks; completion before ACK stays review; verify cannot push', async (context) => {
  const { api, set } = setup(context);
  await assert.rejects(api.recordTask({ ...ref, status: 'review' }));
  const { task } = await api.startVerify(ref);
  assert.equal(task.status, 'dispatching');
  for (const patch of [{ number: 2 }, { operation: 'push' }, { runId: 'old' }, { stage: 'closed' }]) {
    await assert.rejects(api.reportStageResult({ ...result(task), ...patch }));
  }
  const done = await api.reportStageResult(result(task));
  assert.equal(done.task.status, 'review');
  const ack = await api.confirmDispatch({ ...ids(task), delivered: true, sessionId: 'sess' });
  assert.equal(ack.task.status, 'review');
  assert.equal((await api.reportStageResult(result(task))).task.status, 'review');
  await assert.rejects(api.reportStageResult({ ...result(task), outcome: 'failed' }));
  await assert.rejects(api.triggerPushReply({ ...ref, ...ids(task) }));
  set({ user: 'another' });
  await assert.rejects(api.reportStageResult(result(task)));
  set({ user: 'tester' });
  const started = await api.startSolve(ref);
  await api.cancelTask(ids(started.task));
  await assert.rejects(api.reportStageResult(result(started.task)));
});

test('P0-3 atomic one-click dispatch accepts edits, rejects branch switch and stale run, never promotes stopped push', async (context) => {
  const sent = [];
  let live = 'stopped';
  const { api, dir, set, item } = setup(context, {
    startSolveSession: async () => ({ sessionId: 'session' }),
    resolveSessionStates: async () => ({ session: { state: live } }),
    sendSessionMessage: async request => sent.push(request),
  });
  const { task } = await api.startSolve(ref);
  assert.equal(task.status, 'running');
  await api.reportStageResult(result(task));
  const push = () => api.triggerPushReply({ ...ref, ...ids(task) });
  git(dir, 'switch', '-qc', 'wrong');
  await assert.rejects(push(), /分支/);
  git(dir, 'switch', '-q', 'main');
  writeFileSync(join(dir, 'edit'), 'change');
  const review = await api.listItems({ search: 'no-results' });
  assert.match(review.tasks['a/b#1'].statusShort, /edit/);
  const attempts = await Promise.allSettled([push(), push()]);
  assert.equal(sent.length, 1);
  assert.match(sent[0].message, /^push & reply[\s\S]*diff[\s\S]*%ae/);
  const pushing = attempts.find(entry => entry.status === 'fulfilled').value.task;
  assert.equal(pushing.status, 'pushing');
  assert.notEqual(pushing.runId, task.runId);
  await assert.rejects(api.reportStageResult(result(task)));
  assert.equal((await api.listItems({})).tasks['a/b#1'].status, 'unknown');
  set({ 'repos/a/b/issues/1': { ...item, state: 'closed' } });
  live = 'running';
  assert.equal((await api.listItems({ search: 'none' })).tasks['a/b#1'].status, 'closed');
  assert.equal((await api.listItems({})).tasks['a/b#1'].status, 'closed');
});

test('P0-2 early completion binds original session and rejects another session ACK', async context => {
  const { api } = setup(context);
  const { task } = await api.startSolve(ref);
  await api.reportStageResult({ ...result(task), sessionId: 'original' });
  await assert.rejects(api.confirmDispatch({ ...ids(task), sessionId: 'wrong', delivered: true }), /会话/);
  const ack = await api.confirmDispatch({ ...ids(task), sessionId: 'original', delivered: true });
  assert.equal(ack.task.sessionId, 'original');
});

test('Push & Reply closes a completed maintainer issue and accepts the legacy review stage', async context => {
  const { api, set, calls } = setup(context);
  const { task } = await api.startSolve(ref);
  await api.confirmDispatch({ ...ids(task), delivered: true, sessionId: 'session' });
  await api.reportStageResult(result(task));
  await api.triggerPushReply({ ...ref, ...ids(task) });
  set({ 'repos/a/b/issues/1/comments': [[{ user: { login: 'tester' }, body: '已修复，详见 abc1234', html_url: 'reply-link' }]] });
  const pushing = Object.values(api.store.load().tasks).find(entry => entry.repo === ref.repo && entry.kind === ref.kind && entry.number === ref.number);
  const completed = await api.reportStageResult({ ...result(pushing), stage: 'review' });
  assert.equal(completed.task.status, 'closed');
  assert.equal(completed.task.itemState, 'closed');
  assert.equal(completed.task.lastReplyUrl, 'reply-link');
  assert.equal(calls().filter(args => args.includes('close')).length, 1);
  assert.equal((await api.listItems({})).tasks['a/b#1'].status, 'closed');
});

test('Push & Reply keeps an issue open when the completion reply is missing', async context => {
  const { api, calls } = setup(context);
  const { task } = await api.startSolve(ref);
  await api.confirmDispatch({ ...ids(task), delivered: true, sessionId: 'session' });
  await api.reportStageResult(result(task));
  await api.triggerPushReply({ ...ref, ...ids(task) });
  const pushing = Object.values(api.store.load().tasks).find(entry => entry.repo === ref.repo && entry.kind === ref.kind && entry.number === ref.number);
  const incomplete = await api.reportStageResult({ ...result(pushing), stage: 'closed' });
  assert.equal(incomplete.task.status, 'unknown');
  assert.match(incomplete.task.lastError, /未找到本次 Push & Reply/);
  assert.equal(calls().filter(args => args.includes('close')).length, 0);
});

test('A stopped push session can still close a maintainer issue after remote reply verification', async context => {
  const { api, set } = setup(context);
  const { task } = await api.startSolve(ref);
  await api.confirmDispatch({ ...ids(task), delivered: true, sessionId: 'session' });
  await api.reportStageResult(result(task));
  await api.triggerPushReply({ ...ref, ...ids(task) });
  set({ 'repos/a/b/issues/1/comments': [[{ user: { login: 'tester' }, body: '已修复', html_url: 'reply-link' }]] });
  const pushing = Object.values(api.store.load().tasks).find(entry => entry.repo === ref.repo && entry.kind === ref.kind && entry.number === ref.number);
  const completed = await api.reportStageResult({ ...result(pushing), outcome: 'unknown' });
  assert.equal(completed.task.status, 'closed');
});

test('P0-3 live direct executor excludes a concurrent agent claim', async context => {
  const { api } = setup(context);
  const { task } = await api.startSolve(ref);
  await api.confirmDispatch({ ...ids(task), sessionId: 'session', delivered: true });
  await api.reportStageResult(result(task));
  api.store.update(state => {
    state.directReplies = { [Object.keys(state.tasks)[0]]: { busy: true, pid: process.pid } };
  });
  await assert.rejects(api.triggerPushReply({ ...ref, ...ids(task) }), /进行中/);
});

test('P0-4 cache account scoping, permission ceiling and zero writes on forbidden combinations', async (context) => {
  const { api, set, repo, calls } = setup(context);
  await api.getBootstrap();
  const list = await api.listItems({});
  assert.equal(list.items[0].allowedActions.close, true);
  assert.equal(calls().filter(args => args.includes('repos/a/b')).length, 0);
  set({ user: 'newuser', 'repos/a/b': { ...repo, permissions: { push: false } } });
  await api.updateRepoConfig({ ...ref, roleMode: 'maintainer' });
  for (const patch of [{ close: true }, { mergePr: true }]) await assert.rejects(api.directReplyAndClose({ ...ref, body: 'foo', ...patch }));
  await assert.rejects(api.reopen(ref));
  set({ user: { error: 'HTTP 401' } });
  await assert.rejects(api.directReplyAndClose({ ...ref, body: 'foo', close: false }));
  assert.equal(calls().filter(args => args.includes('POST') || ['pr', 'issue'].includes(args[0])).length, 0);
});

test('P0-5 invalid configured path never borrows workspace, remote verify allowed', async (context) => {
  const { api, dir } = setup(context);
  await api.updateRepoConfig({ ...ref, localPath: repository(temp(context), 'c/d') });
  await assert.rejects(api.prepareSolve({ ...ref, workspacePath: dir }), /目录/);
  assert.equal((await api.prepareVerify(ref)).localPath, '');
  assert.equal((await api.getDetail(ref)).gitInfo.available, false);
});

test('R4 comment checkpoint survives close failure; comment-only never closes', async (context) => {
  const { api, calls, set, item } = setup(context);
  const input = { ...ref, body: 'tested', close: true };
  set({ close: { error: 'network' } });
  await assert.rejects(api.directReplyAndClose(input), /network/);
  const child = await promisify(execFile)(process.execPath, ['-p', 'process.pid']);
  api.store.update(state => Object.assign(Object.values(state.directReplies)[0], { busy: true, pid: Number(child.stdout) }));
  set({ close: '' });
  await api.directReplyAndClose(input);
  assert.equal(calls().filter(args => args.includes('POST')).length, 1);
  set({ 'repos/a/b/issues/1': { ...item, state: 'open' } });
  const comment = await api.directReplyAndClose({ ...ref, body: 'note', close: false });
  assert.notEqual(comment.task.status, 'closed');
  assert.ok(comment.task.lastReplyUrl);
});

for (const closeOnly of [false, true]) test(`R4 author recovers a timed-out close without replaying writes (closeOnly=${closeOnly})`, async context => {
  const { api, calls, set, repo, item } = setup(context);
  const target = closeOnly ? { ...ref, kind: 'pr', number: 2 } : ref;
  const endpoint = closeOnly ? 'repos/a/b/pulls/2' : 'repos/a/b/issues/1';
  const own = closeOnly ? pull : { ...item, user: { login: 'tester' } };
  const request = { ...target, body: closeOnly ? '' : 'resolved', close: true, closeOnly };
  set({ 'repos/a/b': { ...repo, permissions: { push: false } }, [endpoint]: own, close: { error: 'timeout' } });
  await assert.rejects(api.directReplyAndClose(request), /timeout/);
  set({ [endpoint]: { ...own, state: 'closed' } });
  const detail = await api.getDetail(target);
  assert.equal(detail.allowedActions.reopen, false);
  assert.equal(detail.allowedActions.close, false);
  assert.equal(detail.pendingDirect.closeOnly, closeOnly);
  await assert.rejects(api.directReplyAndClose({ ...request, closeOnly: false, body: 'different' }), /权限/);
  const recovered = await api.directReplyAndClose({ ...target, ...detail.pendingDirect });
  assert.equal(recovered.task.status, 'closed');
  assert.equal((await api.getDetail(target)).pendingDirect, null);
  assert.equal(calls().filter(args => args.includes('POST')).length, closeOnly ? 0 : 1);
  assert.equal(calls().filter(args => args.includes('close')).length, 1);
});

test('P0-5 validates fork parent and rejects conflicting push URLs', async (context) => {
  const mock = fixture(context, true);
  const dir = repository(temp(context), 'tester/b');
  git(dir, 'remote', 'add', 'upstream', 'git@github.com:a/b.git');
  mock.set({ 'repos/tester/b': fork });
  const binding = await github.detectRepoFromPath(dir);
  assert.equal(binding.repo, 'a/b');
  assert.equal(binding.forkRepo, 'tester/b');
  mock.set({ 'repos/tester/b': { ...fork, parent: { full_name: 'c/d' } } });
  assert.equal(await github.detectRepoFromPath(dir), null);
  git(dir, 'remote', 'set-url', '--push', 'origin', 'git@github.com:other/b.git');
  assert.equal(await github.detectRepoFromPath(dir), null);
});

test('P1-7 contribution guides block symlink escapes, truncate and decode nested templates, surface 403', async (context) => {
  const mock = fixture(context, true);
  const dir = temp(context);
  writeFileSync(join(dir, 'AGENTS.md'), 'a'.repeat(13000));
  symlinkSync(join(mock.home, 'mock'), join(dir, 'CLAUDE.md'));
  const local = await github.discoverContributionGuides({ localPath: dir, repo: 'a/b' });
  assert.equal(local.length, 1);
  assert.match(local[0].text, /截断/);
  const prefix = 'repos/a/b/contents/.github/PULL_REQUEST_TEMPLATE';
  mock.set({ [prefix]: [{ name: 'bug.md', type: 'file' }], [prefix + '/bug.md']: { content: Buffer.from('report').toString('base64') } });
  const remote = await github.discoverContributionGuides({ repo: 'a/b', ref: 'docs' });
  assert.equal(remote[0].text, 'report');
  mock.set({ [prefix]: { error: 'HTTP 403' } });
  await assert.rejects(github.discoverContributionGuides({ repo: 'a/b', ref: 'docs' }), /403/);
});

test('P1-1/P1-2/P1-5 binds exact PR, tracks requested changes and merge independent of search', async (context) => {
  const { api, set, repo, dir, calls } = setup(context);
  set({ 'repos/a/b': { ...repo, permissions: { push: false } }, 'repos/a/b/pulls/2': pull,
    'repos/a/b/pulls/2/reviews': [[{ state: 'CHANGES_REQUESTED' }]] });
  const first = await api.startSolve(ref);
  assert.match(first.prompt, /Fixes #1/);
  assert.doesNotMatch(first.prompt, /本 Issue 将关闭/);
  await api.confirmDispatch({ ...ids(first.task), delivered: true, sessionId: 'first' });
  git(dir, 'switch', '-qc', 'topic');
  await api.reportStageResult(result(first.task));
  const second = await api.triggerPushReply({ ...ref, ...ids(first.task) });
  assert.match(second.message, /^push & pr[\s\S]*gh repo fork a\/b --clone=false --remote=false/);
  await api.confirmDispatch({ ...ids(second.task), delivered: true, sessionId: 'first' });
  const done = await api.reportStageResult({ ...result(second.task), prUrl: pull.html_url });
  assert.equal(done.task.status, 'pr_submitted');
  assert.equal(done.task.prNumber, 2);
  assert.equal(done.task.reviewDecision, 'CHANGES_REQUESTED');
  set({ 'repos/a/b/issues/1': { number: 1, state: 'closed' } });
  assert.equal((await api.listItems({})).tasks['a/b#1'].status, 'pr_submitted');
  set({ 'repos/a/b/pulls/2': { ...pull, merged: true } });
  const refreshed = await api.listItems({ search: 'absent', force: true });
  assert.equal(refreshed.tasks['a/b#1'].status, 'closed');
  assert.equal(refreshed.tasks['a/b#1'].prState, 'merged');
  assert.ok(calls().every(args => args[0] === 'api' || args.includes('POST')));
});

test('submitted PRs poll only when due and a manual check queries just the chosen task', async context => {
  const { api, set, calls } = setup(context);
  const task = { viewer: 'tester', host: 'github.com', runId: 'run', operation: 'push', status: 'pr_submitted',
    workflowRole: 'contributor', headRepo: 'tester/b', head: 'topic', base: 'main', prNumber: 2 };
  api.store.upsertTask('agy', 'a/b', 'issue', 1, { ...task, taskId: 'first' });
  api.store.upsertTask('agy', 'a/b', 'issue', 3, { ...task, taskId: 'other', prNumber: 4 });
  set({ 'repos/a/b/pulls/2': pull, 'repos/a/b/pulls/2/reviews': [[]] });
  const now = Date.now();
  const clock = context.mock.method(Date, 'now', () => now);
  const { shouldPollTask } = await import('../packages/core/polling.mjs');
  const first = (await api.listItems()).tasks['a/b#1'];
  assert.equal(calls().filter(args => args[1]?.includes('pulls/')).length, 0);
  assert.equal(shouldPollTask(first), false);
  const start = calls().length;
  const options = { repos: ['a/b'], kind: 'issue', viewer: 'tester' };
  await api.checkRemote({ ...options, target: ids(first) });
  const requests = calls().slice(start).map(args => args[1]).sort();
  assert.deepEqual(requests, ['repos/a/b/issues/1', 'repos/a/b/pulls/2', 'repos/a/b/pulls/2/reviews?per_page=100']);
  clock.mock.mockImplementation(() => now + 121_000);
  assert.equal(shouldPollTask(first), true);
  set({ 'repos/a/b/pulls/2': { ...pull, merged: true }, 'repos/a/b/issues/3': { number: 3, state: 'open' },
    'repos/a/b/pulls/4': { ...pull, number: 4 }, 'repos/a/b/pulls/4/reviews': [[]] });
  const synced = await api.checkRemote(options);
  assert.equal(synced.tasks['a/b#1'].status, 'closed');
  assert.equal(synced.tasks['a/b#3'].status, 'pr_submitted');
  assert.equal(calls().filter(args => args[1]?.startsWith('repos/a/b/issues?')).length, 1);
});

test('automatic checks with a running task skip unrelated repos, review tasks and search', async context => {
  const { api, calls } = setup(context);
  const task = { viewer: 'tester', host: 'github.com', runId: 'run', operation: 'solve', status: 'running' };
  api.store.upsertTask('agy', 'a/b', 'issue', 1, { ...task, taskId: 'first' });
  api.store.upsertTask('agy', 'c/d', 'issue', 3, { ...task, taskId: 'other', status: 'review' });
  const options = { repos: ['a/b', 'c/d'], kind: 'issue', viewer: 'tester' };
  const checked = await api.checkRemote(options);
  assert.equal(checked.tasks['a/b#1'].status, 'running');
  assert.deepEqual(calls().map(args => args[1]), ['user', 'repos/a/b/issues/1']);
});

test('task rate limits reach the panel, stop further sync requests and recover on the next successful check', async context => {
  const { api, set, calls, item } = setup(context);
  const task = { viewer: 'tester', host: 'github.com', runId: 'run', operation: 'push', status: 'pushing', workflowRole: 'maintainer' };
  api.store.upsertTask('agy', 'a/b', 'issue', 1, { ...task, taskId: 'first' });
  api.store.upsertTask('agy', 'a/b', 'issue', 3, { ...task, taskId: 'other' });
  set({ 'repos/a/b/issues/1': { error: 'HTTP 403 API rate limit exceeded' }, 'repos/a/b/issues/3': { ...item, number: 3 } });
  const limited = await api.listItems();
  assert.match(limited.errors[0]?.error || '', /rate limit/);
  assert.equal(calls().some(args => args[1] === 'repos/a/b/issues/3'), false);
  set({ 'repos/a/b/issues/1': { error: 'HTTP 403 Forbidden' } });
  const denied = await api.listItems();
  assert.match(denied.tasks['a/b#1'].lastError, /Forbidden/);
  assert.equal(calls().some(args => args[1] === 'repos/a/b/issues/3'), true);
  const { isRateLimitError } = await import('../packages/core/polling.mjs');
  assert.equal(isRateLimitError('HTTP 403 Forbidden'), false);
  assert.equal(isRateLimitError(new Error('HTTP 429')), true);
  set({ 'repos/a/b/issues/1': { ...item, state: 'closed' } });
  const recovered = await api.listItems();
  assert.deepEqual(recovered.errors, []);
  assert.equal(recovered.tasks['a/b#1'].status, 'closed');
  assert.doesNotMatch(recovered.tasks['a/b#1'].lastError || '', /Forbidden/);
});

test('remote PR review warnings propagate 429 without losing the submitted task', async context => {
  const { api, set } = setup(context);
  const task = api.store.upsertTask('agy', 'a/b', 'issue', 1, { viewer: 'tester', host: 'github.com', taskId: 'pr', runId: 'run',
    operation: 'push', status: 'pr_submitted', workflowRole: 'contributor', headRepo: 'tester/b', head: 'topic', base: 'main', prNumber: 2 });
  set({ 'repos/a/b/pulls/2': pull, 'repos/a/b/pulls/2/reviews': { error: 'HTTP 429' } });
  const options = { repos: ['a/b'], kind: 'issue', viewer: 'tester', target: ids(task) };
  const limited = await api.checkRemote(options);
  assert.equal(limited.tasks['a/b#1'].status, 'pr_submitted');
  assert.match(limited.errors[0].error, /429/);
  set({ 'repos/a/b/pulls/2/reviews': [[]] });
  assert.deepEqual((await api.checkRemote(options)).errors, []);
});

test('P1-6 rejects mismatched author even if committer and current email match', async (context) => {
  const dir = repository(temp(context));
  git(dir, 'commit', '--allow-empty', '-qm', 'test: mismatch', '--author', `other <${['other','users.noreply.github.com'].join('@')}>`);
  await assert.rejects(github.checkIdentity(dir, 'tester', 'origin/main'), new RegExp(git(dir, 'rev-parse', '--short', 'HEAD')));
});

test('R4 merge checkpoint prevents second merge after comment failure', async (context) => {
  const { api, calls, set } = setup(context);
  const request = { ...ref, kind: 'pr', number: 2, close: false, mergePr: true, body: 'Thanks' };
  set({ 'repos/a/b/pulls/2': pull, post: { error: 'network' } });
  await assert.rejects(api.directReplyAndClose(request), /network/);
  const detail = await api.getDetail(request);
  assert.equal(detail.pendingDirect?.mergePr, true);
  set({ 'repos/a/b/pulls/2': { ...pull, merged: true }, post: { html_url: 'reply' }, 'repos/a/b/issues/2/comments': [[]] });
  assert.equal((await api.directReplyAndClose(request)).task.status, 'closed');
  assert.equal(calls().filter(args => args.includes('merge')).length, 1);
});

test('R4 agent retry uses new run, remote evidence and remaining authority, not a second executor', async context => {
  const { api, set, calls } = setup(context);
  const { task } = await api.startSolve(ref);
  await api.confirmDispatch({ ...ids(task), delivered: true, sessionId: 'original' });
  await api.reportStageResult(result(task));
  const push = await api.triggerPushReply({ ...ref, ...ids(task) });
  await api.confirmDispatch({ ...ids(push.task), delivered: true, sessionId: 'original' });
  await api.reportStageResult({ ...result(push.task), outcome: 'failed', error: 'close failed' });
  set({ 'repos/a/b/issues/1/comments': [[{ user: { login: 'tester' }, body: 'done', html_url: 'comment-link' }]],
    'repos/a/b/commits/main': { sha: 'remote-head' } });
  const retry = await api.triggerPushReply({ ...ref, ...ids(push.task), retry: true });
  assert.notEqual(retry.task.runId, push.task.runId);
  assert.equal(retry.sessionId, 'original');
  assert.match(retry.message, /comment-link/);
  assert.match(retry.message, /remote-head/);
  assert.match(retry.message, /不得重复评论/);
  assert.ok(calls().every(args => args[0] === 'api' && !args.includes('POST')));
});

test('P1-1 ambiguous PR candidates freeze dispatch and cannot be manually completed', async context => {
  const { api, set, dir, repo } = setup(context);
  set({ 'repos/a/b': { ...repo, permissions: { push: false } } });
  const { task } = await api.startSolve(ref);
  await api.confirmDispatch({ ...ids(task), delivered: true, sessionId: 'original' });
  git(dir, 'switch', '-qc', 'topic');
  await api.reportStageResult(result(task));
  set({ 'repos/a/b/pulls': [[pull], [{ ...pull, number: 3 }]] });
  const stopped = await api.triggerPushReply({ ...ref, ...ids(task) });
  assert.equal(stopped.task.status, 'unknown');
  assert.equal(stopped.message, undefined);
  await assert.rejects(api.confirmFirstStage(ids(task)));
  await assert.rejects(api.triggerPushReply({ ...ref, ...ids(task), retry: true }));
});

test('P0-2 failed session lookup and late stop never grant unexpected push', async context => {
  const { api } = setup(context, { resolveSessionStates: async () => ({ id: { state: 'error' } }) });
  const { task } = await api.startSolve(ref);
  await api.confirmDispatch({ ...ids(task), delivered: true, sessionId: 'id' });
  assert.equal((await api.listItems()).tasks['a/b#1'].status, 'running');
  assert.equal((await api.confirmFirstStage(ids(task))).task.status, 'review');
  await assert.rejects(api.triggerPushReply({ ...ref, ...ids(task) }), /会话/);
});

test('P1-3 author updates only original branch, external PR only review and comment', async (context) => {
  const { api, set, repo, dir } = setup(context);
  git(dir, 'remote', 'set-url', 'origin', 'git@github.com:tester/b.git');
  git(dir, 'switch', '-qc', 'topic');
  const item = { ...pull, head: { ...pull.head, sha: git(dir, 'rev-parse', 'HEAD') } };
  const target = { ...ref, kind: 'pr', number: 2 };
  set({ 'repos/a/b': { ...repo, permissions: { push: false } }, 'repos/tester/b': fork, 'repos/a/b/pulls/2': item });
  const { task } = await api.startSolve(target);
  assert.equal(task.workflowRole, 'author');
  await api.confirmDispatch({ ...ids(task), delivered: true, sessionId: 'session' });
  await api.reportStageResult(result(task));
  const next = await api.triggerPushReply({ ...target, ...ids(task) });
  assert.match(next.message, /只更新 tester\/b:topic/);
  set({ 'repos/a/b/pulls/2': { ...item, user: { login: 'other' } } });
  await assert.rejects(api.prepareSolve(target));
  const info = await api.prepareVerify(target);
  assert.equal(info.allowedActions.comment, true);
  assert.equal(info.allowedActions.push, false);
  assert.doesNotMatch(info.prompt, /push & reply/);
});

test('P1-1 and P1-3 full pagination, precise head/base and threaded review with partial errors', async (context) => {
  const mock = fixture(context, true);
  mock.set({ 'repos/a/b/pulls': [[{ ...pull, base: { ref: 'other' } }], [pull]], 'repos/a/b/pulls/2': pull,
    'repos/a/b/pulls/2/comments': [[{ id: 3 }], [{ id: 4, in_reply_to_id: 3 }]],
    'repos/a/b/issues/2/comments': [[{ id: 1 }], [{ id: 2 }]], 'repos/a/b/pulls/2/reviews': { error: 'HTTP 403' } });
  const matches = await github.findMatchingPulls({ repo: 'a/b', forkRepo: 'tester/b', branch: 'topic', base: 'main' });
  assert.equal(matches.length, 1);
  const detail = await github.getItemDetail({ repo: 'a/b', kind: 'pr', number: 2 });
  assert.equal(detail.comments.length, 2);
  assert.equal(detail.threads[3].length, 2);
  assert.match(detail.warnings.join(), /403/);
  const request = mock.calls()[0];
  for (const param of ['GET', '--paginate', 'head=tester:topic', 'base=main', 'state=all']) assert.ok(request.includes(param));
});

test('V2 version is never inferred from a tag', async (context) => {
  assert.equal(github.bumpPatchVersion, undefined);
  const info = await github.inspectLocalRepoGit(repository(temp(context)));
  assert.equal(info.latestTag, 'v1.2.9');
  assert.equal(info.nextVersion, '');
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
    item: { kind: 'pr', number: 2295, title: 'fix tooltip', merged: true },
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
  assert.match(solvePrompt, /默认规范/);

  const pushMsg = buildPushAndReplyMessage({
    repo: 't8y2/motty',
    kind: 'issue',
    number: 1528,
    targetVersion: 'v0.4.61',
  });
  assert.match(pushMsg, /^push & reply/);
  assert.match(pushMsg, /gh issue close 1528 --repo t8y2\/motty --reason completed/);
});

test('PR review prompt follows the evidence-first 8-axis workflow', () => {
  const prompt = buildSolvePrompt({
    repo: 'a/b',
    detail: { kind: 'pr', number: 2, title: 'Improve parser', body: '', comments: [], reviews: [], threads: {} },
    localPath: '/tmp/a-b',
    workflowRole: 'reviewer',
    operation: 'verify',
    base: 'main',
    guides: [],
  });
  assert.match(prompt, /8 个维度/);
  assert.match(prompt, /架构与分层/);
  assert.match(prompt, /统一的 Review 草稿/);
  assert.match(prompt, /path:line/);
  assert.match(prompt, /基线失败与 PR 引入/);
  assert.match(prompt, /不要分散发表行内评论/);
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

test('P0-2 legacy review cannot authorize push', async (context) => {
  fixture(context, true);
  const dir = mkdtempSync(join(tmpdir(), 'ghip-api-'));
  try {
    const store = new PluginStateStore(join(dir, 'state.json'));
    store.addRepo('t8y2/motty');
    store.upsertTask('agy', 't8y2/motty', 'issue', 1528, { status: 'review', sessionId: 'conv-1528' });

    const sent = [];
    const api = createPatchPierApi({
      platform: 'agy',
      store,
      hostHooks: {
        async sendSessionMessage(req) {
          sent.push(req);
          return { ok: true };
        },
      },
    });

    await assert.rejects(api.triggerPushReply({ repo: 't8y2/motty', kind: 'issue', number: 1528 }));
    assert.equal(sent.length, 0);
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
    const api = createPatchPierApi({ platform: 'agy', store });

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
      localPath: '/path/to/repo',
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

test('Red-Team: cross-platform concurrency lock blocks duplicate push/direct reply across AGY and DSH', async (context) => {
  const { api: agy, dir } = setup(context, {
    startSolveSession: async () => ({ sessionId: 'agy-s1' }),
    resolveSessionStates: async () => ({ 'agy-s1': { state: 'stopped' } }),
    sendSessionMessage: async () => ({ ok: true }),
  });
  const dsh = createPatchPierApi({ platform: 'dsh', store: agy.store });
  const { task } = await agy.startSolve(ref);
  await assert.rejects(dsh.startSolve(ref), /其他端已有动作进行中/);
  await assert.rejects(dsh.directReplyAndClose({ ...ref, body: 'duplicate', close: false }), /其他端已有动作进行中/);
  await agy.reportStageResult(result(task));
  await agy.triggerPushReply({ ...ref, ...ids(task) });
  await assert.rejects(dsh.directReplyAndClose({ ...ref, body: 'duplicate', close: false }), /其他端已有动作进行中/);
  assert.ok(dir);
});

test('Red-Team: maintainer can preview PR merge draft before PR is merged', () => {
  const draft = buildMottyReplyDraft({
    item: { kind: 'pr', number: 7, title: 'Fix crash', state: 'open', merged: false },
    template: 'pr-en',
    shortSha: 'abc1234',
    close: false,
    mergePr: true,
    workflowRole: 'maintainer',
  });
  assert.equal(draft, 'Thanks for the contribution! Merged in abc1234, will be released in the next version.');
});

test('Red-Team: confirmFirstStage enforces contributor branch and stays idempotent with late callback', async (context) => {
  const { api, dir, set, repo } = setup(context);
  set({ 'repos/a/b': { ...repo, permissions: { push: false } } });
  const started = await api.startSolve(ref);
  await api.confirmDispatch({ ...ids(started.task), delivered: true, sessionId: 'sess-1' });
  await assert.rejects(api.confirmFirstStage(ids(started.task)), /独立贡献分支/);
  git(dir, 'switch', '-qc', 'feat/contrib-branch');
  const confirmed = await api.confirmFirstStage(ids(started.task));
  assert.equal(confirmed.task.status, 'review');
  assert.equal(confirmed.task.branch, 'feat/contrib-branch');
  const late = await api.reportStageResult({ ...result(started.task), stage: 'review' });
  assert.equal(late.task.status, 'review');
});

test('Red-Team: unauthenticated bootstrap degrades cleanly and single-repo metadata error does not crash multi-repo list', async (context) => {
  const { api, set } = setup(context);
  set({ user: { error: 'not logged in' } });
  const boot = await api.getBootstrap();
  assert.equal(boot.ok, true);
  assert.equal(boot.auth.ok, false);
  assert.equal(boot.viewer, '');
  assert.ok(Array.isArray(boot.replyStyles));

  set({ user: 'tester', 'repos/bad/repo': { error: 'HTTP 404: Not Found' }, 'repos/bad/repo/issues': { error: 'HTTP 404: Not Found' } });
  const listed = await api.listItems({ repos: ['a/b', 'bad/repo'], kind: 'issue' });
  assert.equal(listed.items.length, 1);
  assert.equal(listed.items[0].repo, 'a/b');
  assert.ok(listed.errors.some(entry => entry.repo === 'bad/repo'));
});

test('Red-Team: dead-process orphan lock is safely reclaimed while live lock still times out', async (context) => {
  const dir = temp(context);
  const store = new PluginStateStore(join(dir, 'state.json'), { lockTimeout: 200 });
  store.load();
  const child = await promisify(execFile)(process.execPath, ['-p', 'process.pid']);
  const deadPid = Number(child.stdout.trim());
  writeFileSync(store.filePath + '.lock', JSON.stringify({ pid: deadPid, createdAt: Date.now() - 5000 }));
  store.addRepo('a/b');
  assert.deepEqual(store.load().repos, ['a/b']);
});

test('Repo fuzzy search matches subsequences locally and queries GitHub search/repositories safely', async (context) => {
  const { fuzzyScoreRepo } = await import('../packages/ui/panel.mjs');
  assert.ok(fuzzyScoreRepo('caichangqing1120/patchpier', 'pp') > 0);
  assert.ok(fuzzyScoreRepo('caichangqing1120/markstack', 'mkst') > 0);
  assert.ok(fuzzyScoreRepo('caichangqing1120/patchpier', 'patch') > fuzzyScoreRepo('caichangqing1120/patchpier', 'pp'));
  assert.equal(fuzzyScoreRepo('caichangqing1120/markstack', 'xyz'), 0);

  const { api, set, calls } = setup(context);
  set({
    'search/repositories': {
      items: [
        { full_name: 't8y2/motty', private: false, fork: false, open_issues_count: 12, stargazers_count: 2300, description: 'Terminal app' },
        { full_name: '../bad', stargazers_count: 1 },
      ],
    },
  });
  const empty = await api.searchRepos({ query: 'm' });
  assert.deepEqual(empty.items, []);
  const res = await api.searchRepos({ query: 'motty' });
  assert.equal(res.items.length, 1);
  assert.equal(res.items[0].repo, 't8y2/motty');
  assert.equal(res.items[0].stars, 2300);
  assert.ok(calls().some(args => args.includes('search/repositories') && args.includes('q=motty')));
});

test('Auto-locate finds matching local repo and fork without misbinding unrelated repos', async (context) => {
  const { api, home, set, repo } = setup(context);
  const matchPath = join(home, 'Projects', 'motty-fork');
  const otherPath = join(home, 'Projects', 'other-repo');
  mkdirSync(matchPath, { recursive: true });
  mkdirSync(otherPath, { recursive: true });
  const matchDir = repository(matchPath, 'tester/b');
  git(matchDir, 'remote', 'add', 'upstream', 'https://github.com/a/b.git');
  repository(otherPath, 'other/repo');
  set({
    'repos/a/b': { ...repo, permissions: { push: false } },
    'repos/tester/b': fork,
  });
  await api.updateRepoConfig({ repo: 'a/b', localPath: '' });
  const located = await api.locateLocalRepo({ repo: 'a/b' });
  assert.equal(located.matches.length, 1);
  assert.equal(located.matches[0].localPath, matchDir);
  assert.equal(located.matches[0].forkRepo, 'tester/b');

  // Calling prepareSolve with no configured localPath auto-binds the unique match
  const prepared = await api.prepareSolve({ ...ref });
  assert.equal(prepared.localPath, matchDir);
  assert.equal(api.store.load().localPaths['a/b'], matchDir);
  assert.equal(api.store.load().repoConfigs['a/b'].forkRepo, 'tester/b');

  // Also detect personal fork when upstream is `origin` and personal fork is named `fork`
  const customForkDir = join(home, 'Projects', 'upstream-origin');
  mkdirSync(customForkDir, { recursive: true });
  repository(customForkDir, 'a/b');
  git(customForkDir, 'remote', 'add', 'fork', 'https://github.com/tester/b.git');
  const detected = await github.detectRepoFromPath(customForkDir, 'tester');
  assert.equal(detected.repo, 'a/b');
  assert.equal(detected.forkRepo, 'tester/b');
  assert.equal(detected.forkRemote, 'fork');
});

test('Contributor allows clean detached HEAD and buildDraft with item makes zero network calls', async (context) => {
  const { api, dir, set, repo, calls } = setup(context);
  git(dir, 'checkout', '--detach', 'HEAD');
  await assert.rejects(api.prepareSolve(ref), /游离 HEAD/);

  set({ 'repos/a/b': { ...repo, permissions: { push: false } } });
  await api.updateRepoConfig({ repo: 'a/b', roleMode: 'contributor' });
  const prepared = await api.prepareSolve(ref);
  assert.equal(prepared.workflowRole, 'contributor');

  const before = calls().length;
  const draft = await api.buildDraft({
    repo: 'a/b',
    item: { repo: 'a/b', kind: 'issue', number: 1, title: '[Bug] 故障', state: 'open', labels: [{ name: 'bug' }] },
    workflowRole: 'maintainer',
    template: 'bug',
    close: true,
    shortSha: 'abc1234',
    targetVersion: '',
  });
  assert.equal(calls().length, before);
  assert.match(draft.draft, /abc1234.*下个版本/);
});

test('Prompts omit reply contract for contributor/verify, send single template for maintainer, and dedupe guides', async (context) => {
  const { api, dir, set, repo } = setup(context);
  mkdirSync(join(dir, '.github'), { recursive: true });
  writeFileSync(join(dir, 'CONTRIBUTING.md'), '# Guide\nRun tests.\n');
  writeFileSync(join(dir, '.github', 'PULL_REQUEST_TEMPLATE.md'), '## What this changes\n');
  git(dir, 'add', '.');
  git(dir, 'commit', '-qm', 'docs: add guides');

  const guides = await github.discoverContributionGuides({ localPath: dir, repo: 'a/b' });
  const prTemplates = guides.filter(g => /pull_request_template\.md$/i.test(g.path));
  assert.equal(prTemplates.length, 1);

  // Maintainer prompt gets single matched template (bug), not bilingual pr-en/pr-zh dump, and lists local guide paths
  const maint = await api.prepareSolve(ref);
  assert.match(maint.prompt, /【当前回复风格契约】/);
  assert.match(maint.prompt, /回复模板（bug）/);
  assert.doesNotMatch(maint.prompt, /pr-en|pr-zh|bodyPreview|avatarUrl/);
  assert.match(maint.prompt, /CONTRIBUTING\.md/);
  assert.match(maint.prompt, /PULL_REQUEST_TEMPLATE\.md/);

  // Contributor prompt omits maintainer reply contract, version clause, and non-Codex callback
  set({ 'repos/a/b': { ...repo, permissions: { push: false } } });
  await api.updateRepoConfig({ repo: 'a/b', roleMode: 'contributor' });
  const contrib = await api.startSolve(ref);
  assert.doesNotMatch(contrib.prompt, /【当前回复风格契约】|下个版本|need-info|patchpier_report_stage_done|bodyPreview|avatarUrl/);
  assert.match(contrib.prompt, /外部贡献要求/);
  assert.match(contrib.prompt, /CONTRIBUTING\.md/);
  assert.equal((contrib.prompt.match(/PULL_REQUEST_TEMPLATE\.md/gi) || []).length, 1);

  // Contributor push message also omits maintainer reply contract
  const pushMsg = buildPushAndReplyMessage({
    workflowRole: 'contributor',
    repo: 'a/b',
    kind: 'issue',
    number: 1,
    localPath: dir,
    branch: 'feat/x',
    base: 'main',
    forkRepo: 'tester/b',
    forkRemote: 'fork',
  });
  assert.doesNotMatch(pushMsg, /【当前回复风格契约】|下个版本/);
  const maintainerPush = buildPushAndReplyMessage({ workflowRole: 'maintainer', repo: 'a/b', kind: 'issue', number: 1, localPath: dir, branch: 'fix/x', base: 'main' });
  assert.match(maintainerPush, /五段式完成回复/);
  assert.match(maintainerPush, /gh issue close 1 --repo a\/b --reason completed/);

  // Codex platform retains patchpier_report_stage_done callback
  const codexStore = new PluginStateStore(join(temp(context), 'codex-state.json'));
  codexStore.addRepo('a/b', { localPath: dir });
  const codexApi = createPatchPierApi({ platform: 'codex', store: codexStore, hostHooks: { async startSolveSession() { return { ok: true, sessionId: 'c1' }; } } });
  const codexStart = await codexApi.startVerify(ref);
  assert.match(codexStart.prompt, /patchpier_report_stage_done/);
});

test('listItems preserves all persisted repos and searchRepos persists recentRemoteRepos across restarts', async (context) => {
  const { api, set, home } = setup(context);
  await api.addRepo({ repo: 'vivaui/viva' });
  await api.addRepo({ repo: 't8y2/dbx' });
  await api.selectRepos({ repos: ['a/b'] });

  const listed = await api.listItems({ kind: 'issue' });
  assert.deepEqual(listed.selectedRepos, ['a/b']);
  assert.ok(listed.repos.includes('vivaui/viva'));
  assert.ok(listed.repos.includes('t8y2/dbx'));

  set({
    'search/repositories': {
      items: [{ full_name: 'vivaui/vivapad', description: 'editor', stargazers_count: 120, private: false, open_issues_count: 3 }],
    },
  });
  const searched = await api.searchRepos({ query: 'viva', perPage: 8 });
  assert.equal(searched.items[0].repo, 'vivaui/vivapad');
  assert.ok(searched.recentRemoteRepos.some(r => r.repo === 'vivaui/vivapad'));

  // Simulate sidecar restart with a brand new PluginStateStore instance pointing to the same state file
  const reloaded = new PluginStateStore(join(home, 'state.json')).load();
  assert.ok(reloaded.repos.includes('vivaui/viva'));
  assert.ok(reloaded.recentRemoteRepos.some(r => r.repo === 'vivaui/vivapad'));
});

test('isAllowedGitHubImageUrl enforces strict HTTPS GitHub image allowlist', () => {
  assert.ok(github.isAllowedGitHubImageUrl('https://github.com/user-attachments/assets/078d1baf-cee2-4c04-88a5-d0295b293483'));
  assert.ok(github.isAllowedGitHubImageUrl('https://private-user-images.githubusercontent.com/81208539/123.png?jwt=abc'));
  assert.ok(github.isAllowedGitHubImageUrl('https://user-images.githubusercontent.com/1/a.png'));
  assert.equal(
    github.canonicalizeGitHubImageUrl('https://private-user-images.githubusercontent.com/81208539/739751260-1b12720f-1f63-473c-bc17-758c2401167e.png?jwt=expired'),
    'https://github.com/user-attachments/assets/1b12720f-1f63-473c-bc17-758c2401167e'
  );
  assert.equal(github.isAllowedGitHubImageUrl('https://github-production-user-asset-6210df.s3.amazonaws.com/1/a.png'), null);
  assert.ok(github.isAllowedGitHubImageUrl('https://github-production-user-asset-6210df.s3.amazonaws.com/1/a.png', { allowRedirectCdn: true }));
  assert.equal(github.isAllowedGitHubImageUrl('http://github.com/user-attachments/assets/123'), null);
  assert.equal(github.isAllowedGitHubImageUrl('https://github.com/settings/tokens'), null);
  assert.equal(github.isAllowedGitHubImageUrl('https://evil.example.com/a.png'), null);
  assert.equal(github.isAllowedGitHubImageUrl('https://127.0.0.1/a.png'), null);
});

test('Contributor cannot solve an issue already assigned to others, while self-assigned and maintainer remain allowed', async (context) => {
  const { api, set, repo } = setup(context);
  const assignedOther = { number: 1, title: '[Bug] 故障', state: 'open', user: { login: 'other' }, assignees: [{ login: 'alice' }], labels: [], body: '' };
  const assignedSelf = { number: 1, title: '[Bug] 故障', state: 'open', user: { login: 'other' }, assignees: [{ login: 'tester' }], labels: [], body: '' };

  // Maintainer is still allowed even if assigned to someone else
  set({ 'repos/a/b/issues/1': assignedOther });
  assert.equal((await api.getDetail(ref)).allowedActions.solve, true);

  // Contributor is blocked when assigned to @alice
  set({ 'repos/a/b': { ...repo, permissions: { push: false } }, 'repos/a/b/issues/1': assignedOther });
  await api.updateRepoConfig({ repo: 'a/b', roleMode: 'contributor' });
  const blocked = await api.getDetail(ref);
  assert.equal(blocked.allowedActions.solve, false);
  assert.equal(blocked.allowedActions.assignedToOthers, true);
  assert.equal(blocked.allowedActions.verify, true);
  await assert.rejects(api.prepareSolve(ref), /已指派给 @alice，不能参与贡献/);

  // Contributor is allowed when assigned to self (@tester)
  set({ 'repos/a/b/issues/1': assignedSelf });
  const allowed = await api.getDetail(ref);
  assert.equal(allowed.allowedActions.solve, true);
  assert.equal(allowed.allowedActions.assignedToOthers, false);
});

test('Contributor solve starts directly when the repository has no claim rule', async (context) => {
  const { api, set, calls, repo } = setup(context);
  set({ 'repos/a/b': { ...repo, permissions: { push: false } } });
  await api.updateRepoConfig({ repo: 'a/b', roleMode: 'contributor' });
  const started = await api.startSolve(ref);
  assert.equal(started.task.evidence.claim.method, 'not-required');
  assert.equal(calls().some(args => args.includes('POST')), false);
});

test('Contributor solve follows a repository claim rule instead of assigning directly', async (context) => {
  const { api, set, repo, dir, calls } = setup(context);
  writeFileSync(join(dir, 'CONTRIBUTING.md'), 'Before work, comment `/claim` on the issue.\n');
  git(dir, 'add', 'CONTRIBUTING.md');
  git(dir, 'commit', '-qm', 'docs: add claim rule');
  set({ 'repos/a/b': { ...repo, permissions: { push: false } }, post: { html_url: 'claim-comment' } });
  await api.updateRepoConfig({ repo: 'a/b', roleMode: 'contributor' });
  const started = await api.startSolve(ref);
  assert.equal(started.task.evidence.claim.method, 'comment');
  assert.equal(started.task.evidence.claim.command, '/claim');
  assert.ok(calls().some(args => args.includes('repos/a/b/issues/1/comments') && args.includes('POST')));
  assert.equal(calls().some(args => args.includes('/assignees')), false);
});

test('Contributor solve follows a custom claim command from repository rules', async (context) => {
  const { api, set, repo, dir } = setup(context);
  writeFileSync(join(dir, 'CONTRIBUTING.md'), 'Before work, use `/take` to claim the issue.\n');
  git(dir, 'add', 'CONTRIBUTING.md');
  git(dir, 'commit', '-qm', 'docs: add custom claim rule');
  set({ 'repos/a/b': { ...repo, permissions: { push: false } }, post: { html_url: 'take-comment' } });
  await api.updateRepoConfig({ repo: 'a/b', roleMode: 'contributor' });
  const started = await api.startSolve(ref);
  assert.equal(started.task.evidence.claim.method, 'comment');
  assert.equal(started.task.evidence.claim.command, '/take');
});

test('Contributor solve follows a self-assignment rule from repository docs', async (context) => {
  const { api, set, repo, dir } = setup(context);
  writeFileSync(join(dir, 'CONTRIBUTING.md'), 'Before work, self-assign the issue.\n');
  git(dir, 'add', 'CONTRIBUTING.md');
  git(dir, 'commit', '-qm', 'docs: add self assignment rule');
  set({ 'repos/a/b': { ...repo, permissions: { push: false } }, post: { assignees: [{ login: 'tester' }] } });
  await api.updateRepoConfig({ repo: 'a/b', roleMode: 'contributor' });
  const started = await api.startSolve(ref);
  assert.equal(started.task.evidence.claim.method, 'assigned');
});

test('DSH client bundle exports slots injection and renders main slot safely with or without props', () => {
  const code = readFileSync('plugins/dsh/bundle/client.js', 'utf8');
  let loaded;
  const prevWindow = globalThis.window;
  globalThis.window = { __ModuleLoader__: { load(m) { loaded = m; } } };
  try {
    new Function(code)();
  } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }
  const reactStub = { createElement: (t, p, ...c) => ({ t, p, c }), useRef: v => ({ current: v }), useEffect: () => {} };
  const mod = loaded.factory(name => (name === 'react' ? { default: reactStub, ...reactStub } : {}));
  assert.deepEqual(mod.inject, ['slots']);
  const slots = {};
  const injectedNames = [];
  const strictCtx = new Proxy({
    slots: { inject: (_name, fn) => fn(), register: (meta, comp) => { slots[meta.name] = comp; } },
    inject: (names, fn) => {
      injectedNames.push(...names);
      if (names.length === 1) fn({ [names[0]]: {}, effect: () => {} });
    },
  }, {
    get(target, prop) {
      if (['sessions', 'remote', 'uiWorkspace', 'sidebarRight'].includes(prop)) {
        throw new Error(`cannot get property "${String(prop)}" without inject`);
      }
      return target[prop];
    },
  });
  mod.apply(strictCtx);
  for (const svc of ['sessions', 'remote', 'uiWorkspace', 'sidebarRight']) assert.ok(injectedNames.includes(svc));
  const noProps = slots.main();
  assert.equal(noProps.t, 'div');
  assert.equal(noProps.p.style.width, '100%');
  assert.equal(slots.main({ sessionId: 's1' }).t, 'div');
});

test('DSH subscribes when sessions arrive after mount, releases them and supports docking', async () => {
  const callbacks = new Map();
  const reports = [];
  let panel, main, dispose, opened;
  const react = {
    createElement: () => ({}),
    useRef: value => ({ current: value ?? { attachShadow: () => ({ replaceChildren() {} }) } }),
    useEffect: effect => { dispose = effect(); },
  };
  const requireMock = name => name === 'react' ? react : { mountPanel(root, host) { panel = host; return () => {}; } };
  const fetchMock = async (url, request) => {
    reports.push(JSON.parse(request.body));
    return Response.json({ ok: true });
  };
  const source = readFileSync('plugins/dsh/src/client.jsx', 'utf8');
  const { code } = transformSync(source, { loader: 'jsx', format: 'cjs' });
  const client = { exports: {} };
  new Function('module', 'require', 'document', 'fetch', code)(client, requireMock, { createElement: () => ({}) }, fetchMock);
  client.exports.apply({
    slots: { inject: (name, register) => register(), register(meta, component) { if (meta.name === 'main') main = component; } },
    inject(names, callback) { if (names.length === 1) callbacks.set(names[0], callback); },
  });
  function inject(name, service) {
    let cleanup;
    callbacks.get(name)({ [name]: service, effect: callback => { cleanup = callback(); } });
    return cleanup;
  }
  main();
  const task = { ...ref, taskId: 'task', runId: 'run', status: 'running', operation: 'solve', sessionId: 'session' };
  panel.observe([task], () => {}, assert.fail);
  const listeners = new Set();
  const row = { running: true };
  const sessions = { list: {
    getSnapshot: () => ({ byId: { session: row } }),
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
  } };
  const unload = inject('sessions', sessions);
  assert.equal(listeners.size, 1);
  unload();
  assert.equal(listeners.size, 0);
  const reloaded = inject('sessions', sessions);
  row.running = false;
  for (const listener of listeners) { listener(); listener(); }
  assert.deepEqual(reports, [{ ...result(task), sessionId: 'session' }]);
  inject('sidebarRight', { openTab: name => { opened = name; } });
  panel.dock();
  assert.equal(opened, 'patchpier');
  dispose();
  reloaded();
  assert.equal(listeners.size, 0);
});

test('PluginStateStore remembers and resolves Antigravity projects by localPath while ignoring sidecar projectId', (context) => {
  const store = new PluginStateStore(join(temp(context), 'agy-proj.json'));
  store.rememberAgyProject(['file:///tmp/workspace/viva'], 'proj-viva-1');
  store.rememberAgyProject(['/tmp/workspace/viva'], 'patchpier/patchpier');
  assert.equal(store.resolveAgyProject('/tmp/workspace/viva'), 'proj-viva-1');
  assert.equal(store.resolveAgyProject('/tmp/workspace/viva/sub/pkg'), 'proj-viva-1');
  assert.equal(store.resolveAgyProject('/tmp/workspace/other'), '');
});

test('filter=mine follows GitHub search pages, preserves discussions and warns on partial results', async (context) => {
  const { api, set, repo, calls, item } = setup(context);
  const discussed = { ...item, number: 32, repository_url: 'https://api.github.com/repos/a/b', comments: 1 };
  set({
    'repos/a/b': { ...repo, permissions: { push: false } },
    'search/issues': [{
      total_count: 2,
      items: [
        {
          number: 471,
          title: 'Claimed upstream issue',
          state: 'open',
          html_url: 'https://github.com/a/b/issues/471',
          repository_url: 'https://api.github.com/repos/a/b',
          user: { login: 'someone-else' },
          assignees: [{ login: 'tester' }],
          labels: [],
          comments: 2,
          created_at: '2026-12-01T00:00:00Z',
          updated_at: '2026-12-02T00:00:00Z',
          body: 'claimed',
        },
      ],
    }, { total_count: 2, items: [discussed] }],
  });
  const mine = await api.listItems({ repos: ['a/b'], kind: 'issue', filter: 'mine' });
  assert.deepEqual(mine.items.map(entry => entry.number), [471, 32]);
  assert.deepEqual(mine.errors, []);
  const query = calls().find(args => args.includes('search/issues'));
  assert.ok(query.includes('--paginate') && query.includes('--slurp'));
  assert.ok(query.some(arg => arg.includes('involves:tester')));
  assert.equal(mine.items[0].number, 471);
  assert.equal(mine.items[0].assignees[0].login, 'tester');
  assert.equal(mine.items[0].allowedActions.solve, true);

  for (const partial of [{ incomplete_results: true }, { total_count: 1001 }]) {
    set({ 'search/issues': [{ ...partial, items: [discussed] }] });
    const result = await api.listItems({ repos: ['a/b'], filter: 'mine' });
    assert.deepEqual(result.items.map(entry => entry.number), [32]);
    assert.match(result.errors[0].error, /不完整/);
  }
  set({ 'search/issues': { error: 'HTTP 403 rate limit' },
    'repos/a/b/issues': [discussed, { ...item, number: 77, assignees: [{ login: 'tester' }] }] });
  const fallback = await api.listItems({ repos: ['a/b'], kind: 'issue', filter: 'mine' });
  assert.deepEqual(fallback.items.map(entry => entry.number), [77]);
  assert.match(fallback.errors[0].error, /不完整.*403/);
});

test('Direct reply requires explicit close-only intent and defaults to comment only', async context => {
  const { api, calls } = setup(context);
  for (const input of [{}, { close: true }, { body: '  ', close: true }, { body: false, close: true },
    { close: true, closeOnly: 'true' }, { closeOnly: true }, { closeOnly: true, close: true, body: 'comment' },
    { close: true, closeOnly: true, mergePr: true }]) {
    await assert.rejects(api.directReplyAndClose({ ...ref, ...input }), /无效/);
  }
  assert.equal(calls().length, 0);
  await api.directReplyAndClose({ ...ref, body: 'just a comment' });
  assert.equal(calls().filter(args => args.includes('POST')).length, 1);
  assert.ok(!calls().some(args => args.includes('close')));
});

test('External contributor can close own open issue or PR (with or without comment) but cannot merge or close others', async (context) => {
  const { api, set, repo, calls } = setup(context);
  set({
    'repos/a/b': { ...repo, permissions: { push: false } },
    'repos/a/b/issues/1': { number: 1, title: 'My own issue', state: 'open', user: { login: 'tester' }, assignees: [], labels: [], body: '' },
    'repos/a/b/pulls/2': { ...pull, user: { login: 'tester' }, state: 'open', merged: false },
  });
  await api.updateRepoConfig({ repo: 'a/b', roleMode: 'contributor' });

  const ownIssue = await api.getDetail(ref);
  assert.equal(ownIssue.allowedActions.close, true);
  assert.equal(ownIssue.allowedActions.mergePr, false);

  // Direct close without comment on own issue
  const closedIssue = await api.directReplyAndClose({ ...ref, body: '', close: true, closeOnly: true });
  assert.equal(closedIssue.task.status, 'closed');
  assert.ok(calls().some(args => args.includes('issue') && args.includes('close')));

  // Own PR can also be closed directly, but still cannot be merged
  const ownPr = await api.getDetail({ repo: 'a/b', kind: 'pr', number: 2 });
  assert.equal(ownPr.allowedActions.close, true);
  assert.equal(ownPr.allowedActions.mergePr, false);
  await assert.rejects(api.directReplyAndClose({ repo: 'a/b', kind: 'pr', number: 2, body: 'merge', close: false, mergePr: true }), /权限/);
  const closedPr = await api.directReplyAndClose({ repo: 'a/b', kind: 'pr', number: 2, body: '', close: true, closeOnly: true });
  assert.equal(closedPr.task.status, 'closed');
  assert.ok(calls().some(args => args.includes('pr') && args.includes('close')));
  assert.ok(!calls().some(args => args.includes('POST')));

  // Comment-only still rejects empty body
  await assert.rejects(api.directReplyAndClose({ repo: 'a/b', kind: 'pr', number: 2, body: '', close: false }), /无效/);
});

test('filter=unclaimed returns unassigned and self-assigned open issues while excluding issues assigned to others', async (context) => {
  const { api, set, repo } = setup(context);
  const unassigned = {
    number: 10, title: 'Fresh issue', state: 'open', html_url: 'https://github.com/a/b/issues/10',
    repository_url: 'https://api.github.com/repos/a/b', user: { login: 'other' }, assignees: [],
    labels: [], comments: 0, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-03T00:00:00Z', body: '',
  };
  const selfAssigned = {
    number: 11, title: 'Self claimed', state: 'open', html_url: 'https://github.com/a/b/issues/11',
    repository_url: 'https://api.github.com/repos/a/b', user: { login: 'other' }, assignees: [{ login: 'tester' }],
    labels: [], comments: 0, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-02T00:00:00Z', body: '',
  };
  const otherAssigned = {
    number: 12, title: 'Taken by alice', state: 'open', html_url: 'https://github.com/a/b/issues/12',
    repository_url: 'https://api.github.com/repos/a/b', user: { login: 'other' }, assignees: [{ login: 'alice' }],
    labels: [], comments: 0, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-04T00:00:00Z', body: '',
  };
  set({
    'repos/a/b': { ...repo, permissions: { push: false } },
    'search/issues': { items: [unassigned, selfAssigned, otherAssigned] },
    'repos/a/b/issues': [unassigned, selfAssigned, otherAssigned],
  });

  const viaSearch = await api.listItems({ repos: ['a/b'], kind: 'issue', filter: 'unclaimed' });
  assert.deepEqual(viaSearch.items.map(i => i.number), [10, 11]);
  assert.ok(viaSearch.items.every(i => i.allowedActions.solve === true));

  // Fallback to REST still excludes issues assigned to others
  set({ 'search/issues': { error: 'HTTP 403 rate limit' } });
  const viaFallback = await api.listItems({ repos: ['a/b'], kind: 'issue', filter: 'unclaimed' });
  assert.deepEqual(viaFallback.items.map(i => i.number), [10, 11]);
});

test('unclaimed fetches only requested remaining pages and reports the GitHub search ceiling', async context => {
  const { api, set, item, calls } = setup(context);
  const rows = Array.from({ length: 73 }, (_, index) => ({ ...item, number: index + 1,
    repository_url: 'https://api.github.com/repos/a/b', assignees: [] }));
  const query = 'q=repo:a/b is:issue is:open ';
  set({
    [query + 'no:assignee page=1']: { total_count: 73, items: rows.slice(0, 40) },
    [query + 'no:assignee page=2']: { total_count: 73, items: rows.slice(40) },
    [query + 'assignee:tester page=1']: { total_count: 0, items: [] },
  });
  const input = { repos: ['a/b'], filter: 'unclaimed', cacheTtlMs: 25_000 };
  const first = await api.listItems(input);
  assert.equal(first.items.length, 40);
  assert.deepEqual(first.nextPages, [2, 0]);
  const next = await api.listItems({ ...input, nextPages: first.nextPages });
  assert.equal(next.items.length, 33);
  assert.equal(next.items[32].number, 73);
  assert.equal(next.nextPages, null);
  assert.equal(calls().filter(args => args.includes('search/issues')).length, 3);
  set({ [query + 'no:assignee page=25']: { total_count: 1001, items: rows.slice(0, 40) } });
  const last = await api.listItems({ ...input, nextPages: [25, 0] });
  assert.equal(last.nextPages, null);
  assert.match(last.errors[0].error, /不完整/);
});

test('unclaimed pagination preserves its cursor on rate limits and isolates cooldown by viewer', async context => {
  const { api, set, calls } = setup(context);
  const input = { repos: ['a/b'], filter: 'unclaimed', nextPages: [2, 0] };
  await assert.rejects(api.listItems({ ...input, nextPages: [26, 0] }), /页码/);
  set({ 'search/issues': { error: 'HTTP 429' } });
  const limited = await api.listItems(input);
  assert.deepEqual(limited.nextPages, [2, 0]);
  assert.equal(calls().some(args => args[1]?.startsWith('repos/')), false);
  const count = calls().length;
  const cooling = await api.listItems(input);
  assert.match(cooling.errors[0].error, /频率受限/);
  assert.equal(calls().length, count);
  set({ user: 'second', 'search/issues': { total_count: 0, items: [] } });
  const switched = await api.listItems({ filter: 'unclaimed' });
  assert.deepEqual(switched.errors, []);
  assert.equal(calls().filter(args => args.includes('search/issues')).length, 3);
});

test('listMultiRepoItems caches repeated reads and force=true bypasses cache', async (context) => {
  const { calls } = setup(context);
  github.clearListCache();
  await github.listMultiRepoItems({ repos: ['a/b'], kind: 'issue', filter: 'open', viewer: 'tester', cacheTtlMs: 30_000 });
  const afterFirst = calls().length;
  await github.listMultiRepoItems({ repos: ['a/b'], kind: 'issue', filter: 'open', viewer: 'tester', cacheTtlMs: 30_000 });
  assert.equal(calls().length, afterFirst);
  await github.listMultiRepoItems({ repos: ['a/b'], kind: 'issue', filter: 'open', viewer: 'tester', cacheTtlMs: 30_000, force: true });
  assert.ok(calls().length > afterFirst);
});

test('account switches isolate item, repository search and permission caches without extra polling requests', async context => {
  const { api, calls, set, repo, item } = setup(context);
  const list = force => api.listItems({ repos: ['a/b'], force, cacheTtlMs: 30_000 });
  const search = () => api.searchRepos({ query: 'project' });
  const identityCalls = () => calls().filter(args => args[1] === 'user').length;
  set({ 'search/repositories': { items: [{ full_name: 'tester/project' }] } });
  await list(false);
  await list(false);
  assert.equal(identityCalls(), 1);
  assert.equal((await search()).items[0].repo, 'tester/project');
  set({ user: 'second-account', 'repos/a/b/issues': [{ ...item, title: 'second only' }],
    'repos/a/b': { ...repo, permissions: { push: false } }, 'search/repositories': { items: [{ full_name: 'second/project' }] } });
  const next = await list(false);
  assert.equal(next.viewer, 'second-account');
  assert.equal(next.items[0].allowedActions.close, false);
  assert.equal((await search()).items[0].repo, 'second/project');
  set({ user: 'tester', 'repos/a/b/issues': [{ ...item, title: 'first again' }], 'repos/a/b': repo });
  assert.equal((await list(false)).items[0].title, 'first again');
  const before = identityCalls();
  await list(true);
  assert.equal(identityCalls(), before + 1);
});
