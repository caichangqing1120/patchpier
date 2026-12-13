import React, { useEffect, useRef } from 'react';
import { mountPanel } from '../../agy-plugin/sidecars/github_issues/web/panel.mjs';
import styles from '../../agy-plugin/sidecars/github_issues/web/styles.css';

const TAB_ID = 'dsh-github-issues';
const TAB_KIND = 'github-issues';

async function api(path, payload) {
  const response = await fetch('/github-issues/api' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-github-issues-ui': '1' }, body: JSON.stringify(payload),
  });
  const raw = await response.text();
  let data;
  try { data = raw ? JSON.parse(raw) : {}; } catch {
    throw new Error(`HTTP ${response.status}: ${raw.slice(0, 80) || response.statusText}`);
  }
  if (!response.ok || data.error) throw new Error(data.error || response.statusText);
  return data;
}

function makeServices(ctx) {
  const bag = {};
  const listeners = new Set();
  const notify = () => {
    for (const listener of listeners) listener();
  };
  for (const name of ['sessions', 'remote', 'uiWorkspace', 'sidebarRight']) {
    ctx.inject([name], child => {
      const service = child[name];
      bag[name] = service;
      const unsubscribe = name === 'sessions' ? service.list?.subscribe?.(notify) : undefined;
      child.effect(() => () => {
        unsubscribe?.();
        if (bag[name] === service) delete bag[name];
      });
      if (name === 'sessions') notify();
    });
  }
  return {
    getService: name => bag[name],
    watchSessions(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

function createPanelComponent({ getService, watchSessions }, main) {
  return function PatchPier(props = {}) {
    const activeId = props?.sessionId;
    const container = useRef(null);
    const activeIdRef = useRef(activeId);
    activeIdRef.current = activeId;
    useEffect(() => {
      if (!container.current) return;
      const shadow = container.current.shadowRoot || container.current.attachShadow({ mode: 'open' });
      const root = document.createElement('main');
      shadow.replaceChildren(Object.assign(document.createElement('style'), { textContent: styles }), root);
      try {
        const snapshot = () => getService('sessions')?.list?.getSnapshot?.()?.byId || {};
        const open = id => getService('uiWorkspace')?.openSession?.(id);
        const watched = new Map();
        const onSessionsChanged = () => {
          for (const [runId, entry] of watched) {
            const { task, refresh, fail } = entry;
            const row = snapshot()[task.sessionId];
            if (!row) continue;
            if (row.running) entry.started = true;
            if (!entry.started || row.running !== false) continue;
            watched.delete(runId);
            api('/tasks/report-stage', { taskId: task.taskId, runId, repo: task.repo, kind: task.kind, number: task.number,
              sessionId: task.sessionId, operation: task.operation, outcome: task.operation === 'push' ? 'unknown' : 'succeeded' })
              .then(refresh).catch(fail);
          }
        };
        const dispose = mountPanel(root, {
          api, open,
          dock: main ? () => {
            const sidebar = getService('sidebarRight');
            if (!sidebar?.openTab) throw new Error('DSH 右侧栏暂不可用');
            return sidebar.openTab(TAB_KIND);
          } : undefined,
          paths: () => [snapshot()[activeIdRef.current]?.cwd].filter(Boolean),
          observe(tasks, refresh, fail) {
            for (const task of tasks) {
              if (task.historical || !task.sessionId || !['running', 'pushing'].includes(task.status)) watched.delete(task.runId);
              else if (!watched.has(task.runId)) watched.set(task.runId, { task, refresh, fail, started: snapshot()[task.sessionId]?.running });
            }
          },
          async send(prepared) {
            const sessionsSvc = getService('sessions');
            const remoteSvc = getService('remote');
            if (!sessionsSvc?.create || !remoteSvc?.session?.prompt) throw new Error('DSH 会话服务暂不可用');
            if (prepared.sessionId && !snapshot()[prepared.sessionId]) throw new Error('原会话不存在');
            const sessionId = prepared.sessionId || await sessionsSvc.create(prepared.localPath ? { cwd: prepared.localPath } : {});
            if (!sessionId) throw new Error('未确认会话');
            if (!prepared.sessionId && remoteSvc.session.rename) await remoteSvc.session.rename({ sessionId, title: prepared.title });
            open(sessionId);
            const response = await remoteSvc.session.prompt({ requestId: crypto.randomUUID(), sessionId, mode: 'queue',
              content: [{ type: 'text', text: prepared.message || prepared.prompt }], clientTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
            if (response?.ok === false) throw new Error(response.error?.message || '投递失败');
            return { delivered: true, sessionId };
          },
        });
        const unsubscribe = watchSessions(onSessionsChanged);
        return () => { unsubscribe(); dispose(); };
      } catch (err) {
        root.style.padding = '16px';
        root.style.color = '#f87171';
        root.textContent = `PatchPier 初始化失败：${err?.message || String(err)}`;
      }
    }, []);
    return <div ref={container} style={{ width: '100%', height: '100%', flex: '1 1 0%', minWidth: 0, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }} />;
  };
}

export const inject = ['slots'];

export function apply(ctx) {
  const services = makeServices(ctx);
  const icon = () => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-label="PatchPier">
      <circle cx="12" cy="5" r="2.5" />
      <line x1="12" y1="7.5" x2="12" y2="20" />
      <path d="M6 13a6 6 0 0 0 12 0" />
      <line x1="9" y1="11" x2="15" y2="11" />
    </svg>
  );
  const title = () => 'PatchPier';
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: TAB_KIND, order: 22, label: title }, icon));
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: TAB_KIND }, createPanelComponent(services, true)));
  ctx.inject(['sidebarRightTabs', 'sidebarRight'], context => {
    context.effect(() => context.sidebarRightTabs.register({ id: TAB_ID, kind: TAB_KIND, priority: 'extension', title, keepMounted: true,
      guide: [{ id: TAB_KIND, order: 25, title, description: () => 'From issue to shipped.', icon }] }));
    context.effect(() => context.slots.inject('sidebar.right.pane.tab', () =>
      context.slots.register({ name: 'sidebar.right.pane.tab', key: TAB_ID }, createPanelComponent(services, false))));
  });
}
