import { createGithubIssuesApi } from '../../core/index.mjs';

export const name = 'github-issues';
export const inject = ['webServer'];

const API_PREFIX = '/github-issues/api';
const MAX_BODY_BYTES = 2 * 1024 * 1024;

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        req.destroy();
        reject(new Error('Request body too large'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw.trim() ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON request body'));
      }
    });
    req.on('error', reject);
  });
}

export function apply(ctx) {
  const api = createGithubIssuesApi({ platform: 'dsh' });

  const routes = {
    '/bootstrap': (data) => api.getBootstrap(data),
    '/items': (data) => api.listItems(data),
    '/detail': (data) => api.getDetail(data),
    '/repos/add': (data) => api.addRepo(data),
    '/repos/remove': (data) => api.removeRepo(data),
    '/repos/select': (data) => api.selectRepo(data),
    '/repos/select-multi': (data) => api.selectRepos(data),
    '/repos/account': (data) => api.listAccountRepos(data),
    '/repos/config': (data) => api.updateRepoConfig(data),
    '/solve': (data) => api.startSolve(data),
    '/verify': (data) => api.startVerify(data),
    '/push-reply': (data) => api.triggerPushReply(data),
    '/direct-reply': (data) => api.directReplyAndClose(data),
    '/reopen': (data) => api.reopen(data),
    '/draft': (data) => api.buildDraft(data),
    '/tasks/record': (data) => api.recordTask(data),
    '/tasks/cancel': (data) => api.cancelTask(data),
  };

  ctx.effect(() =>
    ctx.webServer.register({
      kind: 'prefix',
      path: API_PREFIX,
      handler: async (req, res) => {
        try {
          if ((req.method || 'GET').toUpperCase() !== 'POST') {
            sendJson(res, 405, { error: 'Method Not Allowed' });
            return;
          }
          const guard = req.headers?.['x-github-issues-ui'];
          if (guard !== '1') {
            sendJson(res, 403, { error: 'Missing x-github-issues-ui header' });
            return;
          }
          const urlPath = new URL(req.url || '/', 'http://127.0.0.1').pathname;
          const subpath = urlPath.startsWith(API_PREFIX) ? urlPath.slice(API_PREFIX.length) : urlPath;
          const handler = routes[subpath];
          if (!handler) {
            sendJson(res, 404, { error: `Unknown route: ${subpath}` });
            return;
          }
          const body = await readJsonBody(req);
          const result = await handler(body);
          sendJson(res, 200, result);
        } catch (err) {
          ctx.logger?.warn?.('[github-issues] API error:', err?.message || err);
          sendJson(res, 400, { error: err?.message || 'Internal error' });
        }
      },
    })
  );
}
