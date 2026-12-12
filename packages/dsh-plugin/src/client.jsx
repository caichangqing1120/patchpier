import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PANEL_CSS } from './styles.js';

const API_PREFIX = '/github-issues/api';
const TAB_ID = 'dsh-github-issues';
const TAB_KIND = 'github-issues';

const itemKey = (repo, num) => `${repo}#${Number(num)}`;

let stylesMounted = 0;
function retainStyles() {
  if (typeof document === 'undefined') return () => {};
  stylesMounted += 1;
  if (stylesMounted === 1) {
    const el = document.createElement('style');
    el.id = 'dsh-github-issues-styles';
    el.textContent = PANEL_CSS;
    document.head.appendChild(el);
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    stylesMounted -= 1;
    if (stylesMounted === 0) {
      document.getElementById('dsh-github-issues-styles')?.remove();
    }
  };
}

async function apiPost(subpath, payload = {}) {
  const res = await fetch(`${API_PREFIX}${subpath}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-github-issues-ui': '1',
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.error) {
    throw new Error(data?.error || `HTTP ${res.status}`);
  }
  return data;
}

function formatDateZh(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const diffMin = Math.floor((Date.now() - d.getTime()) / 60000);
  if (diffMin < 1) return '刚刚';
  if (diffMin < 60) return `${diffMin}分钟前`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}小时前`;
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

function stateLabel(item) {
  if (item.merged) return '已合并';
  if (item.state === 'closed') return '已关闭';
  if (item.draft) return '草稿';
  return '开启';
}

function makeUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ghip-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function GithubIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
      <path d="M16 7.5 18 9.5 21 6" />
    </svg>
  );
}

function RefreshIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12a9 9 0 1 1-2.64-6.36" />
      <polyline points="21 3 21 9 15 9" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  );
}

function GearIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

function createPanelComponent(ctx, { mode = 'main' } = {}) {
  return function GithubIssuesPanel(props) {
    useEffect(() => retainStyles(), []);

    const [repos, setRepos] = useState([]);
    const [accountRepos, setAccountRepos] = useState([]);
    const [selectedRepos, setSelectedRepos] = useState([]);
    const [pickerOpen, setPickerOpen] = useState(false);
    const [pickerFilter, setPickerFilter] = useState('');
    const [localPaths, setLocalPaths] = useState({});
    const [targetVersions, setTargetVersions] = useState({});
    const [kind, setKind] = useState('issue');
    const [filter, setFilter] = useState('open');
    const [search, setSearch] = useState('');
    const [items, setItems] = useState([]);
    const [tasks, setTasks] = useState({});
    const [loading, setLoading] = useState(false);
    const [busyKeys, setBusyKeys] = useState(() => new Set());
    const [banner, setBanner] = useState(null);

    const [showAddRepo, setShowAddRepo] = useState(false);
    const [addingRepo, setAddingRepo] = useState(false);
    const [removingRepos, setRemovingRepos] = useState(false);
    const [confirmRemove, setConfirmRemove] = useState(null);
    const [newRepoInput, setNewRepoInput] = useState('');
    const [newRepoPath, setNewRepoPath] = useState('');

    const [showConfig, setShowConfig] = useState(false);
    const [cfgRepo, setCfgRepo] = useState('');
    const [cfgPath, setCfgPath] = useState('');
    const [cfgVer, setCfgVer] = useState('');

    const [modalItem, setModalItem] = useState(null);
    const [modalVerifyNotice, setModalVerifyNotice] = useState(null);
    const [modalPreview, setModalPreview] = useState('');
    const [modalTemplate, setModalTemplate] = useState('bug');
    const [modalSha, setModalSha] = useState('');
    const [modalVer, setModalVer] = useState('');
    const [modalBody, setModalBody] = useState('');
    const [modalClose, setModalClose] = useState(false);
    const [modalMerge, setModalMerge] = useState(false);
    const [modalSubmitting, setModalSubmitting] = useState(false);

    const pickerRef = useRef(null);
    const modalCardRef = useRef(null);
    const modalDraftsRef = useRef(new Map());
    const tasksRef = useRef(tasks);
    tasksRef.current = tasks;
    const selectedReposRef = useRef(selectedRepos);
    selectedReposRef.current = selectedRepos;
    const kindRef = useRef(kind);
    kindRef.current = kind;

    useEffect(() => {
      if (!pickerOpen) return;
      const onDocClick = (e) => {
        if (pickerRef.current && !pickerRef.current.contains(e.target)) {
          setPickerOpen(false);
        }
      };
      document.addEventListener('click', onDocClick);
      return () => document.removeEventListener('click', onDocClick);
    }, [pickerOpen]);

    // Success/info notices fade on their own; errors stay until dismissed so a
    // failed push or reply is never missed.
    useEffect(() => {
      if (!banner || banner.type === 'error') return;
      const t = setTimeout(() => setBanner(null), 4500);
      return () => clearTimeout(t);
    }, [banner]);

    // Modal keyboard contract: Escape closes, Tab stays inside the dialog, and
    // focus returns to whatever opened it. Closing keeps the edited draft per
    // item, so reopening restores it instead of discarding the user's text.
    useEffect(() => {
      if (!modalItem) return;
      const key = itemKey(modalItem.repo, modalItem.number);
      const card = modalCardRef.current;
      const opener = document.activeElement;
      const focusables = () => Array.from(
        card?.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])') || []
      ).filter((el) => !el.disabled && el.offsetParent !== null);
      const first = focusables()[0];
      (first || card)?.focus?.();
      const onKeyDown = (e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          setModalItem(null);
          return;
        }
        if (e.key !== 'Tab') return;
        const items = focusables();
        if (items.length === 0) return;
        const edge = e.shiftKey ? items[0] : items[items.length - 1];
        if (document.activeElement === edge || !card?.contains(document.activeElement)) {
          e.preventDefault();
          (e.shiftKey ? items[items.length - 1] : items[0]).focus();
        }
      };
      document.addEventListener('keydown', onKeyDown, true);
      return () => {
        document.removeEventListener('keydown', onKeyDown, true);
        modalDraftsRef.current.set(key, {
          body: modalBody, close: modalClose, merge: modalMerge, template: modalTemplate,
        });
        if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
      };
    }, [modalItem]);

    const getWorkspaceCwds = useCallback(() => {
      const cwds = [];
      const snap = ctx.sessions?.list?.getSnapshot?.();
      const activeId = props?.sessionId;
      if (activeId && snap?.byId?.[activeId]?.cwd) {
        cwds.push(snap.byId[activeId].cwd);
      }
      if (snap?.ids) {
        for (const id of snap.ids) {
          const c = snap.byId?.[id]?.cwd;
          if (c && !cwds.includes(c)) cwds.push(c);
          if (cwds.length >= 5) break;
        }
      }
      return cwds;
    }, [props?.sessionId]);

    const setBusy = (key, active) => {
      setBusyKeys((prev) => {
        const next = new Set(prev);
        if (active) next.add(key);
        else next.delete(key);
        return next;
      });
    };

    const loadItems = useCallback(async (reposOverride, kindOverride, filterOverride, searchOverride, silent = false) => {
      const targetRepos = reposOverride ?? selectedReposRef.current;
      const targetKind = kindOverride ?? kindRef.current;
      if (!Array.isArray(targetRepos) || targetRepos.length === 0) {
        setItems([]);
        setTasks({});
        return;
      }
      if (!silent) setLoading(true);
      try {
        const data = await apiPost('/items', {
          repos: targetRepos,
          kind: targetKind,
          filter: filterOverride ?? filter,
          search: searchOverride ?? search,
        });
        setItems(data.items || []);
        setTasks(data.tasks || {});
        if (!silent && Array.isArray(data.errors) && data.errors.length > 0) {
          setBanner({ text: `部分仓库拉取失败：${data.errors.map((e) => `${e.repo}: ${e.error}`).join('；')}`, type: 'error' });
        }
      } catch (err) {
        if (!silent) setBanner({ text: err.message, type: 'error' });
      } finally {
        if (!silent) setLoading(false);
      }
    }, [filter, search]);

    useEffect(() => {
      let alive = true;
      (async () => {
        try {
          const data = await apiPost('/bootstrap', { workspacePaths: getWorkspaceCwds() });
          if (!alive) return;
          const sel = Array.isArray(data.selectedRepos)
            ? data.selectedRepos
            : (data.selectedRepo ? [data.selectedRepo] : []);
          setRepos(data.repos || []);
          setAccountRepos(data.accountRepos || []);
          setSelectedRepos(sel);
          setLocalPaths(data.localPaths || {});
          setTargetVersions(data.targetVersions || {});
          if (!data.auth?.ok) {
            setBanner({ text: '未检测到 GitHub CLI 登录，请在终端运行 gh auth login', type: 'error' });
          }
          if (sel.length > 0) {
            await loadItems(sel, 'issue', 'open', '', false);
          }
        } catch (err) {
          if (alive) setBanner({ text: `初始化失败：${err.message}`, type: 'error' });
        }
      })();
      return () => { alive = false; };
    }, []);

    const selectedKey = selectedRepos.join(',');
    useEffect(() => {
      if (selectedRepos.length === 0) {
        setItems([]);
        setTasks({});
        return;
      }
      const t = setTimeout(() => {
        loadItems(selectedRepos, kind, filter, search, false);
      }, search ? 200 : 0);
      return () => clearTimeout(t);
    }, [selectedKey, kind, filter, search]);

    useEffect(() => {
      const listObs = ctx.sessions?.list;
      if (!listObs?.subscribe) return;
      const syncFromSnapshot = () => {
        const snap = listObs.getSnapshot();
        const curTasks = tasksRef.current;
        const curKind = kindRef.current;
        if (!curTasks) return;

        for (const [key, task] of Object.entries(curTasks)) {
          if (!task?.sessionId) continue;
          const row = snap?.byId?.[task.sessionId];
          if (!row) continue;
          if (!row.running && task.status === 'running') {
            setTasks((prev) => ({
              ...prev,
              [key]: { ...prev[key], status: 'review' },
            }));
            apiPost('/tasks/record', {
              repo: task.repo,
              kind: curKind,
              number: Number(task.number),
              status: 'review',
            }).catch(() => {});
          } else if (row.running && task.status === 'review') {
            setTasks((prev) => ({
              ...prev,
              [key]: { ...prev[key], status: 'running' },
            }));
          } else if (!row.running && task.status === 'pushing') {
            loadItems(selectedReposRef.current, curKind, filter, search, true);
          }
        }
      };
      return listObs.subscribe(syncFromSnapshot);
    }, [filter, search, loadItems]);

    const applySelectedRepos = async (nextRepos) => {
      setSelectedRepos(nextRepos);
      await apiPost('/repos/select-multi', { repos: nextRepos }).catch(() => {});
    };

    const allAvailableRepos = (() => {
      const accMap = new Map((accountRepos || []).map((a) => [a.repo, a]));
      const out = [];
      const seen = new Set();
      for (const r of repos || []) {
        if (!seen.has(r)) {
          seen.add(r);
          const acc = accMap.get(r);
          out.push(acc ? { ...acc, source: 'account' } : { repo: r, private: false, openIssuesCount: null, source: 'custom' });
        }
      }
      for (const a of accountRepos || []) {
        if (!seen.has(a.repo)) {
          seen.add(a.repo);
          out.push({ ...a, source: 'account' });
        }
      }
      return out;
    })();

    const toggleRepo = (repo) => {
      const set = new Set(selectedRepos);
      if (set.has(repo)) set.delete(repo);
      else set.add(repo);
      const ordered = allAvailableRepos.map((x) => x.repo).filter((r) => set.has(r));
      applySelectedRepos(ordered);
    };

    const refreshAccountRepos = async () => {
      try {
        const res = await apiPost('/repos/account', { force: true });
        setAccountRepos(res.accountRepos || []);
        setBanner({ text: `已同步 ${(res.accountRepos || []).length} 个 GitHub 账号仓库`, type: 'success' });
      } catch (err) {
        setBanner({ text: `刷新仓库失败：${err.message}`, type: 'error' });
      }
    };

    const sendDshPrompt = async (sessionId, text) => {
      const remoteSession = ctx.remote?.session;
      if (!remoteSession?.prompt) {
        throw new Error('DSH session remote 不可用，请更新或重载窗口。');
      }
      const res = await remoteSession.prompt({
        requestId: makeUuid(),
        sessionId,
        mode: 'queue',
        content: [{ type: 'text', text }],
        clientTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      if (res && res.ok === false) {
        throw new Error(res.error?.message || '发送提示词失败');
      }
    };

    const openDshSession = (sessionId) => {
      if (!sessionId) return;
      if (ctx.uiWorkspace?.openSession) {
        ctx.uiWorkspace.openSession(sessionId);
      }
    };

    const handleSolve = async (item) => {
      const key = itemKey(item.repo, item.number);
      setBusy(key, true);
      try {
        if (!ctx.sessions?.create) {
          throw new Error('DSH ctx.sessions.create 不可用');
        }
        const cwds = getWorkspaceCwds();
        const prep = await apiPost('/solve', {
          repo: item.repo,
          kind: item.kind,
          number: item.number,
          workspacePath: localPaths[item.repo] || cwds[0] || '',
        });
        const targetCwd = prep.localPath || cwds[0] || undefined;
        const sessionId = await ctx.sessions.create(targetCwd ? { cwd: targetCwd } : {});
        if (ctx.remote?.session?.rename) {
          await ctx.remote.session.rename({ sessionId, title: prep.title }).catch(() => {});
        }
        const recorded = await apiPost('/tasks/record', {
          repo: item.repo,
          kind: item.kind,
          number: item.number,
          status: 'running',
          sessionId,
          title: prep.title,
          localPath: targetCwd || '',
          targetVersion: prep.targetVersion || '',
        });
        setTasks((prev) => ({ ...prev, [key]: recorded.task }));
        openDshSession(sessionId);
        await sendDshPrompt(sessionId, prep.prompt);
        setBanner({ text: `已创建 ${item.repo}#${item.number} 解决会话，Agent 正在处理中…`, type: 'success' });
      } catch (err) {
        setBanner({ text: `创建会话失败：${err.message}`, type: 'error' });
      } finally {
        setBusy(key, false);
      }
    };

    const handlePushReply = async (item) => {
      const key = itemKey(item.repo, item.number);
      setBusy(key, true);
      try {
        const res = await apiPost('/push-reply', {
          repo: item.repo,
          kind: item.kind,
          number: item.number,
        });
        setTasks((prev) => ({ ...prev, [key]: res.task }));
        openDshSession(res.sessionId);
        await sendDshPrompt(res.sessionId, res.message);
        setBanner({ text: `已向 ${item.repo}#${item.number} 会话发送 push & reply，将按 Motty 风格回复并自动关闭`, type: 'success' });
      } catch (err) {
        setBanner({ text: `发送失败：${err.message}`, type: 'error' });
      } finally {
        setBusy(key, false);
      }
    };

    const handleCancel = async (item) => {
      const key = itemKey(item.repo, item.number);
      try {
        const res = await apiPost('/tasks/cancel', {
          repo: item.repo,
          kind: item.kind,
          number: item.number,
        });
        setTasks((prev) => {
          const next = { ...prev };
          delete next[key];
          return next;
        });
        setBanner({ text: res.banner || '已取消会话', type: 'info' });
      } catch (err) {
        setBanner({ text: err.message, type: 'error' });
      }
    };

    const handleReopen = async (item) => {
      const key = itemKey(item.repo, item.number);
      setBusy(key, true);
      try {
        await apiPost('/reopen', { repo: item.repo, kind: item.kind, number: item.number });
        setBanner({ text: `已重新打开 ${item.repo}#${item.number}`, type: 'success' });
        await loadItems(selectedRepos, kind, filter, search, true);
      } catch (err) {
        setBanner({ text: err.message, type: 'error' });
      } finally {
        setBusy(key, false);
      }
    };

    const handleVerify = async (item) => {
      const key = itemKey(item.repo, item.number);
      setBusy(key, true);
      try {
        if (!ctx.sessions?.create) {
          throw new Error('DSH ctx.sessions.create 不可用');
        }
        const cwds = getWorkspaceCwds();
        const prep = await apiPost('/verify', {
          repo: item.repo,
          kind: item.kind,
          number: item.number,
          workspacePath: localPaths[item.repo] || cwds[0] || '',
        });
        const targetCwd = prep.localPath || cwds[0] || undefined;
        const sessionId = await ctx.sessions.create(targetCwd ? { cwd: targetCwd } : {});
        if (ctx.remote?.session?.rename) {
          await ctx.remote.session.rename({ sessionId, title: prep.title }).catch(() => {});
        }
        const recorded = await apiPost('/tasks/record', {
          repo: item.repo,
          kind: item.kind,
          number: item.number,
          status: 'running',
          sessionId,
          title: prep.title,
          localPath: targetCwd || '',
          targetVersion: prep.targetVersion || '',
        });
        setTasks((prev) => ({ ...prev, [key]: recorded.task }));
        openDshSession(sessionId);
        await sendDshPrompt(sessionId, prep.prompt);
        setBanner({ text: `已创建 ${item.repo}#${item.number} 只读代码核查会话，Agent 将读代码确认是否已解决…`, type: 'success' });
      } catch (err) {
        setBanner({ text: `创建核查会话失败：${err.message}`, type: 'error' });
      } finally {
        setBusy(key, false);
      }
    };

    const openReplyModal = async (item) => {
      const key = itemKey(item.repo, item.number);
      const saved = modalDraftsRef.current.get(key);
      setModalItem(item);
      setModalVerifyNotice(null);
      setModalPreview('正在加载详情…');
      setModalBody(saved?.body || '');
      setModalClose(saved?.close ?? false);
      setModalMerge(saved?.merge ?? false);
      if (saved?.template) setModalTemplate(saved.template);
      try {
        const res = await apiPost('/detail', { repo: item.repo, kind: item.kind, number: item.number });
        if (!saved?.template) setModalTemplate(res.suggestedTemplate || 'bug');
        const matched = Array.isArray(res.relatedCommits) ? res.relatedCommits : [];
        setModalSha(res.matchedSha || '');
        setModalVer(res.targetVersion || '');
        if (!saved) setModalBody(res.replyDraft || '');
        setModalPreview((res.detail?.body || '（正文为空）').slice(0, 1200));
        if (matched.length > 0) {
          setModalVerifyNotice({
            matched: true,
            text: `在本地 git log 中找到关联提交：${matched[0].sha}（${matched[0].subject}）。注意：仅凭提交信息未读代码核验，关闭前建议先点「读代码核查」。`,
          });
        } else {
          setModalVerifyNotice({
            matched: false,
            text: `未读代码核验，且本地 git log 未找到引用 #${item.number} 的提交。下方回复仅为模板草稿，切勿直接关闭；请先点「读代码核查」或「解决」让 Agent 核对代码。`,
          });
        }
      } catch (err) {
        setModalPreview(`加载详情失败：${err.message}`);
      }
    };

    const regenDraft = async (tplOverride) => {
      if (!modalItem) return;
      const tpl = tplOverride || modalTemplate;
      try {
        const res = await apiPost('/draft', {
          repo: modalItem.repo,
          kind: modalItem.kind,
          number: modalItem.number,
          template: tpl,
          shortSha: modalSha.trim(),
          nextVersion: modalVer.trim(),
        });
        setModalBody(res.draft || '');
        if (tpl === 'need-info') setModalClose(false);
      } catch (err) {
        setBanner({ text: err.message, type: 'error' });
      }
    };

    const submitDirectReply = async () => {
      if (!modalItem || !modalBody.trim()) return;
      setModalSubmitting(true);
      try {
        await apiPost('/direct-reply', {
          repo: modalItem.repo,
          kind: modalItem.kind,
          number: modalItem.number,
          body: modalBody.trim(),
          close: modalClose,
          mergePr: modalItem.kind === 'pr' && modalMerge,
        });
        const label = `${modalItem.repo}#${modalItem.number}`;
        modalDraftsRef.current.delete(itemKey(modalItem.repo, modalItem.number));
        setModalItem(null);
        setBanner({ text: `已按 Motty 风格回复 ${label}${modalClose ? ' 并关闭' : ''}`, type: 'success' });
        await loadItems(selectedRepos, kind, filter, search, true);
      } catch (err) {
        setBanner({ text: `回复失败：${err.message}`, type: 'error' });
      } finally {
        setModalSubmitting(false);
      }
    };

    const handleAddRepo = async () => {
      if (!newRepoInput.trim() || addingRepo) return;
      setAddingRepo(true);
      try {
        const res = await apiPost('/repos/add', { repo: newRepoInput.trim(), localPath: newRepoPath.trim() });
        setRepos(res.repos || []);
        setSelectedRepos(res.selectedRepos || []);
        setLocalPaths(res.localPaths || {});
        setNewRepoInput('');
        setNewRepoPath('');
        setShowAddRepo(false);
      } catch (err) {
        setBanner({ text: err.message, type: 'error' });
      } finally {
        setAddingRepo(false);
      }
    };

    const handleRemoveOneRepo = async (repo) => {
      try {
        const res = await apiPost('/repos/remove', { repo });
        setRepos(res.repos || []);
        setSelectedRepos(res.selectedRepos || []);
      } catch (err) {
        setBanner({ text: err.message, type: 'error' });
      }
    };

    const handleRemoveSelected = async () => {
      if (selectedRepos.length === 0 || removingRepos) return;
      const targets = [...selectedRepos];
      setConfirmRemove(targets);
    };

    const runRemoveSelected = async (targets) => {
      setConfirmRemove(null);
      setRemovingRepos(true);
      try {
        let lastRes = null;
        for (const r of targets) {
          lastRes = await apiPost('/repos/remove', { repo: r });
        }
        if (lastRes) {
          setRepos(lastRes.repos || []);
          setSelectedRepos(lastRes.selectedRepos || []);
        }
        setBanner({ text: `已移除 ${targets.length} 个仓库`, type: 'success' });
      } catch (err) {
        setBanner({ text: err.message, type: 'error' });
      } finally {
        setRemovingRepos(false);
      }
    };

    const handleSaveConfig = async () => {
      if (!cfgRepo) return;
      try {
        const res = await apiPost('/repos/config', {
          repo: cfgRepo,
          localPath: cfgPath.trim(),
          targetVersion: cfgVer.trim(),
        });
        setLocalPaths(res.localPaths || {});
        setTargetVersions(res.targetVersions || {});
        setShowConfig(false);
        setBanner({ text: `已保存 ${cfgRepo} 配置`, type: 'success' });
      } catch (err) {
        setBanner({ text: err.message, type: 'error' });
      }
    };

    const pickerText = () => {
      if (allAvailableRepos.length === 0) return '点击 + 添加仓库';
      if (selectedRepos.length === 0) return '请选择仓库';
      if (selectedRepos.length === 1) return selectedRepos[0];
      if (selectedRepos.length === allAvailableRepos.length) return `全部仓库 (${allAvailableRepos.length})`;
      return `已选 ${selectedRepos.length} 个仓库`;
    };

    const renderBadge = (task, item) => {
      const st = task?.status || 'idle';
      if (st === 'running') return <span className="ghip-dsh-badge running">处理中…</span>;
      if (st === 'pushing') return <span className="ghip-dsh-badge pushing">推送回复中…</span>;
      if (st === 'review') return <span className="ghip-dsh-badge review">待审阅</span>;
      if (st === 'closed' || item.state === 'closed' || item.merged) {
        return <span className="ghip-dsh-badge closed">{item.merged ? '已合并' : '已关闭'}</span>;
      }
      return <span className="ghip-dsh-badge">未开始</span>;
    };

    const showRepoChip = selectedRepos.length > 1;

    return (
      <div className="ghip-dsh-root">
        <div className="ghip-dsh-header">
          <div className="ghip-dsh-title-row">
            <span className="ghip-dsh-title">GitHub Issue</span>
            <div className="ghip-dsh-hactions">
              {mode === 'main' && ctx.sidebarRight?.openTab && (
                <button
                  className="ghip-dsh-textbtn"
                  title="在当前会话右侧栏停靠打开"
                  onClick={() => {
                    try { ctx.sidebarRight.openTab(TAB_KIND); } catch {}
                  }}
                >
                  停靠右侧
                </button>
              )}
              <button className="ghip-dsh-iconbtn" title="刷新" aria-label="刷新列表" onClick={() => loadItems(selectedRepos, kind, filter, search, false)}>
                <RefreshIcon />
              </button>
              <button className="ghip-dsh-iconbtn" title="添加仓库" aria-label="添加仓库" onClick={() => { setPickerOpen(false); setShowConfig(false); setShowAddRepo((v) => !v); }}>
                <PlusIcon />
              </button>
              <button
                className="ghip-dsh-iconbtn"
                title="仓库本地路径与目标版本设置"
                aria-label="仓库设置"
                onClick={() => {
                  if (allAvailableRepos.length === 0) return;
                  setPickerOpen(false);
                  setShowAddRepo(false);
                  const target = selectedRepos[0] || allAvailableRepos[0].repo;
                  setCfgRepo(target);
                  setCfgPath(localPaths[target] || '');
                  setCfgVer(targetVersions[target] || '');
                  setShowConfig((v) => !v);
                }}
              >
                <GearIcon />
              </button>
            </div>
          </div>

          <div className="ghip-dsh-tabs">
            <button className={`ghip-dsh-tab ${kind === 'issue' ? 'active' : ''}`} onClick={() => setKind('issue')}>Issue</button>
            <button className={`ghip-dsh-tab ${kind === 'pr' ? 'active' : ''}`} onClick={() => setKind('pr')}>PR</button>
          </div>

          <div className="ghip-dsh-toolbar">
            <div className="ghip-dsh-picker" ref={pickerRef}>
              <button
                type="button"
                className="ghip-dsh-select ghip-dsh-picker-btn"
                onClick={(e) => { e.stopPropagation(); setPickerOpen((v) => !v); }}
              >
                <span className="ghip-dsh-picker-label">{pickerText()}</span>
                <span style={{ fontSize: 10, color: 'var(--gh-text-muted)' }}>▾</span>
              </button>
              {pickerOpen && (
                <div className="ghip-dsh-picker-menu">
                  <div className="ghip-dsh-picker-head">
                    <span>可多选仓库</span>
                    <div style={{ display: 'inline-flex', gap: 7 }}>
                      <button type="button" className="ghip-dsh-mini-link" onClick={refreshAccountRepos}>刷新</button>
                      <button
                        type="button"
                        className="ghip-dsh-mini-link"
                        onClick={() => {
                          const withOpen = allAvailableRepos.filter((x) => (x.openIssuesCount || 0) > 0).map((x) => x.repo);
                          if (withOpen.length > 0) applySelectedRepos(withOpen);
                        }}
                      >
                        选有待办
                      </button>
                      <button type="button" className="ghip-dsh-mini-link" onClick={() => applySelectedRepos(allAvailableRepos.map((x) => x.repo))}>全选</button>
                      <button type="button" className="ghip-dsh-mini-link" onClick={() => allAvailableRepos.length && applySelectedRepos([selectedRepos[0] || allAvailableRepos[0].repo])}>仅留首项</button>
                    </div>
                  </div>
                  <div className="ghip-dsh-picker-search">
                    <input
                      className="ghip-dsh-input"
                      style={{ height: 25, fontSize: 11.5 }}
                      type="search"
                      value={pickerFilter}
                      onChange={(e) => setPickerFilter(e.target.value)}
                      placeholder="筛选仓库…"
                    />
                  </div>
                  <div className="ghip-dsh-picker-list">
                    {(() => {
                      const q = pickerFilter.trim().toLowerCase();
                      const filtered = q ? allAvailableRepos.filter((x) => x.repo.toLowerCase().includes(q)) : allAvailableRepos;
                      if (filtered.length === 0) {
                        return <div className="ghip-dsh-empty" style={{ padding: '14px 8px' }}>未匹配到仓库</div>;
                      }
                      const customList = filtered.filter((x) => x.source === 'custom');
                      const accountList = filtered.filter((x) => x.source === 'account');
                      const renderEntry = (entry) => (
                        <div key={entry.repo} className="ghip-dsh-picker-row">
                          <label className="ghip-dsh-picker-check">
                            <input type="checkbox" checked={selectedRepos.includes(entry.repo)} onChange={() => toggleRepo(entry.repo)} />
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={entry.repo}>{entry.repo}</span>
                          </label>
                          <span className="ghip-dsh-picker-meta">
                            {entry.private && <span style={{ fontSize: 10 }} title="私有仓库">🔒</span>}
                            {entry.openIssuesCount > 0 && <span className="ghip-dsh-picker-count">{entry.openIssuesCount}</span>}
                            {entry.source === 'custom' && (
                              <button type="button" className="ghip-dsh-picker-del" title={`移除 ${entry.repo}`} onClick={() => handleRemoveOneRepo(entry.repo)}>×</button>
                            )}
                          </span>
                        </div>
                      );
                      return (
                        <>
                          {customList.length > 0 && (
                            <>
                              <div className="ghip-dsh-picker-section">外部 / 手动添加 ({customList.length})</div>
                              {customList.map(renderEntry)}
                            </>
                          )}
                          {accountList.length > 0 && (
                            <>
                              <div className="ghip-dsh-picker-section">我的 GitHub 仓库 ({accountList.length})</div>
                              {accountList.map(renderEntry)}
                            </>
                          )}
                        </>
                      );
                    })()}
                  </div>
                </div>
              )}
            </div>

            <div className="ghip-dsh-filters">
              {[['open', '未关闭'], ['all', '全部'], ['mine', '我的']].map(([k, label]) => (
                <button key={k} className={`ghip-dsh-filter ${filter === k ? 'active' : ''}`} onClick={() => setFilter(k)}>{label}</button>
              ))}
            </div>

            <button className="ghip-dsh-textbtn" disabled={selectedRepos.length === 0 || removingRepos} onClick={handleRemoveSelected}>
              {removingRepos ? '移除中…' : '移除'}
            </button>
          </div>

          {confirmRemove && (
            <div className="ghip-dsh-banner error" role="alert">
              <span>确认移除 {confirmRemove.length} 个仓库？（{confirmRemove.join('、')}）仅移出面板，不影响 GitHub。</span>
              <span style={{ display: 'inline-flex', gap: 6 }}>
                <button className="ghip-dsh-btn ghost" onClick={() => setConfirmRemove(null)}>取消</button>
                <button className="ghip-dsh-btn primary" onClick={() => runRemoveSelected(confirmRemove)}>确认移除</button>
              </span>
            </div>
          )}

          <input
            className="ghip-dsh-input"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="筛选仓库、编号、标题、作者或标签…"
          />
        </div>

        {banner && (
          <div className={`ghip-dsh-banner ${banner.type || ''}`} role={banner.type === 'error' ? 'alert' : 'status'}>
            <span>{banner.text}</span>
            <button className="ghip-dsh-iconbtn" aria-label="关闭提示" onClick={() => setBanner(null)}>×</button>
          </div>
        )}

        {showAddRepo && (
          <div className="ghip-dsh-form">
            <input
              className="ghip-dsh-input"
              value={newRepoInput}
              onChange={(e) => setNewRepoInput(e.target.value)}
              placeholder="owner/repo 或 GitHub URL，例如 t8y2/motty"
            />
            <input
              className="ghip-dsh-input"
              value={newRepoPath}
              onChange={(e) => setNewRepoPath(e.target.value)}
              placeholder="可选：本地仓库目录路径"
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
              <button className="ghip-dsh-btn ghost" disabled={addingRepo} onClick={() => setShowAddRepo(false)}>取消</button>
              <button className="ghip-dsh-btn primary" disabled={addingRepo || !newRepoInput.trim()} onClick={handleAddRepo}>
                {addingRepo ? '添加中…' : '添加仓库'}
              </button>
            </div>
          </div>
        )}

        {showConfig && (
          <div className="ghip-dsh-form">
            <div style={{ fontSize: 12, fontWeight: 600 }}>仓库配置</div>
            <select
              className="ghip-dsh-select"
              style={{ width: '100%' }}
              value={cfgRepo}
              onChange={(e) => {
                const next = e.target.value;
                setCfgRepo(next);
                setCfgPath(localPaths[next] || '');
                setCfgVer(targetVersions[next] || '');
              }}
            >
              {allAvailableRepos.map((x) => <option key={x.repo} value={x.repo}>{x.repo}</option>)}
            </select>
            <input
              className="ghip-dsh-input"
              value={cfgPath}
              onChange={(e) => setCfgPath(e.target.value)}
              placeholder="本地目录路径，例如 /Users/ccq/Documents/ChatGPT/motty"
            />
            <input
              className="ghip-dsh-input"
              value={cfgVer}
              onChange={(e) => setCfgVer(e.target.value)}
              placeholder="目标版本（留空自动取 tag +1），例如 v0.4.61"
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
              <button className="ghip-dsh-btn ghost" onClick={() => setShowConfig(false)}>取消</button>
              <button className="ghip-dsh-btn primary" onClick={handleSaveConfig}>保存配置</button>
            </div>
          </div>
        )}

        <div className="ghip-dsh-list">
          {allAvailableRepos.length === 0 && (
            <div className="ghip-dsh-empty">尚未添加仓库。点击右上角 <strong>+</strong> 添加 <code>owner/repo</code>。</div>
          )}
          {allAvailableRepos.length > 0 && selectedRepos.length === 0 && (
            <div className="ghip-dsh-empty">请点击上方仓库下拉框勾选至少一个仓库。</div>
          )}
          {selectedRepos.length > 0 && loading && items.length === 0 && (
            <div className="ghip-dsh-empty">
              正在加载 {selectedRepos.length === 1 ? selectedRepos[0] : `${selectedRepos.length} 个仓库`} 的 {kind === 'pr' ? 'PR' : 'Issue'}…
            </div>
          )}
          {selectedRepos.length > 0 && !loading && items.length === 0 && (
            <div className="ghip-dsh-empty">当前筛选条件下没有 {kind === 'pr' ? 'PR' : 'Issue'}。</div>
          )}
          {items.map((item) => {
            const key = itemKey(item.repo, item.number);
            const task = tasks[key];
            const status = task?.status || 'idle';
            const busy = busyKeys.has(key);
            const assignee = item.assignees?.[0];
            return (
              <div key={`${item.kind}-${key}`} className="ghip-dsh-card">
                <div className="ghip-dsh-card-title" onClick={() => openReplyModal(item)}>
                  {showRepoChip && <span className="ghip-dsh-repo-chip">{item.repo}</span>}
                  <span className="ghip-dsh-card-num">#{item.number}</span>
                  {item.title}
                </div>

                <div className="ghip-dsh-meta">
                  <span>
                    {stateLabel(item)} · @{item.author?.login || 'unknown'} · {formatDateZh(item.createdAt)}
                    {item.kind === 'pr' && item.headRef ? ` · ${item.headRef} → ${item.baseRef}` : ''}
                  </span>
                  {(item.labels || []).map((l) => (
                    <span key={l.name} className="ghip-dsh-label">
                      <span className="ghip-dsh-dot" style={{ background: `#${l.color}` }} />
                      {l.name}
                    </span>
                  ))}
                </div>

                <div className="ghip-dsh-footer">
                  <div className="ghip-dsh-status-group">
                    {renderBadge(task, item)}
                    {assignee && (
                      <span className="ghip-dsh-assignee">
                        {assignee.avatarUrl ? <img className="ghip-dsh-avatar" src={assignee.avatarUrl} alt="" /> : null}
                        指派给 @{assignee.login}
                      </span>
                    )}
                  </div>

                  <div className="ghip-dsh-actions">
                    {status === 'running' && (
                      <>
                        <button className="ghip-dsh-btn secondary" disabled={busy} onClick={() => openDshSession(task.sessionId)}>打开会话</button>
                        <button className="ghip-dsh-btn ghost" disabled={busy} onClick={() => handleCancel(item)}>取消处理</button>
                      </>
                    )}
                    {status === 'pushing' && (
                      <>
                        <button className="ghip-dsh-btn secondary" disabled={busy} onClick={() => openDshSession(task.sessionId)}>打开会话</button>
                        <button className="ghip-dsh-btn ghost" disabled={busy} onClick={() => openReplyModal(item)}>手动回复</button>
                      </>
                    )}
                    {status === 'review' && (
                      <>
                        <button className="ghip-dsh-btn secondary" disabled={busy} onClick={() => openDshSession(task.sessionId)}>打开会话</button>
                        <button className="ghip-dsh-btn primary" disabled={busy} onClick={() => handlePushReply(item)}>推送并回复</button>
                        <button className="ghip-dsh-btn ghost" disabled={busy} onClick={() => handleCancel(item)}>取消处理</button>
                      </>
                    )}
                    {(status === 'closed' || (status === 'idle' && (item.state === 'closed' || item.merged))) && (
                      <>
                        {task?.sessionId && (
                          <button className="ghip-dsh-btn secondary" disabled={busy} onClick={() => openDshSession(task.sessionId)}>打开会话</button>
                        )}
                        {!item.merged && (
                          <button className="ghip-dsh-btn ghost" disabled={busy} onClick={() => handleReopen(item)}>重新打开</button>
                        )}
                      </>
                    )}
                    {status === 'idle' && item.state !== 'closed' && !item.merged && (
                      <>
                        <button className="ghip-dsh-btn ghost" disabled={busy} onClick={() => openReplyModal(item)}>直接回复</button>
                        <button className="ghip-dsh-btn primary" disabled={busy} onClick={() => handleSolve(item)}>{busy ? '创建中…' : '解决'}</button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {modalItem && createPortal(
          <div className="ghip-dsh-root ghip-dsh-modal" onClick={(e) => { if (e.target === e.currentTarget) setModalItem(null); }}>
            <div className="ghip-dsh-modal-card" role="dialog" aria-modal="true" aria-label={`回复 ${modalItem.repo}#${modalItem.number}`} ref={modalCardRef} tabIndex={-1}>
              <div className="ghip-dsh-modal-head">
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>#{modalItem.number} {modalItem.title}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--gh-text-muted)', marginTop: 2 }}>
                    {modalItem.repo} · {modalItem.kind === 'pr' ? 'Pull Request' : 'Issue'}
                  </div>
                </div>
                <button className="ghip-dsh-iconbtn" aria-label="关闭回复窗口" onClick={() => setModalItem(null)}>×</button>
              </div>

              <div className="ghip-dsh-modal-body">
                {modalVerifyNotice && (
                  <div className={`ghip-dsh-verify-notice ${modalVerifyNotice.matched ? 'matched' : ''}`}>
                    {modalVerifyNotice.text}
                  </div>
                )}
                <div className="ghip-dsh-preview">{modalPreview}</div>

                <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                  <span style={{ fontSize: 11.5, color: 'var(--gh-text-muted)' }}>Motty 模板</span>
                  <div className="ghip-dsh-pills">
                    {[['bug', 'Bug 修复'], ['feature', '功能实现'], ['pr-en', 'PR 合并(EN)'], ['pr-zh', 'PR 合并(ZH)'], ['need-info', '补充信息']].map(([k, label]) => (
                      <button
                        key={k}
                        className={`ghip-dsh-pill ${modalTemplate === k ? 'active' : ''}`}
                        onClick={() => { setModalTemplate(k); regenDraft(k); }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 6 }}>
                  <input className="ghip-dsh-input" value={modalSha} onChange={(e) => setModalSha(e.target.value)} placeholder="短 SHA，如 bbfc367" />
                  <input className="ghip-dsh-input" value={modalVer} onChange={(e) => setModalVer(e.target.value)} placeholder="目标版本，如 v0.4.61" />
                  <button className="ghip-dsh-btn ghost" onClick={() => regenDraft()}>套用</button>
                </div>

                <textarea
                  className="ghip-dsh-textarea"
                  rows={8}
                  value={modalBody}
                  onChange={(e) => setModalBody(e.target.value)}
                />

                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12, color: 'var(--gh-text-muted)' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                    <input type="checkbox" checked={modalClose} onChange={(e) => setModalClose(e.target.checked)} />
                    <span>{modalItem.kind === 'pr' ? '回复后关闭 PR' : '回复后自动关闭 Issue'}</span>
                  </label>
                  {modalItem.kind === 'pr' && (
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                      <input type="checkbox" checked={modalMerge} onChange={(e) => setModalMerge(e.target.checked)} />
                      <span>同时 Squash 合并 PR</span>
                    </label>
                  )}
                </div>
              </div>

              <div className="ghip-dsh-modal-foot">
                <button className="ghip-dsh-btn ghost" onClick={() => setModalItem(null)}>取消</button>
                <button
                  className="ghip-dsh-btn secondary"
                  onClick={() => {
                    const target = modalItem;
                    setModalItem(null);
                    handleVerify(target);
                  }}
                >
                  读代码核查
                </button>
                {tasks[itemKey(modalItem.repo, modalItem.number)]?.sessionId && (
                  <button
                    className="ghip-dsh-btn secondary"
                    onClick={() => {
                      const target = modalItem;
                      setModalItem(null);
                      handlePushReply(target);
                    }}
                  >
                    发到会话执行 push &amp; reply
                  </button>
                )}
                <button className="ghip-dsh-btn primary" disabled={modalSubmitting} onClick={submitDirectReply}>
                  {modalSubmitting
                    ? '提交中…'
                    : (modalItem.kind === 'pr' && modalMerge)
                      ? '合并并回复'
                      : modalClose
                        ? '回复并关闭'
                        : '仅发表评论'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
      </div>
    );
  };
}

export const inject = ['slots'];

export function apply(ctx) {
  const MainPanel = createPanelComponent(ctx, { mode: 'main' });
  const RightSidebarPanel = createPanelComponent(ctx, { mode: 'sidebar-right' });

  ctx.slots.inject('sidebar.panellist', () =>
    ctx.slots.register(
      { name: 'sidebar.panellist', id: TAB_KIND, order: 22, label: () => 'GitHub Issue' },
      () => <GithubIcon size={18} />
    )
  );
  ctx.slots.inject('main', () =>
    ctx.slots.register({ name: 'main', key: TAB_KIND }, MainPanel)
  );

  ctx.inject(['sidebarRightTabs', 'sidebarRight'], (c) => {
    c.effect(() =>
      c.sidebarRightTabs.register({
        id: TAB_ID,
        kind: TAB_KIND,
        priority: 'extension',
        title: () => 'GitHub Issue',
        keepMounted: true,
        guide: [
          {
            id: 'github-issues',
            order: 25,
            title: () => 'GitHub Issue',
            description: () => '浏览 Issue / PR，支持多仓库聚合、一键解决与 Motty 风格推送回复关闭',
            icon: () => <GithubIcon size={24} />,
          },
        ],
      })
    );
    c.effect(() =>
      c.slots.inject('sidebar.right.pane.tab', () =>
        c.slots.register({ name: 'sidebar.right.pane.tab', key: TAB_ID }, RightSidebarPanel)
      )
    );
  });
}
