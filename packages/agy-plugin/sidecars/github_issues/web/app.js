(function () {
  const apiFetch = (path, payload = {}) => {
    const fn = window.sidecar?.fetch || fetch;
    return fn(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).then(async (res) => {
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.error) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      return data;
    });
  };

  const itemKey = (repo, num) => `${repo}#${Number(num)}`;

  const state = {
    repos: [],
    accountRepos: [],
    selectedRepos: [],
    pickerFilter: '',
    localPaths: {},
    targetVersions: {},
    kind: 'issue',
    filter: 'open',
    search: '',
    viewer: '',
    items: [],
    tasks: {},
    gitInfo: {},
    loading: false,
    busyKeys: new Set(),
    workspacePaths: [],
    projectId: '',
    modalItem: null,
    modalTemplate: 'bug',
    pickerOpen: false,
  };

  const els = {
    btnRefresh: document.getElementById('btn-refresh'),
    btnAddRepo: document.getElementById('btn-add-repo'),
    btnRepoConfig: document.getElementById('btn-repo-config'),
    btnRemoveRepo: document.getElementById('btn-remove-repo'),
    repoPicker: document.getElementById('repo-picker'),
    repoPickerBtn: document.getElementById('repo-picker-btn'),
    repoPickerLabel: document.getElementById('repo-picker-label'),
    repoPickerMenu: document.getElementById('repo-picker-menu'),
    repoPickerList: document.getElementById('repo-picker-list'),
    repoPickerSearch: document.getElementById('repo-picker-search'),
    btnRefreshRepos: document.getElementById('btn-refresh-repos'),
    btnSelectOpenRepos: document.getElementById('btn-select-open-repos'),
    btnSelectAllRepos: document.getElementById('btn-select-all-repos'),
    btnClearRepos: document.getElementById('btn-clear-repos'),
    searchInput: document.getElementById('search-input'),
    banner: document.getElementById('banner'),
    bannerText: document.getElementById('banner-text'),
    bannerClose: document.getElementById('banner-close'),
    addRepoPanel: document.getElementById('add-repo-panel'),
    inputRepo: document.getElementById('input-repo'),
    inputLocalPath: document.getElementById('input-local-path'),
    btnCancelAdd: document.getElementById('btn-cancel-add'),
    btnConfirmAdd: document.getElementById('btn-confirm-add'),
    configPanel: document.getElementById('config-panel'),
    cfgRepoSelect: document.getElementById('cfg-repo-select'),
    cfgLocalPath: document.getElementById('cfg-local-path'),
    cfgTargetVersion: document.getElementById('cfg-target-version'),
    btnCancelCfg: document.getElementById('btn-cancel-cfg'),
    btnSaveCfg: document.getElementById('btn-save-cfg'),
    list: document.getElementById('list'),
    replyModal: document.getElementById('reply-modal'),
    replyModalTitle: document.getElementById('reply-modal-title'),
    replyModalSub: document.getElementById('reply-modal-sub'),
    verifyNotice: document.getElementById('verify-notice'),
    detailPreview: document.getElementById('detail-preview'),
    tplPills: document.getElementById('tpl-pills'),
    replySha: document.getElementById('reply-sha'),
    replyVer: document.getElementById('reply-ver'),
    btnRegenDraft: document.getElementById('btn-regen-draft'),
    replyBody: document.getElementById('reply-body'),
    chkClose: document.getElementById('chk-close'),
    chkCloseLabel: document.getElementById('chk-close-label'),
    chkMergeWrap: document.getElementById('chk-merge-wrap'),
    chkMerge: document.getElementById('chk-merge'),
    btnCloseModal: document.getElementById('btn-close-modal'),
    btnModalCancel: document.getElementById('btn-modal-cancel'),
    btnModalVerify: document.getElementById('btn-modal-verify'),
    btnModalSendSession: document.getElementById('btn-modal-send-session'),
    btnModalSubmit: document.getElementById('btn-modal-submit'),
  };

  function showBanner(text, type = 'info') {
    els.bannerText.textContent = text;
    els.banner.className = `ghip-banner ${type === 'error' ? 'error' : type === 'success' ? 'success' : ''}`;
  }

  function hideBanner() {
    els.banner.classList.add('hidden');
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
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

  async function resolveHostProjectId() {
    const convId = window.sidecar?.conversationId;
    if (!convId || !window.sidecar?.agent?.getConversationMetadata) return '';
    try {
      const data = await window.sidecar.agent.getConversationMetadata(convId);
      const meta =
        data?.response?.conversationMetadata?.metadata ||
        data?.response?.conversation_metadata?.metadata;
      return meta?.projectId || meta?.project_id || '';
    } catch {
      return '';
    }
  }

  function allAvailableRepos() {
    const map = new Map();
    for (const a of state.accountRepos || []) {
      map.set(a.repo, { ...a, source: 'account' });
    }
    const ordered = [];
    const seen = new Set();
    for (const r of state.repos || []) {
      if (!seen.has(r)) {
        seen.add(r);
        const acc = map.get(r);
        ordered.push(acc ? { ...acc, custom: true } : { repo: r, private: false, openIssuesCount: null, custom: true, source: 'custom' });
      }
    }
    for (const a of state.accountRepos || []) {
      if (!seen.has(a.repo)) {
        seen.add(a.repo);
        ordered.push({ ...a, custom: false, source: 'account' });
      }
    }
    return ordered;
  }

  function pickerSummaryText() {
    const all = allAvailableRepos();
    if (all.length === 0) return '点击 + 添加仓库';
    if (state.selectedRepos.length === 0) return '请选择仓库';
    if (state.selectedRepos.length === 1) return state.selectedRepos[0];
    if (state.selectedRepos.length === all.length) {
      return `全部仓库 (${all.length})`;
    }
    return `已选 ${state.selectedRepos.length} 个仓库`;
  }

  function setPickerOpen(open) {
    state.pickerOpen = Boolean(open);
    els.repoPickerMenu.classList.toggle('hidden', !state.pickerOpen);
    els.repoPickerBtn.setAttribute('aria-expanded', state.pickerOpen ? 'true' : 'false');
    if (state.pickerOpen) {
      els.repoPickerSearch.focus();
    }
  }

  function renderRepos() {
    const all = allAvailableRepos();
    els.repoPickerLabel.textContent = pickerSummaryText();
    els.btnRemoveRepo.disabled = state.selectedRepos.length === 0;
    els.btnRemoveRepo.title = state.selectedRepos.length > 1
      ? `取消/移除当前选中的 ${state.selectedRepos.length} 个仓库`
      : '移除当前仓库';

    if (all.length === 0) {
      els.repoPickerList.innerHTML = `<div class="ghip-empty" style="padding:14px 8px">未读取到仓库，请确认 gh auth status 或点 + 手动添加</div>`;
      return;
    }

    const q = state.pickerFilter.trim().toLowerCase();
    const filtered = q ? all.filter((item) => item.repo.toLowerCase().includes(q)) : all;
    if (filtered.length === 0) {
      els.repoPickerList.innerHTML = `<div class="ghip-empty" style="padding:14px 8px">未匹配到“${escapeHtml(state.pickerFilter)}”</div>`;
      return;
    }

    const selectedSet = new Set(state.selectedRepos);
    const customList = filtered.filter((x) => x.source === 'custom');
    const accountList = filtered.filter((x) => x.source === 'account');

    const renderRow = (entry) => {
      const r = entry.repo;
      const checked = selectedSet.has(r) ? 'checked' : '';
      const lockHtml = entry.private ? `<span class="ghip-picker-lock" title="私有仓库">🔒</span>` : '';
      const countHtml = entry.openIssuesCount > 0
        ? `<span class="ghip-picker-count" title="${entry.openIssuesCount} 个未关闭 Issue/PR">${entry.openIssuesCount}</span>`
        : '';
      const delHtml = entry.source === 'custom'
        ? `<button class="ghip-picker-del" type="button" data-repo-del="${escapeHtml(r)}" title="移除 ${escapeHtml(r)}">×</button>`
        : '';
      return `
        <div class="ghip-picker-row">
          <label class="ghip-picker-check">
            <input type="checkbox" data-repo-toggle="${escapeHtml(r)}" ${checked} />
            <span class="ghip-picker-name" title="${escapeHtml(r)}">${escapeHtml(r)}</span>
          </label>
          <span class="ghip-picker-meta">${lockHtml}${countHtml}${delHtml}</span>
        </div>
      `;
    };

    const blocks = [];
    if (customList.length > 0) {
      blocks.push(`<div class="ghip-picker-section">外部 / 手动添加 (${customList.length})</div>`);
      blocks.push(...customList.map(renderRow));
    }
    if (accountList.length > 0) {
      blocks.push(`<div class="ghip-picker-section">我的 GitHub 仓库 (${accountList.length})</div>`);
      blocks.push(...accountList.map(renderRow));
    }
    els.repoPickerList.innerHTML = blocks.join('');
  }

  function syncConfigFields(repo) {
    els.cfgLocalPath.value = state.localPaths[repo] || '';
    els.cfgTargetVersion.value = state.targetVersions[repo] || '';
  }

  function renderConfigRepoOptions() {
    els.cfgRepoSelect.innerHTML = '';
    const all = allAvailableRepos().map((x) => x.repo);
    for (const r of all) {
      const opt = document.createElement('option');
      opt.value = r;
      opt.textContent = r;
      if (r === (state.selectedRepos[0] || all[0])) opt.selected = true;
      els.cfgRepoSelect.appendChild(opt);
    }
    if (els.cfgRepoSelect.value) {
      syncConfigFields(els.cfgRepoSelect.value);
    }
  }

  function renderStatusBadge(task, item) {
    if (!task || task.status === 'idle') {
      if (item.state === 'closed' || item.merged) {
        return `<span class="ghip-badge closed">${item.merged ? '已合并' : '已关闭'}</span>`;
      }
      return `<span class="ghip-badge">未开始</span>`;
    }
    if (task.status === 'running') {
      return `<span class="ghip-badge running"><span class="ghip-pulse"></span>处理中…</span>`;
    }
    if (task.status === 'pushing') {
      return `<span class="ghip-badge pushing"><span class="ghip-pulse"></span>推送回复中…</span>`;
    }
    if (task.status === 'review') {
      return `<span class="ghip-badge review">待审阅</span>`;
    }
    if (task.status === 'closed') {
      return `<span class="ghip-badge closed">已回复关闭</span>`;
    }
    return `<span class="ghip-badge">未开始</span>`;
  }

  function renderActions(item, task) {
    const key = itemKey(item.repo, item.number);
    const busy = state.busyKeys.has(key);
    const dis = busy ? 'disabled' : '';
    const status = task?.status || 'idle';
    const dataAttrs = `data-repo="${escapeHtml(item.repo)}" data-num="${item.number}"`;

    if (status === 'running') {
      return `
        <button class="ghip-btn secondary" data-act="open-session" ${dataAttrs} ${dis}>打开会话</button>
        <button class="ghip-btn ghost" data-act="cancel" ${dataAttrs} ${dis}>取消处理</button>
      `;
    }
    if (status === 'pushing') {
      return `
        <button class="ghip-btn secondary" data-act="open-session" ${dataAttrs} ${dis}>打开会话</button>
        <button class="ghip-btn ghost" data-act="direct-reply" ${dataAttrs} ${dis}>手动回复</button>
      `;
    }
    if (status === 'review') {
      return `
        <button class="ghip-btn secondary" data-act="open-session" ${dataAttrs} ${dis}>打开会话</button>
        <button class="ghip-btn primary" data-act="push-reply" ${dataAttrs} ${dis}>推送并回复</button>
        <button class="ghip-btn secondary" data-act="continue" ${dataAttrs} ${dis}>继续</button>
        <button class="ghip-btn ghost" data-act="cancel" ${dataAttrs} ${dis}>取消处理</button>
      `;
    }
    if (status === 'closed' || item.state === 'closed' || item.merged) {
      const openBtn = task?.sessionId
        ? `<button class="ghip-btn secondary" data-act="open-session" ${dataAttrs} ${dis}>打开会话</button>`
        : '';
      const reopenBtn = !item.merged
        ? `<button class="ghip-btn ghost" data-act="reopen" ${dataAttrs} ${dis}>重新打开</button>`
        : '';
      return `${openBtn}${reopenBtn}`;
    }

    return `
      <button class="ghip-btn ghost" data-act="direct-reply" ${dataAttrs} title="预览并直接按 Motty 风格回复" ${dis}>直接回复</button>
      <button class="ghip-btn primary" data-act="solve" ${dataAttrs} ${dis}>${busy ? '创建中…' : '解决'}</button>
    `;
  }

  function renderList() {
    if (allAvailableRepos().length === 0) {
      els.list.innerHTML = `<div class="ghip-empty">尚未添加仓库。点击右上角 <strong>+</strong> 输入 <code>owner/repo</code>（例如 <code>t8y2/motty</code>）。</div>`;
      return;
    }
    if (state.selectedRepos.length === 0) {
      els.list.innerHTML = `<div class="ghip-empty">请点击上方仓库下拉框勾选至少一个仓库。</div>`;
      return;
    }
    if (state.loading && state.items.length === 0) {
      const targetLabel = state.selectedRepos.length === 1 ? state.selectedRepos[0] : `${state.selectedRepos.length} 个仓库`;
      els.list.innerHTML = `<div class="ghip-empty">正在加载 ${escapeHtml(targetLabel)} 的 ${state.kind === 'pr' ? 'PR' : 'Issue'}…</div>`;
      return;
    }
    if (state.items.length === 0) {
      els.list.innerHTML = `<div class="ghip-empty">当前筛选条件下没有 ${state.kind === 'pr' ? 'PR' : 'Issue'}。</div>`;
      return;
    }

    const showRepoChip = state.selectedRepos.length > 1;
    els.list.innerHTML = state.items
      .map((item) => {
        const key = itemKey(item.repo, item.number);
        const task = state.tasks[key];
        const labelsHtml = (item.labels || [])
          .map((l) => `<span class="ghip-label-pill"><span class="ghip-label-dot" style="background:#${escapeHtml(l.color)}"></span>${escapeHtml(l.name)}</span>`)
          .join('');
        const firstAssignee = item.assignees?.[0];
        const assigneeHtml = firstAssignee
          ? `<span class="ghip-assignee">${firstAssignee.avatarUrl ? `<img class="ghip-avatar" src="${escapeHtml(firstAssignee.avatarUrl)}" alt="" />` : ''}指派给 @${escapeHtml(firstAssignee.login)}</span>`
          : '';
        const branchInfo = item.kind === 'pr' && item.headRef ? ` · ${escapeHtml(item.headRef)} → ${escapeHtml(item.baseRef)}` : '';
        const repoChip = showRepoChip ? `<span class="ghip-repo-chip">${escapeHtml(item.repo)}</span>` : '';

        return `
          <article class="ghip-card" data-key="${escapeHtml(key)}">
            <div class="ghip-card-title-row">
              <a class="ghip-card-title" data-act="open-detail" data-repo="${escapeHtml(item.repo)}" data-num="${item.number}" title="点击查看详情或直接按 Motty 风格回复">
                ${repoChip}<span class="ghip-card-num">#${item.number}</span>${escapeHtml(item.title)}
              </a>
            </div>
            <div class="ghip-meta-line">
              <span>${stateLabel(item)} · @${escapeHtml(item.author?.login || 'unknown')} · ${formatDateZh(item.createdAt)}${branchInfo}</span>
              ${labelsHtml}
            </div>
            <div class="ghip-card-footer">
              <div class="ghip-status-group">
                ${renderStatusBadge(task, item)}
                ${assigneeHtml}
              </div>
              <div class="ghip-actions">
                ${renderActions(item, task)}
              </div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  async function loadItems(silent = false) {
    if (state.selectedRepos.length === 0) {
      state.items = [];
      state.tasks = {};
      renderList();
      return;
    }
    if (!silent) {
      state.loading = true;
      els.btnRefresh.classList.add('spinning');
      renderList();
    }
    try {
      const data = await apiFetch('/api/items', {
        repos: state.selectedRepos,
        kind: state.kind,
        filter: state.filter,
        search: state.search,
      });
      state.items = data.items || [];
      state.tasks = data.tasks || {};
      state.viewer = data.viewer || state.viewer;
      state.gitInfo = data.gitInfo || {};
      if (!silent && Array.isArray(data.errors) && data.errors.length > 0) {
        const msg = data.errors.map((e) => `${e.repo}: ${e.error}`).join('；');
        showBanner(`部分仓库拉取失败：${msg}`, 'error');
      }
    } catch (err) {
      if (!silent) showBanner(err.message, 'error');
    } finally {
      state.loading = false;
      els.btnRefresh.classList.remove('spinning');
      renderList();
    }
  }

  async function applySelectedRepos(nextRepos) {
    state.selectedRepos = nextRepos;
    renderRepos();
    await apiFetch('/api/repos/select-multi', { repos: nextRepos }).catch(() => {});
    await loadItems(false);
  }

  async function handleSolve(repo, num) {
    const key = itemKey(repo, num);
    state.busyKeys.add(key);
    renderList();
    try {
      const res = await apiFetch('/api/solve', {
        repo,
        kind: state.kind,
        number: num,
        workspacePath: state.localPaths[repo] || state.workspacePaths[0] || '',
        projectId: state.projectId,
      });
      state.tasks[key] = res.task;
      showBanner(`已创建 ${repo}#${num} 解决会话，Agent 正在处理中…`, 'success');
      if (res.sessionId && window.sidecar?.ui?.toggleConversation) {
        window.sidecar.ui.toggleConversation(res.sessionId);
      }
    } catch (err) {
      showBanner(`创建会话失败：${err.message}`, 'error');
    } finally {
      state.busyKeys.delete(key);
      renderList();
    }
  }

  async function handlePushReply(repo, num) {
    const key = itemKey(repo, num);
    state.busyKeys.add(key);
    renderList();
    try {
      const res = await apiFetch('/api/push-reply', {
        repo,
        kind: state.kind,
        number: num,
        projectId: state.projectId,
      });
      state.tasks[key] = res.task;
      showBanner(`已向 ${repo}#${num} 会话发送 push & reply，将按 Motty 风格回复并自动关闭`, 'success');
      if (res.sessionId && window.sidecar?.ui?.toggleConversation) {
        window.sidecar.ui.toggleConversation(res.sessionId);
      }
    } catch (err) {
      showBanner(`发送失败：${err.message}`, 'error');
    } finally {
      state.busyKeys.delete(key);
      renderList();
    }
  }

  async function handleCancel(repo, num) {
    const key = itemKey(repo, num);
    try {
      const res = await apiFetch('/api/tasks/cancel', {
        repo,
        kind: state.kind,
        number: num,
      });
      delete state.tasks[key];
      showBanner(res.banner || '已取消会话');
      renderList();
    } catch (err) {
      showBanner(err.message, 'error');
    }
  }

  async function handleReopen(repo, num) {
    const key = itemKey(repo, num);
    state.busyKeys.add(key);
    renderList();
    try {
      await apiFetch('/api/reopen', { repo, kind: state.kind, number: num });
      showBanner(`已重新打开 ${repo}#${num}`, 'success');
      await loadItems(true);
    } catch (err) {
      showBanner(`重新打开失败：${err.message}`, 'error');
    } finally {
      state.busyKeys.delete(key);
      renderList();
    }
  }

  function updateSubmitBtnLabel() {
    if (!state.modalItem) return;
    if (state.modalItem.kind === 'pr' && els.chkMerge.checked) {
      els.btnModalSubmit.textContent = '合并并回复';
    } else if (els.chkClose.checked) {
      els.btnModalSubmit.textContent = '回复并关闭';
    } else {
      els.btnModalSubmit.textContent = '仅发表评论';
    }
  }

  async function handleVerify(repo, num) {
    const key = itemKey(repo, num);
    state.busyKeys.add(key);
    renderList();
    try {
      const res = await apiFetch('/api/verify', {
        repo,
        kind: state.kind,
        number: num,
        workspacePath: state.localPaths[repo] || state.workspacePaths[0] || '',
        projectId: state.projectId,
      });
      state.tasks[key] = res.task;
      showBanner(`已创建 ${repo}#${num} 只读代码核查会话，Agent 将读代码确认是否已解决…`, 'success');
      if (res.sessionId && window.sidecar?.ui?.toggleConversation) {
        window.sidecar.ui.toggleConversation(res.sessionId);
      }
    } catch (err) {
      showBanner(`创建核查会话失败：${err.message}`, 'error');
    } finally {
      state.busyKeys.delete(key);
      renderList();
    }
  }

  async function openReplyModal(repo, num) {
    const item = state.items.find((i) => i.repo === repo && i.number === num);
    if (!item) return;
    state.modalItem = item;
    const task = state.tasks[itemKey(repo, num)];

    els.replyModalTitle.textContent = `#${item.number} ${item.title}`;
    els.replyModalSub.textContent = `${repo} · ${item.kind === 'pr' ? 'Pull Request' : 'Issue'}`;
    els.verifyNotice.classList.add('hidden');
    els.detailPreview.textContent = '正在加载详情…';
    els.detailPreview.classList.remove('hidden');
    els.replyBody.value = '';
    els.chkCloseLabel.textContent = item.kind === 'pr' ? '回复后关闭 PR' : '回复后自动关闭 Issue';
    els.chkClose.checked = false;
    els.chkMergeWrap.classList.toggle('hidden', item.kind !== 'pr');
    els.chkMerge.checked = false;
    els.btnModalSendSession.classList.toggle('hidden', !task?.sessionId);
    updateSubmitBtnLabel();
    els.replyModal.classList.remove('hidden');

    try {
      const res = await apiFetch('/api/detail', { repo, kind: item.kind, number: num });
      state.modalTemplate = res.suggestedTemplate || 'bug';
      const matched = Array.isArray(res.relatedCommits) ? res.relatedCommits : [];
      els.replySha.value = res.matchedSha || '';
      els.replyVer.value = res.targetVersion || '';
      els.replyBody.value = res.replyDraft || '';
      els.detailPreview.textContent = (res.detail?.body || '（正文为空）').slice(0, 1200);

      if (matched.length > 0) {
        els.verifyNotice.className = 'ghip-verify-notice matched';
        els.verifyNotice.textContent = `在本地 git log 中找到关联提交：${matched[0].sha}（${matched[0].subject}）。注意：仅凭提交信息未读代码核验，关闭前建议先点「读代码核查」。`;
      } else {
        els.verifyNotice.className = 'ghip-verify-notice';
        els.verifyNotice.textContent = `未读代码核验，且本地 git log 未找到引用 #${num} 的提交。上方回复仅为模板草稿，切勿直接关闭；请先点「读代码核查」或「解决」让 Agent 核对代码。`;
      }
      syncTemplatePills();
    } catch (err) {
      els.detailPreview.textContent = `加载详情失败：${err.message}`;
    }
  }

  function syncTemplatePills() {
    for (const btn of els.tplPills.querySelectorAll('.ghip-pill')) {
      btn.classList.toggle('active', btn.dataset.tpl === state.modalTemplate);
    }
  }

  async function regenerateDraft() {
    if (!state.modalItem) return;
    try {
      const res = await apiFetch('/api/draft', {
        repo: state.modalItem.repo,
        kind: state.modalItem.kind,
        number: state.modalItem.number,
        template: state.modalTemplate,
        shortSha: els.replySha.value.trim(),
        nextVersion: els.replyVer.value.trim(),
      });
      els.replyBody.value = res.draft || '';
      if (state.modalTemplate === 'need-info') {
        els.chkClose.checked = false;
      }
      updateSubmitBtnLabel();
    } catch (err) {
      showBanner(err.message, 'error');
    }
  }

  function closeModal() {
    els.replyModal.classList.add('hidden');
    state.modalItem = null;
  }

  // Event bindings
  els.btnRefresh.addEventListener('click', () => loadItems(false));
  els.bannerClose.addEventListener('click', hideBanner);

  els.repoPickerBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setPickerOpen(!state.pickerOpen);
  });
  document.addEventListener('click', (e) => {
    if (state.pickerOpen && !els.repoPicker.contains(e.target)) {
      setPickerOpen(false);
    }
  });

  els.repoPickerSearch.addEventListener('input', () => {
    state.pickerFilter = els.repoPickerSearch.value;
    renderRepos();
  });

  els.btnRefreshRepos.addEventListener('click', async () => {
    try {
      const res = await apiFetch('/api/repos/account', { force: true });
      state.accountRepos = res.accountRepos || [];
      renderRepos();
      showBanner(`已同步 ${state.accountRepos.length} 个 GitHub 账号仓库`, 'success');
    } catch (err) {
      showBanner(`刷新仓库失败：${err.message}`, 'error');
    }
  });

  els.btnSelectOpenRepos.addEventListener('click', () => {
    const withOpen = allAvailableRepos().filter((x) => (x.openIssuesCount || 0) > 0).map((x) => x.repo);
    if (withOpen.length === 0) {
      showBanner('当前账号仓库中未检测到带未关闭数标记的仓库');
      return;
    }
    applySelectedRepos(withOpen);
  });

  els.btnSelectAllRepos.addEventListener('click', () => {
    const all = allAvailableRepos().map((x) => x.repo);
    if (all.length === 0) return;
    applySelectedRepos(all);
  });

  els.btnClearRepos.addEventListener('click', () => {
    const all = allAvailableRepos().map((x) => x.repo);
    if (all.length === 0) return;
    applySelectedRepos([state.selectedRepos[0] || all[0]]);
  });

  els.repoPickerList.addEventListener('change', (e) => {
    const input = e.target.closest('[data-repo-toggle]');
    if (!input) return;
    const repo = input.dataset.repoToggle;
    const set = new Set(state.selectedRepos);
    if (input.checked) set.add(repo);
    else set.delete(repo);
    const ordered = allAvailableRepos().map((x) => x.repo).filter((r) => set.has(r));
    applySelectedRepos(ordered);
  });

  els.repoPickerList.addEventListener('click', async (e) => {
    const delBtn = e.target.closest('[data-repo-del]');
    if (!delBtn) return;
    e.preventDefault();
    e.stopPropagation();
    const repo = delBtn.dataset.repoDel;
    try {
      const res = await apiFetch('/api/repos/remove', { repo });
      state.repos = res.repos || [];
      state.selectedRepos = res.selectedRepos || [];
      renderRepos();
      await loadItems(false);
    } catch (err) {
      showBanner(err.message, 'error');
    }
  });

  els.btnAddRepo.addEventListener('click', () => {
    setPickerOpen(false);
    els.configPanel.classList.add('hidden');
    els.addRepoPanel.classList.toggle('hidden');
    if (!els.addRepoPanel.classList.contains('hidden')) {
      els.inputRepo.focus();
    }
  });
  els.btnCancelAdd.addEventListener('click', () => els.addRepoPanel.classList.add('hidden'));
  els.btnConfirmAdd.addEventListener('click', async () => {
    const repo = els.inputRepo.value.trim();
    const localPath = els.inputLocalPath.value.trim();
    if (!repo) return;
    try {
      const res = await apiFetch('/api/repos/add', { repo, localPath });
      state.repos = res.repos || [];
      state.selectedRepos = res.selectedRepos || [];
      state.localPaths = res.localPaths || state.localPaths;
      els.inputRepo.value = '';
      els.inputLocalPath.value = '';
      els.addRepoPanel.classList.add('hidden');
      renderRepos();
      await loadItems(false);
    } catch (err) {
      showBanner(err.message, 'error');
    }
  });

  els.btnRepoConfig.addEventListener('click', () => {
    if (allAvailableRepos().length === 0) return;
    setPickerOpen(false);
    els.addRepoPanel.classList.add('hidden');
    els.configPanel.classList.toggle('hidden');
    if (!els.configPanel.classList.contains('hidden')) {
      renderConfigRepoOptions();
    }
  });
  els.cfgRepoSelect.addEventListener('change', () => {
    syncConfigFields(els.cfgRepoSelect.value);
  });
  els.btnCancelCfg.addEventListener('click', () => els.configPanel.classList.add('hidden'));
  els.btnSaveCfg.addEventListener('click', async () => {
    const targetRepo = els.cfgRepoSelect.value;
    if (!targetRepo) return;
    try {
      const res = await apiFetch('/api/repos/config', {
        repo: targetRepo,
        localPath: els.cfgLocalPath.value.trim(),
        targetVersion: els.cfgTargetVersion.value.trim(),
      });
      state.localPaths = res.localPaths || {};
      state.targetVersions = res.targetVersions || {};
      els.configPanel.classList.add('hidden');
      showBanner(`已保存 ${targetRepo} 配置`, 'success');
      await loadItems(true);
    } catch (err) {
      showBanner(err.message, 'error');
    }
  });

  els.btnRemoveRepo.addEventListener('click', async () => {
    if (state.selectedRepos.length === 0) return;
    try {
      let lastRes = null;
      for (const r of [...state.selectedRepos]) {
        lastRes = await apiFetch('/api/repos/remove', { repo: r });
      }
      if (lastRes) {
        state.repos = lastRes.repos || [];
        state.selectedRepos = lastRes.selectedRepos || [];
      }
      renderRepos();
      await loadItems(false);
    } catch (err) {
      showBanner(err.message, 'error');
    }
  });

  document.querySelectorAll('.ghip-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.ghip-tab').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.kind = btn.dataset.kind;
      loadItems(false);
    });
  });

  document.querySelectorAll('.ghip-filter').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.ghip-filter').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.filter = btn.dataset.filter;
      loadItems(false);
    });
  });

  let searchTimer = null;
  els.searchInput.addEventListener('input', () => {
    state.search = els.searchInput.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => loadItems(true), 220);
  });

  els.list.addEventListener('click', (e) => {
    const target = e.target.closest('[data-act]');
    if (!target) return;
    const act = target.dataset.act;
    const repo = target.dataset.repo;
    const num = Number(target.dataset.num);
    const task = state.tasks[itemKey(repo, num)];

    if (act === 'solve') handleSolve(repo, num);
    else if (act === 'push-reply') handlePushReply(repo, num);
    else if (act === 'cancel') handleCancel(repo, num);
    else if (act === 'reopen') handleReopen(repo, num);
    else if (act === 'open-session' || act === 'continue') {
      if (task?.sessionId && window.sidecar?.ui?.toggleConversation) {
        window.sidecar.ui.toggleConversation(task.sessionId);
      }
    } else if (act === 'direct-reply' || act === 'open-detail') {
      openReplyModal(repo, num);
    }
  });

  els.tplPills.addEventListener('click', (e) => {
    const pill = e.target.closest('[data-tpl]');
    if (!pill) return;
    state.modalTemplate = pill.dataset.tpl;
    syncTemplatePills();
    regenerateDraft();
  });
  els.btnRegenDraft.addEventListener('click', regenerateDraft);
  els.chkClose.addEventListener('change', updateSubmitBtnLabel);
  els.chkMerge.addEventListener('change', updateSubmitBtnLabel);
  els.btnCloseModal.addEventListener('click', closeModal);
  els.btnModalCancel.addEventListener('click', closeModal);

  els.btnModalVerify.addEventListener('click', async () => {
    if (!state.modalItem) return;
    const { repo, number } = state.modalItem;
    closeModal();
    await handleVerify(repo, number);
  });

  els.btnModalSendSession.addEventListener('click', async () => {
    if (!state.modalItem) return;
    const { repo, number } = state.modalItem;
    closeModal();
    await handlePushReply(repo, number);
  });

  els.btnModalSubmit.addEventListener('click', async () => {
    if (!state.modalItem) return;
    const body = els.replyBody.value.trim();
    if (!body) {
      showBanner('回复正文不能为空', 'error');
      return;
    }
    els.btnModalSubmit.disabled = true;
    try {
      const { repo, kind, number } = state.modalItem;
      await apiFetch('/api/direct-reply', {
        repo,
        kind,
        number,
        body,
        close: els.chkClose.checked,
        mergePr: kind === 'pr' && els.chkMerge.checked,
      });
      closeModal();
      showBanner(`已按 Motty 风格回复 ${repo}#${number}${els.chkClose.checked ? ' 并关闭' : ''}`, 'success');
      await loadItems(true);
    } catch (err) {
      showBanner(`回复失败：${err.message}`, 'error');
    } finally {
      els.btnModalSubmit.disabled = false;
    }
  });

  async function bootstrap() {
    try {
      if (window.sidecar?.getWorkspaceUris) {
        state.workspacePaths = await window.sidecar.getWorkspaceUris().catch(() => []);
      }
      state.projectId = await resolveHostProjectId();
      const data = await apiFetch('/api/bootstrap', { workspacePaths: state.workspacePaths });
      state.repos = data.repos || [];
      state.accountRepos = data.accountRepos || [];
      state.selectedRepos = Array.isArray(data.selectedRepos)
        ? data.selectedRepos
        : (data.selectedRepo ? [data.selectedRepo] : []);
      state.localPaths = data.localPaths || {};
      state.targetVersions = data.targetVersions || {};
      state.gitInfo = data.gitInfo || {};
      if (!data.auth?.ok) {
        showBanner('未检测到 GitHub CLI 登录状态，请在终端执行 gh auth login', 'error');
      }
      renderRepos();
      await loadItems(false);
    } catch (err) {
      showBanner(`初始化失败：${err.message}`, 'error');
    }
  }

  if (window.sidecar?.onWorkspaceChange) {
    window.sidecar.onWorkspaceChange(async (uris) => {
      state.workspacePaths = uris || [];
      const data = await apiFetch('/api/bootstrap', { workspacePaths: state.workspacePaths }).catch(() => null);
      if (data?.detected?.repo && !state.repos.includes(data.detected.repo)) {
        state.repos = data.repos || state.repos;
        state.selectedRepos = data.selectedRepos || state.selectedRepos;
        state.localPaths = data.localPaths || state.localPaths;
        renderRepos();
      }
    });
  }

  setInterval(() => {
    const hasActive = Object.values(state.tasks).some((t) => t && (t.status === 'running' || t.status === 'pushing'));
    if (hasActive && !state.loading) {
      loadItems(true);
    }
  }, 4500);

  bootstrap();
})();
