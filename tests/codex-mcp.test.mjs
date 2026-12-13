import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { fixture } from './fixture.mjs';

const root = resolve('plugins/codex');
const json = file => JSON.parse(readFileSync(join(root, file), 'utf8'));
const uri = 'ui://patchpier/panel.html';

for (const legacy of [false, true]) test(`C0 ${legacy ? 'compatibility' : 'root'} stdio outside plugin, App visibility and callback isolation`, { timeout: 20000 }, async context => {
  const mock = fixture(context);
  const plugin = json(legacy ? '.codex-plugin/plugin.json' : 'plugin.json');
  const { mcpServers } = json(legacy ? '.mcp.json' : 'mcp.json');
  assert.equal(plugin.name, 'patchpier');
  if (!legacy) {
    assert.equal(plugin.extensions?.['com.openai']?.interface?.displayName, 'PatchPier');
    assert.equal(plugin.extensions?.['com.openai.interface'], undefined);
  }
  assert.deepEqual(Object.keys(mcpServers), [plugin.name]);
  const server = mcpServers.patchpier;
  assert.equal(server.type, 'stdio');
  assert.equal(server.cwd, '.');
  assert.deepEqual(mcpServers, json(legacy ? 'mcp.json' : '.mcp.json').mcpServers);
  assert.ok(!JSON.stringify(server).includes('${PLUGIN_ROOT}'));
  const child = spawn(server.command, server.args, {
    cwd: resolve(root, server.cwd), env: { ...process.env, ...mock.env }, stdio: 'pipe',
  });
  const exit = once(child, 'exit');
  context.after(async () => {
    child.stdin.end();
    if (child.exitCode === null) child.kill();
    await exit;
  });
  let stderr = '';
  child.stderr.on('data', chunk => { stderr += chunk; });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  let id = 0;
  async function rpc(method, params) {
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) + '\n');
    const line = await lines.next();
    assert.ok(!line.done, stderr);
    const message = JSON.parse(line.value);
    assert.equal(message.jsonrpc, '2.0');
    assert.equal(message.id, id);
    assert.equal(message.error, undefined, JSON.stringify(message.error));
    return message.result;
  }
  const call = (name, args = {}) => rpc('tools/call', { name, arguments: args });
  const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'mock', version: '1' } });
  assert.equal(init.serverInfo.name, plugin.name);
  child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  const { tools } = await rpc('tools/list', {});
  const visible = tools.filter(tool => !tool._meta?.ui?.visibility);
  assert.deepEqual(visible.map(tool => tool.name).sort(), ['open_patchpier_panel', 'patchpier_fetch_item_context', 'patchpier_report_stage_done']);
  const open = visible.find(tool => tool.name === 'open_patchpier_panel');
  assert.equal(open._meta.ui.resourceUri, uri);
  assert.deepEqual(open._meta['openai/ui'].entrypoints, [{ type: 'global' }, { type: 'thread' }]);
  assert.deepEqual(open._meta['com.google.antigravity/ui'].entrypoints, [{ type: 'aux_pane' }, { type: 'global' }]);
  for (const tool of tools.filter(tool => !visible.includes(tool))) assert.deepEqual(tool._meta.ui.visibility, ['app']);
  assert.ok(!(await call(open.name)).isError);
  assert.deepEqual((await rpc('resources/templates/list', {})).resourceTemplates, []);
  const [html] = (await rpc('resources/read', { uri })).contents;
  assert.equal(html.mimeType, 'text/html;profile=mcp-app');
  assert.equal(html._meta['openai/ui'].preferredDisplayMode, 'fullscreen');
  assert.match(html.text, /PatchPier/);
  assert.doesNotMatch(html.text, /<script[^>]*\bsrc=|<link[^>]*href=/i);
  assert.equal((await call('patchpier_styles_list')).structuredContent.defaultReplyStyleId, 'motty');
  const ref = { repo: 'a/b', kind: 'issue', number: 1 };
  await call('patchpier_repos_config', { ...ref, roleMode: 'contributor' });
  assert.ok((await call('patchpier_direct_reply', { ...ref, body: 'message', close: true })).isError);
  const prepared = await call('patchpier_verify', ref);
  const { taskId, runId } = prepared.structuredContent.task;
  const result = { ...ref, taskId, runId, outcome: 'succeeded', operation: 'verify' };
  for (const patch of [{ operation: 'push' }, { runId: 'stale' }, { number: 2 }, { stage: 'closed' }]) {
    assert.ok((await call('patchpier_report_stage_done', { ...result, ...patch })).isError);
  }
  for (let count = 0; count < 2; count++) assert.equal((await call('patchpier_report_stage_done', { ...result, sessionId: 'spoofed-by-model' })).structuredContent.task.status, 'review');
  const ack = await call('patchpier_tasks_dispatch_ack', { taskId, runId, sessionId: 'thread', delivered: true });
  assert.equal(ack.structuredContent.task.status, 'review');
  assert.equal(ack.structuredContent.task.sessionId, 'thread');
  assert.ok((await call('patchpier_push_reply', { ...ref, taskId, runId })).isError);
  assert.ok(mock.calls().every(args => !args.includes('POST') && args[0] === 'api'));
  child.stdin.end();
  assert.equal((await exit)[0], 0, stderr);
  assert.equal((await lines.next()).done, true);
});

for (const [label, capabilities, target, delivered] of [
  ['extensions', { extensions: { 'openai/message': {} } }, 'new', true],
  ['experimental', { experimental: { 'openai/message': {} } }, 'active', true],
  ['standard', { message: { text: {} } }, 'active', true],
  ['absent', {}, 'new', false],
  ['rejected', { message: { text: true } }, 'new', false],
]) test(`C0-UI host messaging: ${label}`, async () => {
  const { sendPrompt } = await import('../plugins/codex/src/ui/message.js');
  const copies = [];
  const messages = [];
  const app = { getHostCapabilities: () => capabilities, async sendMessage(payload) {
    messages.push(payload);
    return { isError: label === 'rejected', _meta: { 'openai/message': { threadId: 'thr-1' } } };
  } };
  const result = await sendPrompt(app, 'full prompt', target, text => copies.push(text));
  assert.equal(result.delivered, delivered);
  if (delivered) {
    assert.equal(messages[0].target, undefined);
    assert.equal(result.sessionId, 'thr-1');
    if (label === 'extensions' || label === 'experimental') {
      assert.equal(messages[0]._meta?.['openai/message']?.target, target);
    } else {
      assert.equal(messages[0]._meta, undefined);
    }
  } else {
    assert.deepEqual(copies, ['full prompt']);
    assert.match(result.error, /尚未发送/);
  }
});
