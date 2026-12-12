import { mountPanel } from './panel.mjs';

function start() {
  const root = document.querySelector('main');
  if (!root) return;
  const sidecar = window.sidecar;
  const host = {
    paths: () => sidecar?.getWorkspaceUris?.(),
    open: id => sidecar?.ui?.toggleConversation?.(id),
    async api(path, payload) {
      if (['/bootstrap', '/solve', '/verify', '/push-reply'].includes(path)) {
        try {
          const uris = await sidecar?.getWorkspaceUris?.();
          if (Array.isArray(uris) && uris.length) payload.currentWorkspacePaths = uris;
        } catch {}
        if (sidecar?.conversationId && sidecar.agent?.getConversationMetadata) {
          try {
            const { response } = await sidecar.agent.getConversationMetadata(sidecar.conversationId);
            const meta = response?.conversationMetadata?.metadata || response?.conversation_metadata?.metadata;
            const pid = meta?.projectId || meta?.project_id || '';
            if (pid && !/^github-issues\/github_issues$/i.test(pid)) {
              payload.currentProjectId = pid;
              if (path === '/push-reply') payload.projectId = pid;
            }
          } catch {}
        }
      }
      const response = await (sidecar?.fetch || fetch)('/api' + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const raw = await response.text();
      let data;
      try { data = raw ? JSON.parse(raw) : {}; } catch {
        const hint = response.status === 404 ? '（后台插件进程尚未重载新路由，请在「插件」页重新开关一次插件）' : '';
        throw new Error(`HTTP ${response.status}: ${raw.slice(0, 80) || response.statusText}${hint}`);
      }
      if (!response.ok || data.error) throw new Error(data.error || response.statusText);
      return data;
    },
  };
  let dispose = mountPanel(root, host);
  sidecar?.onWorkspaceChange?.(() => {
    dispose();
    dispose = mountPanel(root, host);
  });
}

window.addEventListener('error', (event) => {
  const root = document.querySelector('main');
  if (root && !root.textContent.trim()) {
    root.textContent = `PatchPier 加载失败：${event.message || '未知脚本错误'}`;
  }
});

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', start, { once: true });
} else {
  start();
}
