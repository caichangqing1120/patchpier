import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Response, SidecarApp } from 'sidecar_sdk';
import { createGithubIssuesApi } from './core.bundle.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const WEB_DIR = join(__dirname, 'web');

const LS_ADDR = process.env.ANTIGRAVITY_LS_ADDRESS || 'localhost:5387';
const CSRF_TOKEN = process.env.ANTIGRAVITY_CSRF_TOKEN || '';

async function callConversationService(method, body) {
  const res = await fetch(`http://${LS_ADDR}/product.v1.ConversationService/${method}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Connect-Protocol-Version': '1',
      'x-antigravity-csrf-token': CSRF_TOKEN,
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`ConversationService.${method} failed (${res.status}): ${text.slice(0, 240)}`);
  }
  return text ? JSON.parse(text) : {};
}

const sidecar = new SidecarApp();

const hostHooks = {
  async resolveSessionStates(tasks) {
    const out = {};
    const ids = [...new Set(tasks.map((t) => t.sessionId).filter(Boolean))];
    await Promise.all(
      ids.map(async (id) => {
        try {
          const conv = await callConversationService('GetConversation', { conversationId: id });
          const runState = conv?.state?.runState || conv?.conversation?.state?.runState || '';
          out[id] = {
            exists: true,
            running: runState === 'RUN_STATE_RUNNING' || runState === 'RUN_STATE_CANCELLING',
            runState,
          };
        } catch {
          out[id] = { exists: false, running: false };
        }
      })
    );
    return out;
  },

  async startSolveSession({ title, prompt, projectId, repo, kind, number }) {
    const resolvedProjectId = projectId || sidecar.config?.projectId || '';
    try {
      const payload = {
        title,
        tags: ['github-issue', `${repo}#${number}`, kind],
        prompt: [{ text: prompt }],
      };
      if (resolvedProjectId) {
        payload.projectId = resolvedProjectId;
      }
      const res = await callConversationService('CreateConversation', payload);
      const id = res?.conversation?.id || res?.id || '';
      if (id) {
        return { sessionId: id };
      }
    } catch (err) {
      console.error('[github-issues] CreateConversation fallback to agentapi:', err.message);
    }

    const fallback = sidecar.startConversation(prompt, { projectId: resolvedProjectId });
    const id = fallback?.conversationId || fallback?.id || fallback?.response?.conversationId || '';
    if (!id) {
      throw new Error('无法创建解决会话，请确认 Antigravity Language Server 正在运行。');
    }
    return { sessionId: id };
  },

  async sendSessionMessage({ sessionId, message, projectId }) {
    const resolvedProjectId = projectId || sidecar.config?.projectId || '';
    sidecar.sendMessage(sessionId, message, { projectId: resolvedProjectId });
    return { ok: true };
  },
};

const api = createGithubIssuesApi({ platform: 'agy', hostHooks });

function loadIndexHtml() {
  let html = readFileSync(join(WEB_DIR, 'index.html'), 'utf8');
  if (!html.includes('/preload.js')) {
    html = html.replace('</head>', '  <script src="/preload.js"></script>\n</head>');
  }
  return html;
}

sidecar.page('/', () => {
  return new Response(loadIndexHtml(), {
    contentType: 'text/html; charset=utf-8',
    headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' },
  });
});

sidecar.api('/styles.css', () => {
  return new Response(readFileSync(join(WEB_DIR, 'styles.css'), 'utf8'), {
    contentType: 'text/css; charset=utf-8',
    headers: { 'Cache-Control': 'no-store' },
  });
}, 'GET');

sidecar.api('/app.js', () => {
  return new Response(readFileSync(join(WEB_DIR, 'app.js'), 'utf8'), {
    contentType: 'application/javascript; charset=utf-8',
    headers: { 'Cache-Control': 'no-store' },
  });
}, 'GET');

sidecar.api('/api/bootstrap', (data) => api.getBootstrap(data), 'POST');
sidecar.api('/api/items', (data) => api.listItems(data), 'POST');
sidecar.api('/api/detail', (data) => api.getDetail(data), 'POST');
sidecar.api('/api/repos/add', (data) => api.addRepo(data), 'POST');
sidecar.api('/api/repos/remove', (data) => api.removeRepo(data), 'POST');
sidecar.api('/api/repos/select', (data) => api.selectRepo(data), 'POST');
sidecar.api('/api/repos/select-multi', (data) => api.selectRepos(data), 'POST');
sidecar.api('/api/repos/account', (data) => api.listAccountRepos(data), 'POST');
sidecar.api('/api/repos/config', (data) => api.updateRepoConfig(data), 'POST');
sidecar.api('/api/solve', (data) => api.startSolve(data), 'POST');
sidecar.api('/api/verify', (data) => api.startVerify(data), 'POST');
sidecar.api('/api/push-reply', (data) => api.triggerPushReply(data), 'POST');
sidecar.api('/api/direct-reply', (data) => api.directReplyAndClose(data), 'POST');
sidecar.api('/api/reopen', (data) => api.reopen(data), 'POST');
sidecar.api('/api/draft', (data) => api.buildDraft(data), 'POST');
sidecar.api('/api/tasks/record', (data) => api.recordTask(data), 'POST');
sidecar.api('/api/tasks/cancel', (data) => api.cancelTask(data), 'POST');

sidecar.run().catch((err) => {
  console.error('[github-issues] failed to start sidecar:', err);
  process.exit(1);
});
