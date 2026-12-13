import { isRateLimitError, shouldPollTask } from '../core/polling.mjs';

export function fuzzyScoreRepo(repo, rawQuery) {
  const query = String(rawQuery || '').trim().toLowerCase();
  if (!query) return 1;
  const full = String(repo || '').toLowerCase();
  const name = full.split('/')[1] || full;
  const tokens = query.split(/\s+/).filter(Boolean);
  let total = 0;

  function scoreToken(target, token) {
    if (!token) return 0;
    if (target === token) return 120;
    if (target.startsWith(token)) return 100 - Math.min(20, target.length - token.length);
    const subIdx = target.indexOf(token);
    if (subIdx >= 0) {
      const boundary = subIdx === 0 || /[-_/.]/.test(target[subIdx - 1]);
      return (boundary ? 85 : 68) - Math.min(20, subIdx);
    }
    let ti = 0;
    let score = 0;
    let streak = 0;
    for (let i = 0; i < target.length && ti < token.length; i++) {
      if (target[i] === token[ti]) {
        const boundary = i === 0 || /[-_/.]/.test(target[i - 1]);
        score += boundary ? 14 : 6;
        if (streak > 0) score += 4;
        streak++;
        ti++;
      } else {
        streak = 0;
      }
    }
    if (ti < token.length) return 0;
    return Math.max(10, score - Math.min(15, target.length - token.length));
  }

  for (const token of tokens) {
    const sName = token.includes('/') ? 0 : scoreToken(name, token) * 1.25;
    const sFull = scoreToken(full, token);
    const best = Math.max(sName, sFull);
    if (best <= 0) return 0;
    total += best;
  }
  return total;
}

export function draftStore() {
  const drafts = new Map();
  return {
    open(viewer, { repo, kind, number }) {
      const key = JSON.stringify([viewer, repo, kind, number]);
      if (!drafts.has(key)) {
        let revision = 0;
        drafts.set(key, {
          body: '',
          edited: false,
          edit(body) { revision++; this.body = body; this.edited = true; },
          request() {
            const ticket = ++revision;
            return (body) => {
              if (revision !== ticket) return false;
              this.body = body;
              this.edited = false;
              return true;
            };
          },
        });
      }
      return drafts.get(key);
    },
  };
}

function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children.filter(c => c !== undefined && c !== null && c !== false));
  return node;
}

function appendNodes(parent, ...children) {
  parent.append(...children.filter(c => c !== undefined && c !== null && c !== false));
}

function replaceNodes(parent, ...children) {
  parent.replaceChildren(...children.filter(c => c !== undefined && c !== null && c !== false));
}

function safeHttpsUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
    if (u.hostname.toLowerCase() === 'private-user-images.githubusercontent.com') {
      const m = u.pathname.match(/^\/\d+\/\d+-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\.[a-z0-9]+)?$/i);
      if (m) return `https://github.com/user-attachments/assets/${m[1]}`;
    }
    return u.toString();
  } catch {
    return '';
  }
}

function extractHtmlImgAttrs(tag) {
  const srcMatch = tag.match(/\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s"'=<>`]+))/i);
  const altMatch = tag.match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  const src = safeHttpsUrl(srcMatch?.[1] || srcMatch?.[2] || srcMatch?.[3] || '');
  const alt = altMatch?.[1] || altMatch?.[2] || '图片';
  return src ? { src, alt } : null;
}

function svgIcon(paths, size = 14) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  for (const [kind, attrs] of paths) {
    const child = document.createElementNS(ns, kind);
    for (const [k, v] of Object.entries(attrs)) child.setAttribute(k, String(v));
    svg.append(child);
  }
  return svg;
}

const ICONS = {
  refresh: () => svgIcon([
    ['path', { d: 'M21 12a9 9 0 1 1-2.64-6.36' }],
    ['polyline', { points: '21 3 21 9 15 9' }],
  ]),
  settings: () => svgIcon([
    ['circle', { cx: 12, cy: 12, r: 3 }],
    ['path', { d: 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z' }],
  ]),
  dock: () => svgIcon([
    ['rect', { x: 3, y: 4, width: 18, height: 16, rx: 2 }],
    ['line', { x1: 15, y1: 4, x2: 15, y2: 20 }],
  ]),
  close: () => svgIcon([
    ['line', { x1: 18, y1: 6, x2: 6, y2: 18 }],
    ['line', { x1: 6, y1: 6, x2: 18, y2: 18 }],
  ]),
  chevron: () => svgIcon([['polyline', { points: '6 9 12 15 18 9' }]], 12),
  search: () => svgIcon([
    ['circle', { cx: 11, cy: 11, r: 7 }],
    ['line', { x1: 21, y1: 21, x2: 16.65, y2: 16.65 }],
  ], 13),
  brand: () => svgIcon([
    ['circle', { cx: 12, cy: 5, r: 2.5 }],
    ['line', { x1: 12, y1: 7.5, x2: 12, y2: 20 }],
    ['path', { d: 'M6 13a6 6 0 0 0 12 0' }],
    ['line', { x1: 9, y1: 11, x2: 15, y2: 11 }],
  ], 15),
};

const field = (labelText, control) => el('div', 'pp-field', el('label', 'pp-label', labelText), control);
const input = (value = '', placeholder = '', cls = 'pp-input') => Object.assign(el('input', cls), { value: value || '', placeholder });
function select(options, value, cls = 'pp-select') {
  const control = el('select', cls);
  for (const [id, name] of options) control.add(new Option(name, id));
  if (value !== undefined) control.value = value;
  return control;
}

const TEMPLATES = [
  ['bug', 'Bug 修复'],
  ['feature', '功能实现'],
  ['pr-en', 'PR(EN)'],
  ['pr-zh', 'PR(ZH)'],
  ['need-info', '补充信息'],
];

const STATUS_META = {
  dispatching: { text: '投递中', cls: 'running', pulse: true },
  running: { text: '处理中', cls: 'running', pulse: true },
  review: { text: '待审阅', cls: 'review' },
  pushing: { text: '收尾中', cls: 'running', pulse: true },
  closed: { text: '已关闭', cls: 'closed' },
  pr_submitted: { text: '已提 PR', cls: 'green' },
  failed: { text: '失败', cls: 'error' },
  cancelled: { text: '已取消', cls: 'muted' },
  unknown: { text: '待核查', cls: 'review' },
};

function safeHexColor(hex) {
  const clean = String(hex || '').replace(/^#/, '');
  return /^[0-9a-fA-F]{6}$/.test(clean) ? `#${clean}` : '';
}

function formatRelTime(iso) {
  const ts = Date.parse(iso || '');
  if (!ts) return '';
  const mins = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (mins < 1) return '刚刚';
  if (mins < 60) return `${mins}m 前`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h 前`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d 前`;
  return new Date(ts).toISOString().slice(0, 10);
}

export function mountPanel(root, host) {
  const drafts = draftStore();
  const api = host.api;

  let kind = 'issue';
  let filter = 'open';
  let data = {
    repos: [], accountRepos: [], selectedRepos: [], localPaths: {}, targetVersions: {}, repoConfigs: {},
    replyStyles: [], defaultReplyStyleId: 'motty', tasks: {}, items: [], errors: [], viewer: '', auth: { ok: false },
  };
  let generation = 0;
  let modalGeneration = 0;
  let searchTimer;
  let bannerTimer;
  let disposed = false;
  let pickerOpen = false;
  let settingsOpen = false;

  const bannerText = el('span', 'pp-banner-text');
  const banner = el('div', 'pp-banner hidden', bannerText);
  const bannerClose = el('button', 'pp-icon-btn sm', ICONS.close());
  bannerClose.type = 'button';
  bannerClose.title = '关闭提示';
  bannerClose.onclick = () => banner.classList.add('hidden');
  banner.append(bannerClose);

  const list = el('section', 'pp-list');
  const settings = el('section', 'pp-drawer hidden');
  const pickerWrap = el('div', 'pp-picker-wrap');
  const pickerBtnLabel = el('span', 'pp-picker-label', '选择仓库');
  const pickerBtn = el('button', 'pp-picker-trigger', pickerBtnLabel, ICONS.chevron());
  pickerBtn.type = 'button';
  const pickerMenu = el('div', 'pp-picker-menu hidden');
  pickerWrap.append(pickerBtn, pickerMenu);

  const search = input('', '搜索编号、标题、作者或标签…', 'pp-search-input');
  search.type = 'search';
  const searchWrap = el('div', 'pp-search-wrap', ICONS.search(), search);

  function notify(message, type = 'info') {
    const modalBanner = root.querySelector('dialog[open] .pp-modal-output');
    if (modalBanner) {
      modalBanner.textContent = message;
      modalBanner.dataset.type = type;
      modalBanner.classList.toggle('hidden', !message);
      return;
    }
    bannerText.textContent = message || '';
    banner.dataset.type = type;
    banner.classList.toggle('hidden', !message);
    clearTimeout(bannerTimer);
    if (message && type !== 'error') {
      bannerTimer = setTimeout(() => banner.classList.add('hidden'), 4500);
    }
  }
  const fail = (error) => notify(error?.message || String(error || '操作失败'), 'error');

  function button(label, action, variant = 'secondary', { lock = true } = {}) {
    const cls = variant === true ? 'primary' : variant === false ? 'secondary' : variant;
    const node = el('button', `pp-btn ${cls}`);
    node.type = 'button';
    if (typeof label === 'string') node.textContent = label;
    else node.append(label);
    node.onclick = async (event) => {
      event?.stopPropagation?.();
      if (!lock) {
        try { await action(); } catch (error) { fail(error); }
        return;
      }
      node.disabled = true;
      try { await action(); } catch (error) { fail(error); } finally { node.disabled = false; }
    };
    return node;
  }

  function iconButton(iconNode, title, action) {
    const node = el('button', 'pp-icon-btn', iconNode);
    node.type = 'button';
    node.title = title;
    node.setAttribute('aria-label', title);
    node.onclick = async () => {
      node.disabled = true;
      try { await action(node); } catch (error) { fail(error); } finally { node.disabled = false; }
    };
    return node;
  }

  function modal(title, subtitle = '') {
    const dialog = el('dialog', 'pp-modal');
    const closeBtn = iconButton(ICONS.close(), '关闭', () => dialog.close());
    const headText = el('div', 'pp-modal-title-group',
      el('div', 'pp-modal-title', title),
      subtitle ? el('div', 'pp-modal-sub', subtitle) : null
    );
    const out = el('div', 'pp-modal-output hidden');
    const bodyWrap = el('div', 'pp-modal-body');
    dialog.append(el('div', 'pp-modal-header', headText, closeBtn), out, bodyWrap);
    dialog.onclose = () => dialog.remove();
    dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
    root.append(dialog);
    dialog.showModal();
    return { dialog, body: bodyWrap };
  }

  function confirmAction(message, accept = '确认', reject = '取消') {
    return new Promise((resolve) => {
      const { dialog, body } = modal('确认操作');
      body.append(
        el('p', 'pp-confirm-text', message),
        el('div', 'pp-modal-footer',
          button(reject, () => dialog.close(), 'ghost'),
          button(accept, () => dialog.close('yes'), 'primary')
        )
      );
      dialog.addEventListener('close', () => resolve(dialog.returnValue === 'yes'));
    });
  }

  function styleOptions() {
    return (data.replyStyles || []).map(style => [
      style.id,
      style.id === data.defaultReplyStyleId && style.name !== '默认'
        ? `${style.name}（全局默认）`
        : style.name,
    ]);
  }

  function manageStyles() {
    if (!data.replyStyles?.length) {
      notify('暂无可用的风格预设，请先刷新', 'error');
      return;
    }
    const { dialog, body } = modal('回复风格管理', '内置预设只读，可复制为多套自定义预设并按仓库绑定');
    const area = el('div', 'pp-style-editor');
    body.append(area);

    function show(id, copy = false) {
      const preset = data.replyStyles.find(s => s.id === id) || data.replyStyles[0];
      if (!preset) return;
      const choices = select(styleOptions(), preset.id);
      choices.onchange = () => show(choices.value);
      const locked = preset.builtin && !copy;

      const name = input(preset.name + (copy ? ' 副本' : ''), '预设名称');
      const description = input(preset.description, '一句话描述（可选）');
      const text = el('textarea', 'pp-textarea');
      text.rows = 8;
      name.readOnly = description.readOnly = text.readOnly = locked;

      const values = { guide: preset.guide || '', ...(preset.templates || {}) };
      const pills = el('div', 'pp-pills');
      let active = 'guide';
      text.value = values.guide;
      text.oninput = () => { values[active] = text.value; };

      for (const [k, label] of [['guide', 'Agent 规范'], ...TEMPLATES]) {
        const pill = button(label, () => {
          active = k;
          for (const c of pills.children) c.classList.remove('active');
          pill.classList.add('active');
          text.value = values[k] || '';
        }, 'pill');
        if (k === active) pill.classList.add('active');
        pills.append(pill);
      }

      const hint = el('div', 'pp-var-hint',
        '可用变量：{{sha}}  {{version}}  {{version_clause}}  {{number}}  {{repo}}  {{title}}  {{root_cause}}  {{fix_summary}}  {{implementation}}');

      const update = async (path, args) => {
        const response = await api('/styles/' + path, args);
        Object.assign(data, response);
        show(response.style?.id || data.defaultReplyStyleId);
        renderSettings();
        notify('风格预设已更新', 'success');
      };

      const footer = el('div', 'pp-modal-footer');
      footer.append(button('复制为自定义', () => show(preset.id, true), 'ghost'));
      if (!copy) footer.append(button('设为全局默认', () => update('default', { id: preset.id }), 'secondary'));
      if (!locked && !copy) {
        footer.append(button('删除', async () => {
          if (await confirmAction(`删除自定义预设「${preset.name}」并清空引用它的仓库配置？`, '删除', '取消')) {
            await update('delete', { id: preset.id });
          }
        }, 'danger'));
      }
      if (!locked) {
        footer.append(button('保存预设', () => {
          const { guide, ...templates } = values;
          return update('save', {
            id: copy ? undefined : preset.id,
            guide,
            templates,
            name: name.value,
            description: description.value,
          });
        }, 'primary'));
      }

      const topBadge = locked ? el('span', 'pp-badge muted', '内置只读') : el('span', 'pp-badge review', copy ? '新建副本' : '自定义');
      area.replaceChildren(
        el('div', 'pp-row-between', el('span', 'pp-label', '选择预设'), topBadge),
        choices,
        el('div', 'pp-grid-2', field('名称', name), field('简介', description)),
        pills,
        text,
        hint,
        footer
      );
    }

    show(data.defaultReplyStyleId);
  }

  function renderSettings() {
    const repos = [...new Set([...(data.selectedRepos || []), ...(data.repos || []), ...(data.accountRepos || []).map(e => e.repo)])];
    const repoSel = select(repos.map(slug => [slug, slug]));
    const details = el('div', 'pp-stack');

    function edit() {
      const slug = repoSel.value;
      const config = data.repoConfigs?.[slug] || {};
      const pathInput = input(data.localPaths?.[slug], '/path/to/repo');
      const versionInput = input(data.targetVersions?.[slug], '留空写「下个版本」，填 - 省略');
      const forkInput = input(config.forkRepo, '可选，例如 username/repo');
      const meta = data.meta?.[slug] || (data.accountRepos || []).find(e => e.repo === slug);
      const detectedLabel = meta ? (meta.canPush ? '维护者' : '贡献者') : '待识别';
      const roleSel = select([
        ['auto', `自动识别（当前：${detectedLabel}）`],
        ['maintainer', '维护者模式'],
        ['contributor', '贡献者模式'],
      ], config.roleMode || 'auto');
      const styleSel = select([['', '跟随全局默认'], ...styleOptions()], config.replyStyleId || '');
      const locateBox = el('div', 'pp-locate-list hidden');

      const locateBtn = button('自动查找', async () => {
        locateBox.classList.add('hidden');
        locateBox.replaceChildren();
        const res = await api('/repos/locate', { repo: slug, workspacePaths: await host.paths?.() || [] });
        const matches = res.matches || [];
        if (res.forkRepo && !forkInput.value.trim()) forkInput.value = res.forkRepo;
        if (!matches.length) {
          notify(res.forkRepo
            ? `未找到本地目录，但已自动填入个人 Fork：${res.forkRepo}`
            : `未在本机常见目录找到匹配 ${slug} 的 Git 仓库，请手动填写路径`, res.forkRepo ? 'success' : 'info');
          return;
        }
        if (matches.length === 1) {
          pathInput.value = matches[0].localPath;
          const fk = matches[0].forkRepo || res.forkRepo;
          if (fk) forkInput.value = fk;
          notify(`已自动找到：${matches[0].localPath}${matches[0].branch ? `（${matches[0].branch}）` : ''}${fk ? ` · Fork: ${fk}` : ''}，点「保存配置」生效`, 'success');
          return;
        }
        locateBox.append(el('div', 'pp-muted-xs', `找到 ${matches.length} 个匹配目录，点击选用：`));
        for (const m of matches) {
          const fk = m.forkRepo || res.forkRepo;
          locateBox.append(button(
            `${m.localPath}${m.branch ? ` · ${m.branch}` : ''}${fk ? ` (Fork: ${fk})` : ''}`,
            () => {
              pathInput.value = m.localPath;
              if (fk) forkInput.value = fk;
              locateBox.classList.add('hidden');
              notify(`已填入 ${m.localPath}${fk ? ` 与 Fork: ${fk}` : ''}，点「保存配置」生效`, 'success');
            },
            'ghost'
          ));
        }
        locateBox.classList.remove('hidden');
      }, 'secondary');

      const styleField = field('回复风格', styleSel);
      const versionField = field('目标版本', versionInput);
      const forkField = field('个人 Fork', forkInput);
      const maintainerRow = el('div', 'pp-grid-2', styleField, versionField);
      const topRow = el('div', 'pp-grid-2', field('工作模式', roleSel), forkField);

      function syncRoleFields() {
        const isContributor = roleSel.value === 'contributor' || (roleSel.value === 'auto' && meta && !meta.canPush);
        maintainerRow.classList.toggle('hidden', isContributor);
        forkField.classList.toggle('hidden', roleSel.value === 'maintainer' || (roleSel.value === 'auto' && meta?.canPush));
      }
      roleSel.onchange = syncRoleFields;
      syncRoleFields();

      details.replaceChildren(
        el('div', 'pp-field',
          el('label', 'pp-label', '本地仓库目录'),
          el('div', 'pp-input-row', pathInput, locateBtn),
          locateBox
        ),
        topRow,
        maintainerRow,
        el('div', 'pp-drawer-actions',
          button('管理回复风格预设…', manageStyles, 'ghost'),
          button('保存配置', async () => {
            Object.assign(data, await api('/repos/config', {
              repo: slug,
              roleMode: roleSel.value,
              forkRepo: forkInput.value,
              localPath: pathInput.value,
              targetVersion: versionInput.value,
              replyStyleId: styleSel.value,
            }));
            settingsOpen = false;
            settings.classList.add('hidden');
            notify(`已保存 ${slug} 配置`, 'success');
            await refresh();
          }, 'primary')
        )
      );
    }

    repoSel.onchange = edit;
    if (repos.length) edit();
    else {
      details.replaceChildren(
        el('div', 'pp-empty-inline', '请先添加或勾选一个 GitHub 仓库'),
        el('div', 'pp-drawer-actions', button('管理回复风格预设…', manageStyles, 'secondary'))
      );
    }

    const head = el('div', 'pp-drawer-head',
      el('span', 'pp-drawer-title', '仓库与风格配置'),
      iconButton(ICONS.close(), '收起配置', () => { settingsOpen = false; settings.classList.add('hidden'); })
    );
    replaceNodes(settings, head, repos.length ? field('目标仓库', repoSel) : null, details);
  }

  function pickerSummaryText() {
    const sel = data.selectedRepos || [];
    if (!sel.length) return '选择仓库…';
    if (sel.length === 1) return sel[0];
    return `${sel[0].split('/')[1] || sel[0]} 等 ${sel.length} 个仓库`;
  }

  function setPickerOpen(open) {
    pickerOpen = open;
    pickerMenu.classList.toggle('hidden', !open);
    pickerBtn.classList.toggle('open', open);
    if (open) renderPickerMenu();
  }

  function renderPickerMenu() {
    const searchInput = input('', '模糊搜索仓库，或输入 owner/repo / URL…', 'pp-input sm');
    const optionsList = el('div', 'pp-picker-list');
    const selected = new Set(data.selectedRepos || []);
    const accountMap = new Map((data.accountRepos || []).map(e => [e.repo, e]));
    const repos = [...new Set([...(data.repos || []), ...(data.accountRepos || []).map(e => e.repo)])];
    const quickCount = el('span', 'pp-muted-xs', `已选 ${selected.size} 个`);
    let remoteResults = [];
    let remoteLoading = false;
    let remoteError = '';
    let remoteTicket = 0;
    let remoteTimer;

    const save = async (route, args) => {
      clearTimeout(remoteTimer);
      Object.assign(data, await api(route, args));
      pickerBtnLabel.textContent = pickerSummaryText();
      setPickerOpen(false);
      await refresh();
    };

    const looksLikeDirectSlug = (value) => {
      const s = value.trim();
      return /^[\w][\w.-]*\/[\w.-]+$/.test(s) || /^https?:\/\/github\.com\/|^git@github\.com:/i.test(s);
    };

    const addBtn = button('添加', () => {
      const val = searchInput.value.trim();
      if (!val) return;
      if (looksLikeDirectSlug(val)) return save('/repos/add', { repo: val });
      return triggerRemoteSearch(val, true);
    }, 'secondary');

    function updateCount() {
      quickCount.textContent = `已选 ${selected.size} 个`;
    }

    function draw() {
      optionsList.replaceChildren();
      const q = searchInput.value.trim();
      addBtn.textContent = looksLikeDirectSlug(q) ? '添加' : '搜远端';

      const scored = repos
        .map(repo => ({ repo, score: fuzzyScoreRepo(repo, q) }))
        .filter(entry => entry.score > 0);
      if (q) scored.sort((a, b) => b.score - a.score || a.repo.localeCompare(b.repo));

      if (scored.length) {
        for (const { repo } of scored) {
          const acc = accountMap.get(repo);
          const box = el('input', 'pp-checkbox');
          box.type = 'checkbox';
          box.checked = selected.has(repo);
          box.onchange = () => {
            if (box.checked) selected.add(repo);
            else selected.delete(repo);
            updateCount();
          };
          const nameSpan = el('span', 'pp-repo-name', repo);
          nameSpan.title = repo;
          const left = el('label', 'pp-repo-check', box, nameSpan);
          const right = el('div', 'pp-repo-right');
          if (acc && acc.openIssuesCount > 0) {
            right.append(el('span', 'pp-count-pill', String(acc.openIssuesCount)));
          }
          if ((data.repos || []).includes(repo)) {
            right.append(button('移除', () => save('/repos/remove', { repo }), 'link-danger'));
          }
          optionsList.append(el('div', 'pp-repo-row', left, right));
        }
      } else if (!remoteLoading && !remoteResults.length) {
        optionsList.append(el('div', 'pp-empty-inline', q ? '本地/账号仓库无匹配，正在或可点击「搜远端」查找 GitHub 仓库' : '暂无仓库'));
      }

      if (q.length >= 1) {
        const localSet = new Set(repos.map(r => r.toLowerCase()));
        const merged = [];
        const seen = new Set(localSet);
        for (const item of remoteResults) {
          const k = item.repo.toLowerCase();
          if (seen.has(k)) continue;
          seen.add(k);
          merged.push(item);
        }
        const cachedMatches = (data.recentRemoteRepos || [])
          .filter(item => !seen.has(item.repo.toLowerCase()))
          .map(item => ({ item, score: fuzzyScoreRepo(item.repo, q) }))
          .filter(entry => entry.score > 0)
          .sort((a, b) => b.score - a.score)
          .map(entry => entry.item);
        for (const item of cachedMatches) {
          seen.add(item.repo.toLowerCase());
          merged.push(item);
        }
        if (remoteLoading || merged.length || remoteError) {
          optionsList.append(el('div', 'pp-picker-section-title',
            remoteLoading ? '正在搜索 GitHub 仓库…' : remoteError ? `远端搜索受限：${remoteError}` : 'GitHub 远端仓库'
          ));
        }
        for (const item of merged) {
          const info = el('div', 'pp-remote-info',
            el('div', 'pp-remote-head',
              el('span', 'pp-repo-name', item.repo),
              item.stars > 0 ? el('span', 'pp-count-pill', `★ ${item.stars >= 1000 ? (item.stars / 1000).toFixed(1) + 'k' : item.stars}`) : null
            ),
            item.description ? el('div', 'pp-remote-desc', item.description) : null
          );
          optionsList.append(el('div', 'pp-repo-row remote',
            info,
            button('添加', () => save('/repos/add', { repo: item.repo }), 'link')
          ));
        }
      }
    }

    async function triggerRemoteSearch(q, immediate = false) {
      clearTimeout(remoteTimer);
      const query = String(q || '').trim();
      if (query.length < 2 || looksLikeDirectSlug(query) || !data.auth?.ok) {
        remoteLoading = false;
        remoteError = '';
        remoteResults = [];
        draw();
        return;
      }
      const run = async () => {
        const ticket = ++remoteTicket;
        remoteLoading = true;
        remoteError = '';
        draw();
        try {
          const res = await api('/repos/search', { query, perPage: 8 });
          if (res.recentRemoteRepos) data.recentRemoteRepos = res.recentRemoteRepos;
          if (ticket !== remoteTicket || !pickerOpen) return;
          remoteResults = res.items || [];
        } catch (err) {
          if (ticket !== remoteTicket || !pickerOpen) return;
          remoteResults = [];
          remoteError = err.message || '搜索失败';
        } finally {
          if (ticket === remoteTicket && pickerOpen) {
            remoteLoading = false;
            draw();
          }
        }
      };
      if (immediate) return run();
      remoteTimer = setTimeout(run, 350);
    }

    searchInput.oninput = () => {
      draw();
      triggerRemoteSearch(searchInput.value, false);
    };
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && searchInput.value.trim()) {
        if (looksLikeDirectSlug(searchInput.value)) save('/repos/add', { repo: searchInput.value.trim() }).catch(fail);
        else triggerRemoteSearch(searchInput.value, true);
      }
    });
    draw();

    const quickBar = el('div', 'pp-picker-quick',
      quickCount,
      el('div', 'pp-picker-quick-btns',
        button('全选', () => { repos.forEach(r => selected.add(r)); updateCount(); draw(); }, 'link'),
        button('有待办', () => {
          selected.clear();
          (data.accountRepos || []).filter(e => e.openIssuesCount > 0).forEach(e => selected.add(e.repo));
          updateCount();
          draw();
        }, 'link'),
        button('清空', () => { selected.clear(); updateCount(); draw(); }, 'link')
      )
    );

    pickerMenu.replaceChildren(
      el('div', 'pp-picker-add', searchInput, addBtn),
      quickBar,
      optionsList,
      el('div', 'pp-picker-footer',
        button('取消', () => { clearTimeout(remoteTimer); setPickerOpen(false); }, 'ghost'),
        button('应用选择', () => save('/repos/select-multi', { repos: [...selected] }), 'primary')
      )
    );
    setTimeout(() => searchInput.focus(), 0);
  }

  function renderPicker() {
    pickerBtnLabel.textContent = pickerSummaryText();
    if (pickerOpen) renderPickerMenu();
  }

  pickerBtn.onclick = (e) => {
    e.stopPropagation();
    setPickerOpen(!pickerOpen);
  };
  const onDocClick = (e) => {
    const inside = e.composedPath?.().includes(pickerWrap) || pickerWrap.contains(e.target);
    if (pickerOpen && !inside) setPickerOpen(false);
  };
  document.addEventListener('click', onDocClick);

  async function reply(ref) {
    const ticket = ++modalGeneration;
    const info = await api('/detail', { ...ref, close: false });
    if (ticket !== modalGeneration || info.viewer !== data.viewer || disposed) return;
    const { detail, allowedActions } = info;
    const { dialog, body } = modal(`#${ref.number} ${detail.title}`, `${ref.repo} · ${ref.kind === 'pr' ? 'Pull Request' : 'Issue'}`);

    if (info.pendingDirect) {
      const pending = info.pendingDirect;
      const actionText = pending.mergePr ? '合并后评论' : pending.closeOnly ? '直接关闭（不评论）' : pending.close ? '评论后关闭' : '仅评论';
      body.append(el('div', 'pp-notice amber',
        el('div', 'pp-notice-title', `检测到上次未完成的直发操作（${actionText}）`),
        el('pre', 'pp-pre sm', pending.body),
        button('续做未完成步骤', async () => {
          if (!await confirmAction(`核查 ${ref.repo}#${ref.number}，继续执行「${actionText}」？`)) return;
          await api('/direct-reply', { ...ref, ...pending });
          drafts.open(info.viewer, ref).request()('');
          dialog.close();
          notify('已补完未完成步骤', 'success');
          await refresh();
        }, 'primary')
      ));
    }

    function openLightbox(src, alt, origUrl) {
      const { body: lbBody } = modal(alt || '图片预览', origUrl ? '点击右上角或 Esc 关闭' : '');
      const fullImg = el('img', 'pp-lightbox-img');
      fullImg.src = src;
      fullImg.alt = alt || '图片';
      fullImg.referrerPolicy = 'no-referrer';
      const link = origUrl ? el('a', 'pp-btn ghost pp-lightbox-link', '在浏览器打开原图 ↗') : null;
      if (link) {
        link.href = origUrl;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
      }
      appendNodes(lbBody, el('div', 'pp-lightbox-stage', fullImg), link ? el('div', 'pp-modal-footer', link) : null);
    }

    function makeImageNode(url, alt = '图片') {
      const wrap = el('div', 'pp-md-img-wrap');
      const img = el('img', 'pp-md-img');
      img.alt = alt || '图片';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      img.title = '点击查看大图';
      let triedProxy = false;
      const showFallback = () => {
        const a = el('a', 'pp-md-img-fallback', `🖼 ${alt && alt !== 'image' ? alt : '查看图片'} ↗`);
        a.href = url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        wrap.replaceChildren(a);
      };
      img.onerror = async () => {
        if (triedProxy) return showFallback();
        triedProxy = true;
        try {
          const res = await api('/image', { url });
          if (res?.dataUrl) {
            img.src = res.dataUrl;
            return;
          }
        } catch {}
        showFallback();
      };
      img.onclick = () => openLightbox(img.currentSrc || img.src, alt, url);
      img.src = url;
      wrap.append(img);
      return wrap;
    }

    function appendInline(parent, text) {
      const tokenRe = /<img\b[^>]*>|!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)|`([^`\n]+)`|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\*\*([^*\n]+)\*\*|(https?:\/\/[^\s<>)\]]+)/gi;
      let last = 0;
      let m;
      while ((m = tokenRe.exec(text)) !== null) {
        if (m.index > last) parent.append(document.createTextNode(text.slice(last, m.index)));
        if (m[0].toLowerCase().startsWith('<img')) {
          const parsed = extractHtmlImgAttrs(m[0]);
          if (parsed) parent.append(makeImageNode(parsed.src, parsed.alt));
          else parent.append(document.createTextNode(m[0]));
        } else if (m[2]) {
          const src = safeHttpsUrl(m[2]);
          if (src) parent.append(makeImageNode(src, m[1] || '图片'));
          else parent.append(document.createTextNode(m[0]));
        } else if (m[3]) {
          parent.append(el('code', 'pp-md-inline-code', m[3]));
        } else if (m[5]) {
          const href = safeHttpsUrl(m[5]);
          if (href) {
            const a = el('a', 'pp-md-link', m[4]);
            a.href = href;
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            parent.append(a);
          } else {
            parent.append(document.createTextNode(m[0]));
          }
        } else if (m[6]) {
          parent.append(el('strong', '', m[6]));
        } else if (m[7]) {
          const rawUrl = m[7].replace(/[.,;:!?]+$/, '');
          const trail = m[7].slice(rawUrl.length);
          const href = safeHttpsUrl(rawUrl);
          if (href) {
            const label = rawUrl.length > 56 ? rawUrl.slice(0, 53) + '…' : rawUrl;
            const a = el('a', 'pp-md-link', label);
            a.href = href;
            a.title = rawUrl;
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            parent.append(a);
            if (trail) parent.append(document.createTextNode(trail));
          } else {
            parent.append(document.createTextNode(m[0]));
          }
        }
        last = tokenRe.lastIndex;
      }
      if (last < text.length) parent.append(document.createTextNode(text.slice(last)));
    }

    function renderRichMarkdown(raw) {
      const container = el('div', 'pp-md');
      const lines = String(raw || '').replace(/\r\n/g, '\n').split('\n');
      let i = 0;
      let paraLines = [];
      const flushPara = () => {
        if (!paraLines.length) return;
        const p = el('div', 'pp-md-p');
        paraLines.forEach((ln, idx) => {
          if (idx > 0) p.append(document.createElement('br'));
          appendInline(p, ln);
        });
        container.append(p);
        paraLines = [];
      };
      while (i < lines.length) {
        const line = lines[i];
        const trimmed = line.trim();
        if (!trimmed) {
          flushPara();
          i++;
          continue;
        }
        if (/^```/.test(trimmed)) {
          flushPara();
          const codeLines = [];
          i++;
          while (i < lines.length && !/^```/.test(lines[i].trim())) {
            codeLines.push(lines[i]);
            i++;
          }
          if (i < lines.length) i++;
          container.append(el('pre', 'pp-md-code', el('code', '', codeLines.join('\n'))));
          continue;
        }
        if (/^>\s?/.test(trimmed)) {
          flushPara();
          const qLines = [];
          while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
            qLines.push(lines[i].trim().replace(/^>\s?/, ''));
            i++;
          }
          const bq = el('blockquote', 'pp-md-quote');
          bq.append(renderRichMarkdown(qLines.join('\n')));
          container.append(bq);
          continue;
        }
        if (/^<img\b[^>]*>$/i.test(trimmed)) {
          flushPara();
          const parsed = extractHtmlImgAttrs(trimmed);
          if (parsed) container.append(makeImageNode(parsed.src, parsed.alt));
          i++;
          continue;
        }
        const heading = trimmed.match(/^(#{1,4})\s+(.+)$/);
        if (heading) {
          flushPara();
          const h = el('div', `pp-md-h h${heading[1].length}`);
          appendInline(h, heading[2]);
          container.append(h);
          i++;
          continue;
        }
        const bullet = trimmed.match(/^(?:[-*+]|\d+\.)\s+(.+)$/);
        if (bullet) {
          flushPara();
          const li = el('div', 'pp-md-li');
          li.append(el('span', 'pp-md-bullet', '•'));
          const span = el('span', 'pp-md-li-body');
          appendInline(span, bullet[1]);
          li.append(span);
          container.append(li);
          i++;
          continue;
        }
        paraLines.push(line);
        i++;
      }
      flushPara();
      return container;
    }

    function makeMessageCard({ author, createdAt, text, isOp = false }) {
      const head = el('div', 'pp-msg-head',
        el('span', 'pp-msg-author', `@${author || 'unknown'}`),
        isOp ? el('span', 'pp-msg-tag', '作者') : null,
        createdAt ? el('span', 'pp-msg-time', formatRelTime(createdAt)) : null
      );
      return el('div', `pp-msg-card${isOp ? ' op' : ''}`, head, renderRichMarkdown(text || '（正文为空）'));
    }

    const threadWrap = el('div', 'pp-thread-scroll');
    threadWrap.append(makeMessageCard({
      author: detail.author?.login,
      createdAt: detail.createdAt,
      text: detail.body || '（正文为空）',
      isOp: true,
    }));
    for (const c of detail.comments || []) {
      threadWrap.append(makeMessageCard({
        author: c.author,
        createdAt: c.createdAt,
        text: c.body,
        isOp: c.author && detail.author?.login && c.author.toLowerCase() === detail.author.login.toLowerCase(),
      }));
    }
    const contextDetails = el('details', 'pp-discussion',
      el('summary', 'pp-collapse-summary', `查看原文与讨论（${detail.comments.length} 条评论）`),
      threadWrap
    );

    const isMaintainer = allowedActions.workflowRole === 'maintainer';
    const draft = drafts.open(info.viewer, ref);
    const bodyArea = el('textarea', 'pp-textarea');
    bodyArea.rows = 8;
    bodyArea.placeholder = '输入回复正文…';
    bodyArea.value = draft.edited ? draft.body : (isMaintainer ? info.replyDraft : '');
    bodyArea.oninput = () => draft.edit(bodyArea.value);

    const choices = [['comment', '仅发表评论']];
    if (allowedActions.close) {
      choices.push(['close', ref.kind === 'pr' ? '评论后关闭 PR' : '评论后关闭 Issue']);
      choices.push(['close-only', ref.kind === 'pr' ? '直接关闭 PR（不评论）' : '直接关闭 Issue（不评论）']);
    }
    if (allowedActions.mergePr) choices.push(['merge', 'Squash 合并后评论']);
    const modeSel = select(choices);
    const versionInput = input(info.targetVersion, '留空写「下个版本」，填 - 省略');
    const shaInput = input(info.matchedSha, '短 SHA，如 bbfc367');
    const tplSel = select(TEMPLATES, info.suggestedTemplate);
    const styleSel = select([['', '跟随仓库风格'], ...styleOptions()]);

    const buildArgs = () => ({
      ...ref,
      item: { repo: ref.repo, kind: ref.kind, number: ref.number, title: detail.title, state: detail.state, merged: detail.merged, labels: detail.labels },
      workflowRole: allowedActions.workflowRole,
      close: modeSel.value === 'close' || modeSel.value === 'close-only',
      closeOnly: modeSel.value === 'close-only',
      mergePr: modeSel.value === 'merge',
      template: tplSel.value,
      shortSha: shaInput.value,
      targetVersion: versionInput.value,
      overrideStyleId: styleSel.value,
    });

    const bodyField = field('回复正文', bodyArea);
    const submitBtn = button('发布回复', async () => {
      const isCloseOnly = modeSel.value === 'close-only';
      if (!isCloseOnly && !bodyArea.value.trim()) throw new Error('请填写回复正文，或选择直接关闭（不评论）');
      if (!await confirmAction(`确认对 ${ref.repo}#${ref.number} 执行「${modeSel.selectedOptions[0].text}」？`, '确认执行', '取消')) return;
      await api('/direct-reply', { ...buildArgs(), body: isCloseOnly ? '' : bodyArea.value });
      draft.request()('');
      dialog.close();
      notify(isCloseOnly ? `已关闭 #${ref.number}` : '已发布回复', 'success');
      await refresh();
    }, 'primary');

    function syncModeUi() {
      const isCloseOnly = modeSel.value === 'close-only';
      bodyField.classList.toggle('hidden', isCloseOnly);
      submitBtn.textContent = isCloseOnly
        ? (ref.kind === 'pr' ? '关闭 PR' : '关闭 Issue')
        : modeSel.value === 'close'
          ? '评论并关闭'
          : modeSel.value === 'merge'
            ? '合并并评论'
            : '发布回复';
    }

    async function regenerate() {
      if (!isMaintainer || modeSel.value === 'close-only') return;
      if (draft.edited && !await confirmAction('检测到你已手动编辑草稿，是否用模板替换？', '替换草稿', '保留原稿')) return;
      const apply = draft.request();
      const response = await api('/draft', buildArgs());
      if (dialog.open && ticket === modalGeneration && apply(response.draft)) bodyArea.value = draft.body;
    }

    modeSel.onchange = () => {
      syncModeUi();
      if (isMaintainer && modeSel.value !== 'close-only') regenerate().catch(fail);
    };
    for (const ctrl of [styleSel, tplSel, versionInput, shaInput]) {
      ctrl.onchange = () => regenerate().catch(fail);
    }
    syncModeUi();

    appendNodes(body,
      contextDetails,
      detail.warnings?.length ? el('div', 'pp-notice amber', detail.warnings.join('；')) : null,
      !isMaintainer
        ? el('div', 'pp-notice info', allowedActions.close
          ? `这是你本人提交的 ${ref.kind === 'pr' ? 'PR' : 'Issue'}，可发表评论或直接关闭；代码提交请使用卡片「推送并提 PR / 推送更新」。`
          : '当前为外部贡献/审阅模式，仅发表普通评论；代码提交请使用卡片「推送并提 PR」。')
        : null,
      isMaintainer
        ? el('div', 'pp-grid-2', field('执行动作', modeSel), field('回复风格', styleSel))
        : (allowedActions.close ? field('执行动作', modeSel) : null),
      isMaintainer ? el('div', 'pp-grid-3', field('模板类型', tplSel), field('提交 SHA', shaInput), field('目标版本', versionInput)) : null,
      bodyField,
      el('div', 'pp-modal-footer',
        button('取消', () => dialog.close(), 'ghost'),
        isMaintainer ? button('套用模板', regenerate, 'secondary') : null,
        submitBtn
      )
    );
  }

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = Object.assign(el('textarea', 'pp-textarea'), { value: text, rows: 12, readOnly: true });
      modal('尚未发送，请手动复制 Prompt').body.append(area);
      area.select();
    }
  }

  async function dispatch(path, ref, task) {
    const push = path === '/push-reply';
    const preview = host.preview?.(push, task) || false;
    const workspacePaths = !push ? (await host.paths?.() || []) : undefined;
    const prepared = await api(path, { ...ref, preview, workspacePaths, retry: push && task?.status === 'failed' });
    const text = prepared.message || prepared.prompt;
    if (preview) {
      await copy(text);
      notify('已复制完整 Prompt，尚未发送', 'info');
      return;
    }
    if (prepared.clientManaged) {
      let receipt;
      try {
        receipt = await host.send(prepared, copy);
      } catch (error) {
        receipt = { delivered: false, error: error.message };
      }
      const { taskId, runId } = prepared.task;
      await api('/tasks/dispatch-ack', { taskId, runId, ...receipt });
      notify(receipt.delivered ? '已派发到会话' : receipt.error, receipt.delivered ? 'success' : 'error');
    } else if (prepared.sessionId) {
      host.open?.(prepared.sessionId);
      notify('已创建并打开会话', 'success');
    }
    await refresh();
  }

  function renderStatusBadge(task, item) {
    if (task?.historical) return el('span', 'pp-badge muted', '历史');
    if (task?.status && STATUS_META[task.status]) {
      const m = STATUS_META[task.status];
      return el('span', `pp-badge ${m.cls}`, m.pulse ? el('span', 'pp-pulse') : null, m.text);
    }
    if (item.merged) return el('span', 'pp-badge green', '已合并');
    if (item.state !== 'open') return el('span', 'pp-badge closed', '已关闭');
    return el('span', 'pp-badge open', '未开始');
  }

  function card(item) {
    const { repo, number, kind: itemKind, allowedActions: actions } = item;
    const task = data.tasks?.[`${repo}#${number}`];
    const ref = { repo, number, kind: itemKind, viewer: data.viewer, taskId: task?.taskId, runId: task?.runId };
    const role = actions.workflowRole;

    const isAssignedToMe = !!data.viewer && (item.assignees || []).some(a => (a.login || '').toLowerCase() === data.viewer.toLowerCase());
    const badges = el('div', 'pp-badge-row',
      role !== 'maintainer' ? el('span', `pp-badge role-${role}`, role === 'reviewer' ? '审阅' : role === 'author' ? '我的 PR' : '贡献') : null,
      isAssignedToMe && itemKind === 'issue' ? el('span', 'pp-badge green', '我已认领') : null,
      actions.assignedToOthers ? el('span', 'pp-badge muted', '他人已指派') : null,
      renderStatusBadge(task, item)
    );
    const repoShort = (data.selectedRepos || []).length > 1 ? `${repo} ` : '';
    const topRow = el('div', 'pp-card-top',
      el('span', 'pp-item-id', `${repoShort}#${number}`),
      badges
    );

    const titleBtn = button(item.title, () => reply(ref), 'title');

    const assigneesText = (item.assignees || []).map(a => `@${a.login}`).join(', ');
    const metaRow = el('div', 'pp-card-meta',
      el('span', 'pp-author', `@${item.author?.login || 'unknown'}`),
      assigneesText ? el('span', 'pp-dot-sep', '·') : null,
      assigneesText ? el('span', 'pp-assignee', `指派: ${assigneesText}`) : null,
      item.updatedAt ? el('span', 'pp-dot-sep', '·') : null,
      item.updatedAt ? el('span', 'pp-time', formatRelTime(item.updatedAt)) : null,
      item.commentsCount > 0 ? el('span', 'pp-dot-sep', '·') : null,
      item.commentsCount > 0 ? el('span', 'pp-time', `${item.commentsCount} 评论`) : null
    );

    const labelsRow = item.labels?.length ? el('div', 'pp-labels') : null;
    if (labelsRow) {
      for (const lbl of item.labels.slice(0, 5)) {
        const chip = el('span', 'pp-label-chip', lbl.name);
        const hex = safeHexColor(lbl.color);
        if (hex) {
          chip.style.borderColor = `${hex}55`;
          chip.style.backgroundColor = `${hex}1f`;
        }
        labelsRow.append(chip);
      }
    }

    const article = el('article', 'pp-card', topRow, titleBtn, metaRow, labelsRow);

    if (task?.prUrl && /^https:\/\//.test(task.prUrl)) {
      const link = Object.assign(el('a', 'pp-pr-link', `PR #${task.prNumber}`), {
        href: task.prUrl, target: '_blank', rel: 'noopener noreferrer',
      });
      if (host.link) link.onclick = (e) => { e.preventDefault(); host.link(task.prUrl).catch(fail); };
      article.append(el('div', 'pp-pr-bar',
        link,
        task.prState ? el('span', 'pp-badge muted', task.prState) : null,
        task.reviewDecision ? el('span', 'pp-badge review', task.reviewDecision) : null
      ));
    }

    if (task?.status === 'review' && task.localPath) {
      article.append(el('pre', 'pp-git-box', `${task.currentBranch || task.branch}\n${task.statusShort || '工作区干净'}`));
    }
    if (task?.lastError) {
      article.append(el('div', 'pp-card-error', task.lastError));
    }

    const btnRow = el('div', 'pp-card-actions');
    const active = !task?.historical && ['running', 'dispatching', 'pushing'].includes(task?.status);
    const uncertain = task?.operation === 'push' && ['unknown', 'pr_submitted'].includes(task.status);

    if (actions.push || actions.retry) {
      const name = role === 'author' ? '推送更新' : role === 'contributor' ? '推送并提 PR' : '推送并回复';
      btnRow.append(button((actions.retry ? '重试：' : '') + name, () => dispatch('/push-reply', ref, task), 'primary'));
    } else if (!active && !uncertain) {
      if (actions.solve) {
        btnRow.append(button(role === 'author' ? '更新 PR' : role === 'contributor' ? '参与贡献' : '解决', () => dispatch('/solve', ref), 'primary'));
      }
      btnRow.append(button(role === 'reviewer' ? '审阅' : '核查', () => dispatch('/verify', ref), 'secondary'));
    }
    if (uncertain) btnRow.append(button('核查远端', () => refresh({ remoteOnly: true, target: ref }), 'secondary'));
    if (task?.sessionId && host.open && !task.historical) btnRow.append(button('打开会话', () => host.open(task.sessionId), 'secondary'));
    const update = async (path) => { await api(path, ref); await refresh(); };
    if (task?.sessionId && task.operation !== 'push' && ['running', 'unknown'].includes(task.status) && !task.historical) {
      btnRow.append(button('确认已完成', () => update('/tasks/confirm-first'), 'secondary'));
    }
    if (active && task.operation !== 'push') btnRow.append(button('取消', () => update('/tasks/cancel'), 'ghost'));
    if (actions.reopen) {
      btnRow.append(button('重开', async () => {
        if (await confirmAction(`重新打开 ${repo}#${number}？`, '重新打开', '取消')) await update('/reopen');
      }, 'ghost'));
    }
    if (!active) btnRow.append(button(actions.close ? '回复 / 关闭' : '直接回复', () => reply(ref), 'ghost'));
    article.append(btnRow);
    return article;
  }

  function renderItems(items) {
    const q = search.value.trim().toLowerCase();
    const visible = q ? (items || []).filter(item => {
      const numStr = `#${item.number}`;
      return numStr.includes(q) || String(item.number) === q || item.repo.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) || (item.author?.login || '').toLowerCase().includes(q) ||
        (item.assignees || []).some(a => (a.login || '').toLowerCase().includes(q)) ||
        (item.labels || []).some(l => (l.name || '').toLowerCase().includes(q));
    }) : (items || []);
    list.replaceChildren(...visible.map(card));
    if (!visible.length) {
      list.append(el('div', 'pp-empty', data.selectedRepos?.length ? '当前筛选下没有匹配的条目' : '点击上方「选择仓库」勾选或添加 GitHub 仓库'));
    }
    if (filter === 'unclaimed' && data.nextPages) {
      list.append(button('加载更多可认领 Issue', () => refresh({ nextPages: data.nextPages })));
    }
  }

  let refreshInFlight = false;
  let pollBackoffUntil = 0;

  async function refresh({ force = false, remoteOnly = false, target, nextPages } = {}) {
    const ticket = ++generation;
    refreshInFlight = true;
    try {
      const result = remoteOnly
        ? await api('/tasks/check-remote', { repos: data.selectedRepos, kind, viewer: data.viewer, target })
        : await api('/items', { repos: data.selectedRepos, kind, filter, search: '', force, nextPages });
      if (ticket !== generation || disposed) return;
      if (data.viewer !== result.viewer) {
        modalGeneration++;
        pollBackoffUntil = 0;
        Object.assign(data, { items: [], tasks: {}, meta: {}, accountRepos: [], nextPages: null });
        list.replaceChildren();
        root.querySelectorAll('dialog').forEach(d => d.close());
        return bootstrap();
      }
      const prevRepos = (data.repos || []).join(',');
      if (remoteOnly && !result.errors.length) {
        const changed = Object.entries(result.tasks).some(([id, task]) =>
          ['review', 'failed'].includes(task.status) && data.tasks[id]?.status !== task.status);
        if (changed) return refresh();
        for (const item of data.items) {
          const task = result.tasks[`${item.repo}#${item.number}`];
          if (task?.status === 'closed' && ['closed', 'merged'].includes(task.itemState)) {
            item.state = task.itemState;
            item.merged = item.state === 'merged';
            item.allowedActions.solve = false;
          }
        }
      }
      if (nextPages) {
        const merged = new Map([...data.items, ...result.items].map(item => [`${item.repo}#${item.number}`, item]));
        result.items = [...merged.values()].sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt));
      }
      Object.assign(data, result);
      if ((data.repos || []).join(',') !== prevRepos) renderPicker();
      host.observe?.(Object.values(data.tasks || {}), () => refresh({ force: true }), fail);
      renderItems(data.items);
      if (data.errors?.length) {
        const msg = data.errors.map(e => `${e.repo}: ${e.error}`).join('；');
        if (data.errors.some(entry => isRateLimitError(entry.error))) pollBackoffUntil = Date.now() + 120_000;
        notify(msg, 'error');
      }
    } catch (error) {
      if (ticket === generation && isRateLimitError(error)) {
        pollBackoffUntil = Date.now() + 120_000;
      }
      throw error;
    } finally {
      if (ticket === generation) refreshInFlight = false;
    }
  }

  async function bootstrap() {
    const result = await api('/bootstrap', { workspacePaths: await host.paths?.() || [] });
    if (disposed) return;
    Object.assign(data, result);
    renderPicker();
    if (!data.auth?.ok) {
      list.replaceChildren(el('div', 'pp-empty', '未检测到 GitHub CLI 登录，请在终端执行 gh auth login 后点击右上角刷新。'));
      notify(data.auth?.error || 'GitHub CLI 未登录', 'error');
      return;
    }
    await refresh();
  }

  // Segmented Filter Tabs (未关闭 / 可认领 / 全部 / 我的)
  const filterTabs = el('div', 'pp-segmented');
  const filterTabMap = new Map();
  function syncFilterTabs() {
    const unclaimedTab = filterTabMap.get('unclaimed');
    if (unclaimedTab) unclaimedTab.classList.toggle('hidden', kind !== 'issue');
    if (kind !== 'issue' && filter === 'unclaimed') filter = 'open';
    for (const [id, tab] of filterTabMap) tab.classList.toggle('active', id === filter);
  }
  for (const [id, label, title] of [
    ['open', '未关闭', '所有未关闭条目'],
    ['unclaimed', '可认领', '未被他人认领的未关闭 Issue（未指派或仅指派给自己）'],
    ['all', '全部', '包含已关闭条目'],
    ['mine', '我的', '我认领、创建或参与讨论的未关闭条目'],
  ]) {
    const tab = button(label, () => {
      filter = id;
      syncFilterTabs();
      list.replaceChildren(el('div', 'pp-empty', '加载中…'));
      return refresh();
    }, 'seg', { lock: false });
    tab.title = title;
    filterTabMap.set(id, tab);
    filterTabs.append(tab);
  }

  // Segmented Kind Tabs (Issue / PR)
  const kindTabs = el('div', 'pp-segmented');
  for (const [id, label] of [['issue', 'Issue'], ['pr', 'PR']]) {
    const tab = button(label, () => {
      kind = id;
      for (const c of kindTabs.children) c.classList.remove('active');
      tab.classList.add('active');
      syncFilterTabs();
      list.replaceChildren(el('div', 'pp-empty', '加载中…'));
      return refresh();
    }, 'seg', { lock: false });
    if (id === kind) tab.classList.add('active');
    kindTabs.append(tab);
  }
  syncFilterTabs();

  search.oninput = () => {
    renderItems(data.items);
  };

  const reloadBtn = iconButton(ICONS.refresh(), '刷新列表', async (btn) => {
    btn.classList.add('spinning');
    try { await (data.viewer ? refresh({ force: true }) : bootstrap()); } finally { btn.classList.remove('spinning'); }
  });
  const cfgBtn = iconButton(ICONS.settings(), '仓库与风格配置', () => {
    settingsOpen = !settingsOpen;
    if (settingsOpen) renderSettings();
    settings.classList.toggle('hidden', !settingsOpen);
  });
  const dockBtn = host.dock ? iconButton(ICONS.dock(), '停靠右侧栏', host.dock) : null;

  const header = el('header', 'pp-header',
    el('div', 'pp-title-row',
      el('div', 'pp-brand', ICONS.brand(), el('span', 'pp-title', 'PatchPier')),
      el('div', 'pp-header-actions', dockBtn, reloadBtn, cfgBtn)
    ),
    pickerWrap,
    el('div', 'pp-bar-row', kindTabs, filterTabs),
    searchWrap
  );

  root.classList.add('pp-root');
  root.replaceChildren(header, banner, settings, list);
  bootstrap().catch(fail);

  const timer = setInterval(() => {
    if (disposed || refreshInFlight || document.hidden || Date.now() < pollBackoffUntil) return;
    if (Object.values(data.tasks || {}).some(shouldPollTask)) {
      refresh({ remoteOnly: true }).catch(fail);
    }
  }, 30000);

  return () => {
    disposed = true;
    clearInterval(timer);
    clearTimeout(searchTimer);
    clearTimeout(bannerTimer);
    document.removeEventListener('click', onDocClick);
    host.dispose?.();
    root.replaceChildren();
  };
}
