import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Response, SidecarApp } from 'sidecar_sdk';
import { createGithubIssuesApi, routes } from './core.bundle.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const WEB_DIR = join(__dirname, 'web');

const LS_ADDR = process.env.ANTIGRAVITY_LS_ADDRESS || 'localhost:5387';
const CSRF_TOKEN = process.env.ANTIGRAVITY_CSRF_TOKEN || '';

function normPath(raw) {
  let v = String(raw || '').trim();
  if (!v) return '';
  if (v.startsWith('file://')) {
    try { v = fileURLToPath(v); } catch { return ''; }
  }
  return resolve(v).replace(/\/+$/, '') || '/';
}

function isRealProjectId(id) {
  const s = String(id || '').trim();
  return !!s && !/^github-issues\/github_issues$/i.test(s);
}

function pathMatchesWorkspaces(localPath, workspacePaths = []) {
  const target = normPath(localPath);
  if (!target) return false;
  return (Array.isArray(workspacePaths) ? workspacePaths : []).some((w) => {
    const root = normPath(w);
    return !!root && (target === root || target.startsWith(root + '/'));
  });
}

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
    const error = new Error(`ConversationService.${method} failed (${res.status}): ${text.slice(0, 240)}`);
    error.status = res.status;
    throw error;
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
          const state = ['RUN_STATE_RUNNING', 'RUN_STATE_CANCELLING'].includes(runState) ? 'running'
            : ['RUN_STATE_STOPPED', 'RUN_STATE_IDLE', 'RUN_STATE_COMPLETED'].includes(runState) ? 'stopped' : 'error';
          out[id] = { state, runState };
        } catch (error) {
          out[id] = { state: error.status === 404 ? 'missing' : 'error', error: error.message };
        }
      })
    );
    return out;
  },

  async startSolveSession({ title, prompt, projectId, cwd, currentProjectId, currentWorkspacePaths, repo, kind, number }) {
    let resolvedProjectId = '';
    if (isRealProjectId(projectId)) {
      resolvedProjectId = String(projectId).trim();
    } else if (cwd) {
      const remembered = api.store.resolveAgyProject(cwd);
      if (remembered) {
        resolvedProjectId = remembered;
      } else if (isRealProjectId(currentProjectId) && pathMatchesWorkspaces(cwd, currentWorkspacePaths)) {
        resolvedProjectId = String(currentProjectId).trim();
        api.store.rememberAgyProject([cwd], resolvedProjectId);
      }
    } else if (isRealProjectId(currentProjectId)) {
      resolvedProjectId = String(currentProjectId).trim();
    } else if (isRealProjectId(sidecar.config?.projectId)) {
      resolvedProjectId = String(sidecar.config.projectId).trim();
    }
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
      throw new Error('会话创建结果未知，请在宿主中核查');
    } catch (err) {
      if (![404, 501].includes(err.status)) throw err;
    }

    const fallback = await sidecar.startConversation(prompt, { projectId: resolvedProjectId });
    const id = fallback?.conversationId || fallback?.id || fallback?.response?.conversationId || '';
    if (!id) {
      throw new Error('无法创建解决会话，请确认 Antigravity Language Server 正在运行。');
    }
    return { sessionId: id };
  },

  async sendSessionMessage({ sessionId, message, projectId, cwd }) {
    let resolvedProjectId = isRealProjectId(projectId) ? String(projectId).trim() : '';
    if (!resolvedProjectId && cwd) resolvedProjectId = api.store.resolveAgyProject(cwd);
    if (!resolvedProjectId) {
      try {
        const conv = await callConversationService('GetConversation', { conversationId: sessionId });
        const pid = conv?.metadata?.projectId || conv?.conversation?.metadata?.projectId || '';
        if (isRealProjectId(pid)) resolvedProjectId = pid;
      } catch {}
    }
    const result = await sidecar.sendMessage(sessionId, message, { projectId: resolvedProjectId || undefined });
    if (result?.ok === false) throw new Error(result.error?.message || '消息投递失败');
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

for (const [path, method] of Object.entries(routes)) sidecar.api(`/api${path}`, data => api[method](data), 'POST');

sidecar.run().catch((err) => {
  console.error('[github-issues] failed to start sidecar:', err);
  process.exit(1);
});
