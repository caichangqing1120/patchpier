import { readFileSync } from 'node:fs';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema, ListResourcesRequestSchema, ListResourceTemplatesRequestSchema, ReadResourceRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { createPatchPierApi, routes } from '../../../packages/core/index.mjs';

const api = createPatchPierApi({ platform: 'codex' });
const uri = 'ui://patchpier/panel.html';
const mimeType = 'text/html;profile=mcp-app';
const server = new Server({ name: 'patchpier', version: '1.0.0' }, { capabilities: { tools: {}, resources: {} } });
const resource = { name: 'PatchPier', uri, mimeType };
const ref = { repo: { type: 'string' }, kind: { enum: ['issue', 'pr'] }, number: { type: 'integer', minimum: 1 } };
const text = { type: 'string' };
const tools = [
  { name: 'open_patchpier_panel', description: 'Open PatchPier. From issue to shipped.', inputSchema: { type: 'object', properties: {} },
    _meta: { ui: { resourceUri: uri }, 'openai/ui': { entrypoints: [{ type: 'global' }, { type: 'thread' }] },
      'com.google.antigravity/ui': { entrypoints: [{ type: 'aux_pane' }, { type: 'global' }] } } },
  { name: 'patchpier_fetch_item_context', description: 'Read a GitHub item and discussion.', annotations: { readOnlyHint: true },
    inputSchema: { type: 'object', properties: ref, required: Object.keys(ref) } },
  { name: 'patchpier_report_stage_done', description: 'Report the outcome of an existing PatchPier run. Does not authorize actions.',
    inputSchema: { type: 'object', properties: { ...ref, taskId: text, runId: text, operation: { enum: ['solve', 'verify', 'push'] },
      outcome: { enum: ['succeeded', 'failed', 'unknown', 'cancelled'] }, stage: { enum: ['review', 'closed', 'pr_submitted'] }, prUrl: text, error: text },
      required: [...Object.keys(ref), 'taskId', 'runId', 'operation', 'outcome'] } },
];
const handlers = new Map([
  ['open_patchpier_panel', () => ({ title: 'PatchPier' })],
  ['patchpier_fetch_item_context', async ({ repo, number, kind }) => {
    const { detail, allowedActions } = await api.getDetail({ repo, number, kind });
    return { detail, allowedActions };
  }],
  ['patchpier_report_stage_done', ({ sessionId: _ignored, ...safeArgs } = {}) => api.reportStageResult(safeArgs)],
]);
for (const [path, method] of Object.entries(routes)) {
  const name = 'patchpier' + path.replace(/[/-]/g, '_');
  tools.push({ name, description: `PatchPier ${path}`, inputSchema: { type: 'object', additionalProperties: true }, _meta: { ui: { visibility: ['app'] } } });
  handlers.set(name, api[method]);
}
server.setRequestHandler(ListResourcesRequestSchema, () => ({ resources: [resource] }));
server.setRequestHandler(ListResourceTemplatesRequestSchema, () => ({ resourceTemplates: [] }));
server.setRequestHandler(ReadResourceRequestSchema, ({ params }) => {
  if (params.uri !== uri) throw new Error('Unknown resource');
  return { contents: [{ uri, mimeType, text: readFileSync(new URL('./panel.html', import.meta.url), 'utf8'),
    _meta: { 'openai/ui': { availableDisplayModes: ['inline', 'fullscreen'], preferredDisplayMode: 'fullscreen' } } }] };
});
server.setRequestHandler(ListToolsRequestSchema, () => ({ tools }));
server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
  try {
    const handler = handlers.get(params.name);
    if (!handler) throw new Error('Unknown tool');
    const result = await handler(params.arguments || {});
    return { content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error.message }] };
  }
});
await server.connect(new StdioServerTransport());
