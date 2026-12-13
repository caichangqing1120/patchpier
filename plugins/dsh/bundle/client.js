window.__ModuleLoader__.load({
  id: 'dsh-patchpier',
  factory(require) {
    const module = { exports: {} };
    const exports = module.exports;
    (function (module, exports, require) {
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// plugins/dsh/src/client.jsx
var client_exports = {};
__export(client_exports, {
  apply: () => apply,
  inject: () => inject
});
module.exports = __toCommonJS(client_exports);
var import_react = __toESM(require("react"), 1);

// packages/core/polling.mjs
function isRateLimitError(error) {
  return /rate limit|频率受限|HTTP 429\b|too many requests/i.test(error?.message || error || "");
}
function shouldPollTask(task) {
  if (task.historical) return false;
  if (task.status === "running" || task.status === "pushing") return true;
  return task.status === "pr_submitted" && Date.now() - (Date.parse(task.updatedAt) || 0) >= 12e4;
}

// packages/ui/panel.mjs
function fuzzyScoreRepo(repo, rawQuery) {
  const query = String(rawQuery || "").trim().toLowerCase();
  if (!query) return 1;
  const full = String(repo || "").toLowerCase();
  const name = full.split("/")[1] || full;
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
    const sName = token.includes("/") ? 0 : scoreToken(name, token) * 1.25;
    const sFull = scoreToken(full, token);
    const best = Math.max(sName, sFull);
    if (best <= 0) return 0;
    total += best;
  }
  return total;
}
function draftStore() {
  const drafts = /* @__PURE__ */ new Map();
  return {
    open(viewer, { repo, kind, number }) {
      const key = JSON.stringify([viewer, repo, kind, number]);
      if (!drafts.has(key)) {
        let revision = 0;
        drafts.set(key, {
          body: "",
          edited: false,
          edit(body) {
            revision++;
            this.body = body;
            this.edited = true;
          },
          request() {
            const ticket = ++revision;
            return (body) => {
              if (revision !== ticket) return false;
              this.body = body;
              this.edited = false;
              return true;
            };
          }
        });
      }
      return drafts.get(key);
    }
  };
}
function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children.filter((c) => c !== void 0 && c !== null && c !== false));
  return node;
}
function appendNodes(parent, ...children) {
  parent.append(...children.filter((c) => c !== void 0 && c !== null && c !== false));
}
function replaceNodes(parent, ...children) {
  parent.replaceChildren(...children.filter((c) => c !== void 0 && c !== null && c !== false));
}
function safeHttpsUrl(raw) {
  try {
    const u = new URL(String(raw || "").trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return "";
    if (u.hostname.toLowerCase() === "private-user-images.githubusercontent.com") {
      const m = u.pathname.match(/^\/\d+\/\d+-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\.[a-z0-9]+)?$/i);
      if (m) return `https://github.com/user-attachments/assets/${m[1]}`;
    }
    return u.toString();
  } catch {
    return "";
  }
}
function extractHtmlImgAttrs(tag) {
  const srcMatch = tag.match(/\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s"'=<>`]+))/i);
  const altMatch = tag.match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  const src = safeHttpsUrl(srcMatch?.[1] || srcMatch?.[2] || srcMatch?.[3] || "");
  const alt = altMatch?.[1] || altMatch?.[2] || "\u56FE\u7247";
  return src ? { src, alt } : null;
}
function svgIcon(paths, size = 14) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  for (const [kind, attrs] of paths) {
    const child = document.createElementNS(ns, kind);
    for (const [k, v] of Object.entries(attrs)) child.setAttribute(k, String(v));
    svg.append(child);
  }
  return svg;
}
var ICONS = {
  refresh: () => svgIcon([
    ["path", { d: "M21 12a9 9 0 1 1-2.64-6.36" }],
    ["polyline", { points: "21 3 21 9 15 9" }]
  ]),
  settings: () => svgIcon([
    ["circle", { cx: 12, cy: 12, r: 3 }],
    ["path", { d: "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" }]
  ]),
  dock: () => svgIcon([
    ["rect", { x: 3, y: 4, width: 18, height: 16, rx: 2 }],
    ["line", { x1: 15, y1: 4, x2: 15, y2: 20 }]
  ]),
  close: () => svgIcon([
    ["line", { x1: 18, y1: 6, x2: 6, y2: 18 }],
    ["line", { x1: 6, y1: 6, x2: 18, y2: 18 }]
  ]),
  chevron: () => svgIcon([["polyline", { points: "6 9 12 15 18 9" }]], 12),
  search: () => svgIcon([
    ["circle", { cx: 11, cy: 11, r: 7 }],
    ["line", { x1: 21, y1: 21, x2: 16.65, y2: 16.65 }]
  ], 13),
  brand: () => svgIcon([
    ["circle", { cx: 12, cy: 5, r: 2.5 }],
    ["line", { x1: 12, y1: 7.5, x2: 12, y2: 20 }],
    ["path", { d: "M6 13a6 6 0 0 0 12 0" }],
    ["line", { x1: 9, y1: 11, x2: 15, y2: 11 }]
  ], 15)
};
var field = (labelText, control) => el("div", "pp-field", el("label", "pp-label", labelText), control);
var input = (value = "", placeholder = "", cls = "pp-input") => Object.assign(el("input", cls), { value: value || "", placeholder });
function select(options, value, cls = "pp-select") {
  const control = el("select", cls);
  for (const [id, name] of options) control.add(new Option(name, id));
  if (value !== void 0) control.value = value;
  return control;
}
var TEMPLATES = [
  ["bug", "Bug \u4FEE\u590D"],
  ["feature", "\u529F\u80FD\u5B9E\u73B0"],
  ["pr-en", "PR(EN)"],
  ["pr-zh", "PR(ZH)"],
  ["need-info", "\u8865\u5145\u4FE1\u606F"]
];
var STATUS_META = {
  dispatching: { text: "\u6295\u9012\u4E2D", cls: "running", pulse: true },
  running: { text: "\u5904\u7406\u4E2D", cls: "running", pulse: true },
  review: { text: "\u5F85\u5BA1\u9605", cls: "review" },
  pushing: { text: "\u6536\u5C3E\u4E2D", cls: "running", pulse: true },
  closed: { text: "\u5DF2\u5173\u95ED", cls: "closed" },
  pr_submitted: { text: "\u5DF2\u63D0 PR", cls: "green" },
  failed: { text: "\u5931\u8D25", cls: "error" },
  cancelled: { text: "\u5DF2\u53D6\u6D88", cls: "muted" },
  unknown: { text: "\u5F85\u6838\u67E5", cls: "review" }
};
function safeHexColor(hex) {
  const clean = String(hex || "").replace(/^#/, "");
  return /^[0-9a-fA-F]{6}$/.test(clean) ? `#${clean}` : "";
}
function formatRelTime(iso) {
  const ts = Date.parse(iso || "");
  if (!ts) return "";
  const mins = Math.max(0, Math.floor((Date.now() - ts) / 6e4));
  if (mins < 1) return "\u521A\u521A";
  if (mins < 60) return `${mins}m \u524D`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h \u524D`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d \u524D`;
  return new Date(ts).toISOString().slice(0, 10);
}
function mountPanel(root, host) {
  const drafts = draftStore();
  const api2 = host.api;
  let kind = "issue";
  let filter = "open";
  let data = {
    repos: [],
    accountRepos: [],
    selectedRepos: [],
    localPaths: {},
    targetVersions: {},
    repoConfigs: {},
    replyStyles: [],
    defaultReplyStyleId: "motty",
    tasks: {},
    items: [],
    errors: [],
    viewer: "",
    auth: { ok: false }
  };
  let generation = 0;
  let modalGeneration = 0;
  let searchTimer;
  let bannerTimer;
  let disposed = false;
  let pickerOpen = false;
  let settingsOpen = false;
  const bannerText = el("span", "pp-banner-text");
  const banner = el("div", "pp-banner hidden", bannerText);
  const bannerClose = el("button", "pp-icon-btn sm", ICONS.close());
  bannerClose.type = "button";
  bannerClose.title = "\u5173\u95ED\u63D0\u793A";
  bannerClose.onclick = () => banner.classList.add("hidden");
  banner.append(bannerClose);
  const list = el("section", "pp-list");
  const settings = el("section", "pp-drawer hidden");
  const pickerWrap = el("div", "pp-picker-wrap");
  const pickerBtnLabel = el("span", "pp-picker-label", "\u9009\u62E9\u4ED3\u5E93");
  const pickerBtn = el("button", "pp-picker-trigger", pickerBtnLabel, ICONS.chevron());
  pickerBtn.type = "button";
  const pickerMenu = el("div", "pp-picker-menu hidden");
  pickerWrap.append(pickerBtn, pickerMenu);
  const search = input("", "\u641C\u7D22\u7F16\u53F7\u3001\u6807\u9898\u3001\u4F5C\u8005\u6216\u6807\u7B7E\u2026", "pp-search-input");
  search.type = "search";
  const searchWrap = el("div", "pp-search-wrap", ICONS.search(), search);
  function notify(message, type = "info") {
    const modalBanner = root.querySelector("dialog[open] .pp-modal-output");
    if (modalBanner) {
      modalBanner.textContent = message;
      modalBanner.dataset.type = type;
      modalBanner.classList.toggle("hidden", !message);
      return;
    }
    bannerText.textContent = message || "";
    banner.dataset.type = type;
    banner.classList.toggle("hidden", !message);
    clearTimeout(bannerTimer);
    if (message && type !== "error") {
      bannerTimer = setTimeout(() => banner.classList.add("hidden"), 4500);
    }
  }
  const fail = (error) => notify(error?.message || String(error || "\u64CD\u4F5C\u5931\u8D25"), "error");
  function button(label, action, variant = "secondary", { lock = true } = {}) {
    const cls = variant === true ? "primary" : variant === false ? "secondary" : variant;
    const node = el("button", `pp-btn ${cls}`);
    node.type = "button";
    if (typeof label === "string") node.textContent = label;
    else node.append(label);
    node.onclick = async (event) => {
      event?.stopPropagation?.();
      if (!lock) {
        try {
          await action();
        } catch (error) {
          fail(error);
        }
        return;
      }
      node.disabled = true;
      try {
        await action();
      } catch (error) {
        fail(error);
      } finally {
        node.disabled = false;
      }
    };
    return node;
  }
  function iconButton(iconNode, title, action) {
    const node = el("button", "pp-icon-btn", iconNode);
    node.type = "button";
    node.title = title;
    node.setAttribute("aria-label", title);
    node.onclick = async () => {
      node.disabled = true;
      try {
        await action(node);
      } catch (error) {
        fail(error);
      } finally {
        node.disabled = false;
      }
    };
    return node;
  }
  function modal(title, subtitle = "") {
    const dialog = el("dialog", "pp-modal");
    const closeBtn = iconButton(ICONS.close(), "\u5173\u95ED", () => dialog.close());
    const headText = el(
      "div",
      "pp-modal-title-group",
      el("div", "pp-modal-title", title),
      subtitle ? el("div", "pp-modal-sub", subtitle) : null
    );
    const out = el("div", "pp-modal-output hidden");
    const bodyWrap = el("div", "pp-modal-body");
    dialog.append(el("div", "pp-modal-header", headText, closeBtn), out, bodyWrap);
    dialog.onclose = () => dialog.remove();
    dialog.addEventListener("click", (e) => {
      if (e.target === dialog) dialog.close();
    });
    root.append(dialog);
    dialog.showModal();
    return { dialog, body: bodyWrap };
  }
  function confirmAction(message, accept = "\u786E\u8BA4", reject = "\u53D6\u6D88") {
    return new Promise((resolve) => {
      const { dialog, body } = modal("\u786E\u8BA4\u64CD\u4F5C");
      body.append(
        el("p", "pp-confirm-text", message),
        el(
          "div",
          "pp-modal-footer",
          button(reject, () => dialog.close(), "ghost"),
          button(accept, () => dialog.close("yes"), "primary")
        )
      );
      dialog.addEventListener("close", () => resolve(dialog.returnValue === "yes"));
    });
  }
  function styleOptions() {
    return (data.replyStyles || []).map((style) => [
      style.id,
      style.id === data.defaultReplyStyleId && style.name !== "\u9ED8\u8BA4" ? `${style.name}\uFF08\u5168\u5C40\u9ED8\u8BA4\uFF09` : style.name
    ]);
  }
  function manageStyles() {
    if (!data.replyStyles?.length) {
      notify("\u6682\u65E0\u53EF\u7528\u7684\u98CE\u683C\u9884\u8BBE\uFF0C\u8BF7\u5148\u5237\u65B0", "error");
      return;
    }
    const { dialog, body } = modal("\u56DE\u590D\u98CE\u683C\u7BA1\u7406", "\u5185\u7F6E\u9884\u8BBE\u53EA\u8BFB\uFF0C\u53EF\u590D\u5236\u4E3A\u591A\u5957\u81EA\u5B9A\u4E49\u9884\u8BBE\u5E76\u6309\u4ED3\u5E93\u7ED1\u5B9A");
    const area = el("div", "pp-style-editor");
    body.append(area);
    function show(id, copy2 = false) {
      const preset = data.replyStyles.find((s) => s.id === id) || data.replyStyles[0];
      if (!preset) return;
      const choices = select(styleOptions(), preset.id);
      choices.onchange = () => show(choices.value);
      const locked = preset.builtin && !copy2;
      const name = input(preset.name + (copy2 ? " \u526F\u672C" : ""), "\u9884\u8BBE\u540D\u79F0");
      const description = input(preset.description, "\u4E00\u53E5\u8BDD\u63CF\u8FF0\uFF08\u53EF\u9009\uFF09");
      const text = el("textarea", "pp-textarea");
      text.rows = 8;
      name.readOnly = description.readOnly = text.readOnly = locked;
      const values = { guide: preset.guide || "", ...preset.templates || {} };
      const pills = el("div", "pp-pills");
      let active = "guide";
      text.value = values.guide;
      text.oninput = () => {
        values[active] = text.value;
      };
      for (const [k, label] of [["guide", "Agent \u89C4\u8303"], ...TEMPLATES]) {
        const pill = button(label, () => {
          active = k;
          for (const c of pills.children) c.classList.remove("active");
          pill.classList.add("active");
          text.value = values[k] || "";
        }, "pill");
        if (k === active) pill.classList.add("active");
        pills.append(pill);
      }
      const hint = el(
        "div",
        "pp-var-hint",
        "\u53EF\u7528\u53D8\u91CF\uFF1A{{sha}}  {{version}}  {{version_clause}}  {{number}}  {{repo}}  {{title}}  {{root_cause}}  {{fix_summary}}  {{implementation}}"
      );
      const update = async (path, args) => {
        const response = await api2("/styles/" + path, args);
        Object.assign(data, response);
        show(response.style?.id || data.defaultReplyStyleId);
        renderSettings();
        notify("\u98CE\u683C\u9884\u8BBE\u5DF2\u66F4\u65B0", "success");
      };
      const footer = el("div", "pp-modal-footer");
      footer.append(button("\u590D\u5236\u4E3A\u81EA\u5B9A\u4E49", () => show(preset.id, true), "ghost"));
      if (!copy2) footer.append(button("\u8BBE\u4E3A\u5168\u5C40\u9ED8\u8BA4", () => update("default", { id: preset.id }), "secondary"));
      if (!locked && !copy2) {
        footer.append(button("\u5220\u9664", async () => {
          if (await confirmAction(`\u5220\u9664\u81EA\u5B9A\u4E49\u9884\u8BBE\u300C${preset.name}\u300D\u5E76\u6E05\u7A7A\u5F15\u7528\u5B83\u7684\u4ED3\u5E93\u914D\u7F6E\uFF1F`, "\u5220\u9664", "\u53D6\u6D88")) {
            await update("delete", { id: preset.id });
          }
        }, "danger"));
      }
      if (!locked) {
        footer.append(button("\u4FDD\u5B58\u9884\u8BBE", () => {
          const { guide, ...templates } = values;
          return update("save", {
            id: copy2 ? void 0 : preset.id,
            guide,
            templates,
            name: name.value,
            description: description.value
          });
        }, "primary"));
      }
      const topBadge = locked ? el("span", "pp-badge muted", "\u5185\u7F6E\u53EA\u8BFB") : el("span", "pp-badge review", copy2 ? "\u65B0\u5EFA\u526F\u672C" : "\u81EA\u5B9A\u4E49");
      area.replaceChildren(
        el("div", "pp-row-between", el("span", "pp-label", "\u9009\u62E9\u9884\u8BBE"), topBadge),
        choices,
        el("div", "pp-grid-2", field("\u540D\u79F0", name), field("\u7B80\u4ECB", description)),
        pills,
        text,
        hint,
        footer
      );
    }
    show(data.defaultReplyStyleId);
  }
  function renderSettings() {
    const repos = [.../* @__PURE__ */ new Set([...data.selectedRepos || [], ...data.repos || [], ...(data.accountRepos || []).map((e) => e.repo)])];
    const repoSel = select(repos.map((slug) => [slug, slug]));
    const details = el("div", "pp-stack");
    function edit() {
      const slug = repoSel.value;
      const config = data.repoConfigs?.[slug] || {};
      const pathInput = input(data.localPaths?.[slug], "/path/to/repo");
      const versionInput = input(data.targetVersions?.[slug], "\u7559\u7A7A\u5199\u300C\u4E0B\u4E2A\u7248\u672C\u300D\uFF0C\u586B - \u7701\u7565");
      const forkInput = input(config.forkRepo, "\u53EF\u9009\uFF0C\u4F8B\u5982 username/repo");
      const meta = data.meta?.[slug] || (data.accountRepos || []).find((e) => e.repo === slug);
      const detectedLabel = meta ? meta.canPush ? "\u7EF4\u62A4\u8005" : "\u8D21\u732E\u8005" : "\u5F85\u8BC6\u522B";
      const roleSel = select([
        ["auto", `\u81EA\u52A8\u8BC6\u522B\uFF08\u5F53\u524D\uFF1A${detectedLabel}\uFF09`],
        ["maintainer", "\u7EF4\u62A4\u8005\u6A21\u5F0F"],
        ["contributor", "\u8D21\u732E\u8005\u6A21\u5F0F"]
      ], config.roleMode || "auto");
      const styleSel = select([["", "\u8DDF\u968F\u5168\u5C40\u9ED8\u8BA4"], ...styleOptions()], config.replyStyleId || "");
      const locateBox = el("div", "pp-locate-list hidden");
      const locateBtn = button("\u81EA\u52A8\u67E5\u627E", async () => {
        locateBox.classList.add("hidden");
        locateBox.replaceChildren();
        const res = await api2("/repos/locate", { repo: slug, workspacePaths: await host.paths?.() || [] });
        const matches = res.matches || [];
        if (res.forkRepo && !forkInput.value.trim()) forkInput.value = res.forkRepo;
        if (!matches.length) {
          notify(res.forkRepo ? `\u672A\u627E\u5230\u672C\u5730\u76EE\u5F55\uFF0C\u4F46\u5DF2\u81EA\u52A8\u586B\u5165\u4E2A\u4EBA Fork\uFF1A${res.forkRepo}` : `\u672A\u5728\u672C\u673A\u5E38\u89C1\u76EE\u5F55\u627E\u5230\u5339\u914D ${slug} \u7684 Git \u4ED3\u5E93\uFF0C\u8BF7\u624B\u52A8\u586B\u5199\u8DEF\u5F84`, res.forkRepo ? "success" : "info");
          return;
        }
        if (matches.length === 1) {
          pathInput.value = matches[0].localPath;
          const fk = matches[0].forkRepo || res.forkRepo;
          if (fk) forkInput.value = fk;
          notify(`\u5DF2\u81EA\u52A8\u627E\u5230\uFF1A${matches[0].localPath}${matches[0].branch ? `\uFF08${matches[0].branch}\uFF09` : ""}${fk ? ` \xB7 Fork: ${fk}` : ""}\uFF0C\u70B9\u300C\u4FDD\u5B58\u914D\u7F6E\u300D\u751F\u6548`, "success");
          return;
        }
        locateBox.append(el("div", "pp-muted-xs", `\u627E\u5230 ${matches.length} \u4E2A\u5339\u914D\u76EE\u5F55\uFF0C\u70B9\u51FB\u9009\u7528\uFF1A`));
        for (const m of matches) {
          const fk = m.forkRepo || res.forkRepo;
          locateBox.append(button(
            `${m.localPath}${m.branch ? ` \xB7 ${m.branch}` : ""}${fk ? ` (Fork: ${fk})` : ""}`,
            () => {
              pathInput.value = m.localPath;
              if (fk) forkInput.value = fk;
              locateBox.classList.add("hidden");
              notify(`\u5DF2\u586B\u5165 ${m.localPath}${fk ? ` \u4E0E Fork: ${fk}` : ""}\uFF0C\u70B9\u300C\u4FDD\u5B58\u914D\u7F6E\u300D\u751F\u6548`, "success");
            },
            "ghost"
          ));
        }
        locateBox.classList.remove("hidden");
      }, "secondary");
      const styleField = field("\u56DE\u590D\u98CE\u683C", styleSel);
      const versionField = field("\u76EE\u6807\u7248\u672C", versionInput);
      const forkField = field("\u4E2A\u4EBA Fork", forkInput);
      const maintainerRow = el("div", "pp-grid-2", styleField, versionField);
      const topRow = el("div", "pp-grid-2", field("\u5DE5\u4F5C\u6A21\u5F0F", roleSel), forkField);
      function syncRoleFields() {
        const isContributor = roleSel.value === "contributor" || roleSel.value === "auto" && meta && !meta.canPush;
        maintainerRow.classList.toggle("hidden", isContributor);
        forkField.classList.toggle("hidden", roleSel.value === "maintainer" || roleSel.value === "auto" && meta?.canPush);
      }
      roleSel.onchange = syncRoleFields;
      syncRoleFields();
      details.replaceChildren(
        el(
          "div",
          "pp-field",
          el("label", "pp-label", "\u672C\u5730\u4ED3\u5E93\u76EE\u5F55"),
          el("div", "pp-input-row", pathInput, locateBtn),
          locateBox
        ),
        topRow,
        maintainerRow,
        el(
          "div",
          "pp-drawer-actions",
          button("\u7BA1\u7406\u56DE\u590D\u98CE\u683C\u9884\u8BBE\u2026", manageStyles, "ghost"),
          button("\u4FDD\u5B58\u914D\u7F6E", async () => {
            Object.assign(data, await api2("/repos/config", {
              repo: slug,
              roleMode: roleSel.value,
              forkRepo: forkInput.value,
              localPath: pathInput.value,
              targetVersion: versionInput.value,
              replyStyleId: styleSel.value
            }));
            settingsOpen = false;
            settings.classList.add("hidden");
            notify(`\u5DF2\u4FDD\u5B58 ${slug} \u914D\u7F6E`, "success");
            await refresh();
          }, "primary")
        )
      );
    }
    repoSel.onchange = edit;
    if (repos.length) edit();
    else {
      details.replaceChildren(
        el("div", "pp-empty-inline", "\u8BF7\u5148\u6DFB\u52A0\u6216\u52FE\u9009\u4E00\u4E2A GitHub \u4ED3\u5E93"),
        el("div", "pp-drawer-actions", button("\u7BA1\u7406\u56DE\u590D\u98CE\u683C\u9884\u8BBE\u2026", manageStyles, "secondary"))
      );
    }
    const head = el(
      "div",
      "pp-drawer-head",
      el("span", "pp-drawer-title", "\u4ED3\u5E93\u4E0E\u98CE\u683C\u914D\u7F6E"),
      iconButton(ICONS.close(), "\u6536\u8D77\u914D\u7F6E", () => {
        settingsOpen = false;
        settings.classList.add("hidden");
      })
    );
    replaceNodes(settings, head, repos.length ? field("\u76EE\u6807\u4ED3\u5E93", repoSel) : null, details);
  }
  function pickerSummaryText() {
    const sel = data.selectedRepos || [];
    if (!sel.length) return "\u9009\u62E9\u4ED3\u5E93\u2026";
    if (sel.length === 1) return sel[0];
    return `${sel[0].split("/")[1] || sel[0]} \u7B49 ${sel.length} \u4E2A\u4ED3\u5E93`;
  }
  function setPickerOpen(open) {
    pickerOpen = open;
    pickerMenu.classList.toggle("hidden", !open);
    pickerBtn.classList.toggle("open", open);
    if (open) renderPickerMenu();
  }
  function renderPickerMenu() {
    const searchInput = input("", "\u6A21\u7CCA\u641C\u7D22\u4ED3\u5E93\uFF0C\u6216\u8F93\u5165 owner/repo / URL\u2026", "pp-input sm");
    const optionsList = el("div", "pp-picker-list");
    const selected = new Set(data.selectedRepos || []);
    const accountMap = new Map((data.accountRepos || []).map((e) => [e.repo, e]));
    const repos = [.../* @__PURE__ */ new Set([...data.repos || [], ...(data.accountRepos || []).map((e) => e.repo)])];
    const quickCount = el("span", "pp-muted-xs", `\u5DF2\u9009 ${selected.size} \u4E2A`);
    let remoteResults = [];
    let remoteLoading = false;
    let remoteError = "";
    let remoteTicket = 0;
    let remoteTimer;
    const save = async (route, args) => {
      clearTimeout(remoteTimer);
      Object.assign(data, await api2(route, args));
      pickerBtnLabel.textContent = pickerSummaryText();
      setPickerOpen(false);
      await refresh();
    };
    const looksLikeDirectSlug = (value) => {
      const s = value.trim();
      return /^[\w][\w.-]*\/[\w.-]+$/.test(s) || /^https?:\/\/github\.com\/|^git@github\.com:/i.test(s);
    };
    const addBtn = button("\u6DFB\u52A0", () => {
      const val = searchInput.value.trim();
      if (!val) return;
      if (looksLikeDirectSlug(val)) return save("/repos/add", { repo: val });
      return triggerRemoteSearch(val, true);
    }, "secondary");
    function updateCount() {
      quickCount.textContent = `\u5DF2\u9009 ${selected.size} \u4E2A`;
    }
    function draw() {
      optionsList.replaceChildren();
      const q = searchInput.value.trim();
      addBtn.textContent = looksLikeDirectSlug(q) ? "\u6DFB\u52A0" : "\u641C\u8FDC\u7AEF";
      const scored = repos.map((repo) => ({ repo, score: fuzzyScoreRepo(repo, q) })).filter((entry) => entry.score > 0);
      if (q) scored.sort((a, b) => b.score - a.score || a.repo.localeCompare(b.repo));
      if (scored.length) {
        for (const { repo } of scored) {
          const acc = accountMap.get(repo);
          const box = el("input", "pp-checkbox");
          box.type = "checkbox";
          box.checked = selected.has(repo);
          box.onchange = () => {
            if (box.checked) selected.add(repo);
            else selected.delete(repo);
            updateCount();
          };
          const nameSpan = el("span", "pp-repo-name", repo);
          nameSpan.title = repo;
          const left = el("label", "pp-repo-check", box, nameSpan);
          const right = el("div", "pp-repo-right");
          if (acc && acc.openIssuesCount > 0) {
            right.append(el("span", "pp-count-pill", String(acc.openIssuesCount)));
          }
          if ((data.repos || []).includes(repo)) {
            right.append(button("\u79FB\u9664", () => save("/repos/remove", { repo }), "link-danger"));
          }
          optionsList.append(el("div", "pp-repo-row", left, right));
        }
      } else if (!remoteLoading && !remoteResults.length) {
        optionsList.append(el("div", "pp-empty-inline", q ? "\u672C\u5730/\u8D26\u53F7\u4ED3\u5E93\u65E0\u5339\u914D\uFF0C\u6B63\u5728\u6216\u53EF\u70B9\u51FB\u300C\u641C\u8FDC\u7AEF\u300D\u67E5\u627E GitHub \u4ED3\u5E93" : "\u6682\u65E0\u4ED3\u5E93"));
      }
      if (q.length >= 1) {
        const localSet = new Set(repos.map((r) => r.toLowerCase()));
        const merged = [];
        const seen = new Set(localSet);
        for (const item of remoteResults) {
          const k = item.repo.toLowerCase();
          if (seen.has(k)) continue;
          seen.add(k);
          merged.push(item);
        }
        const cachedMatches = (data.recentRemoteRepos || []).filter((item) => !seen.has(item.repo.toLowerCase())).map((item) => ({ item, score: fuzzyScoreRepo(item.repo, q) })).filter((entry) => entry.score > 0).sort((a, b) => b.score - a.score).map((entry) => entry.item);
        for (const item of cachedMatches) {
          seen.add(item.repo.toLowerCase());
          merged.push(item);
        }
        if (remoteLoading || merged.length || remoteError) {
          optionsList.append(el(
            "div",
            "pp-picker-section-title",
            remoteLoading ? "\u6B63\u5728\u641C\u7D22 GitHub \u4ED3\u5E93\u2026" : remoteError ? `\u8FDC\u7AEF\u641C\u7D22\u53D7\u9650\uFF1A${remoteError}` : "GitHub \u8FDC\u7AEF\u4ED3\u5E93"
          ));
        }
        for (const item of merged) {
          const info = el(
            "div",
            "pp-remote-info",
            el(
              "div",
              "pp-remote-head",
              el("span", "pp-repo-name", item.repo),
              item.stars > 0 ? el("span", "pp-count-pill", `\u2605 ${item.stars >= 1e3 ? (item.stars / 1e3).toFixed(1) + "k" : item.stars}`) : null
            ),
            item.description ? el("div", "pp-remote-desc", item.description) : null
          );
          optionsList.append(el(
            "div",
            "pp-repo-row remote",
            info,
            button("\u6DFB\u52A0", () => save("/repos/add", { repo: item.repo }), "link")
          ));
        }
      }
    }
    async function triggerRemoteSearch(q, immediate = false) {
      clearTimeout(remoteTimer);
      const query = String(q || "").trim();
      if (query.length < 2 || looksLikeDirectSlug(query) || !data.auth?.ok) {
        remoteLoading = false;
        remoteError = "";
        remoteResults = [];
        draw();
        return;
      }
      const run = async () => {
        const ticket = ++remoteTicket;
        remoteLoading = true;
        remoteError = "";
        draw();
        try {
          const res = await api2("/repos/search", { query, perPage: 8 });
          if (res.recentRemoteRepos) data.recentRemoteRepos = res.recentRemoteRepos;
          if (ticket !== remoteTicket || !pickerOpen) return;
          remoteResults = res.items || [];
        } catch (err) {
          if (ticket !== remoteTicket || !pickerOpen) return;
          remoteResults = [];
          remoteError = err.message || "\u641C\u7D22\u5931\u8D25";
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
    searchInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && searchInput.value.trim()) {
        if (looksLikeDirectSlug(searchInput.value)) save("/repos/add", { repo: searchInput.value.trim() }).catch(fail);
        else triggerRemoteSearch(searchInput.value, true);
      }
    });
    draw();
    const quickBar = el(
      "div",
      "pp-picker-quick",
      quickCount,
      el(
        "div",
        "pp-picker-quick-btns",
        button("\u5168\u9009", () => {
          repos.forEach((r) => selected.add(r));
          updateCount();
          draw();
        }, "link"),
        button("\u6709\u5F85\u529E", () => {
          selected.clear();
          (data.accountRepos || []).filter((e) => e.openIssuesCount > 0).forEach((e) => selected.add(e.repo));
          updateCount();
          draw();
        }, "link"),
        button("\u6E05\u7A7A", () => {
          selected.clear();
          updateCount();
          draw();
        }, "link")
      )
    );
    pickerMenu.replaceChildren(
      el("div", "pp-picker-add", searchInput, addBtn),
      quickBar,
      optionsList,
      el(
        "div",
        "pp-picker-footer",
        button("\u53D6\u6D88", () => {
          clearTimeout(remoteTimer);
          setPickerOpen(false);
        }, "ghost"),
        button("\u5E94\u7528\u9009\u62E9", () => save("/repos/select-multi", { repos: [...selected] }), "primary")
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
  document.addEventListener("click", onDocClick);
  async function reply(ref) {
    const ticket = ++modalGeneration;
    const info = await api2("/detail", { ...ref, close: false });
    if (ticket !== modalGeneration || info.viewer !== data.viewer || disposed) return;
    const { detail, allowedActions } = info;
    const { dialog, body } = modal(`#${ref.number} ${detail.title}`, `${ref.repo} \xB7 ${ref.kind === "pr" ? "Pull Request" : "Issue"}`);
    if (info.pendingDirect) {
      const pending = info.pendingDirect;
      const actionText = pending.mergePr ? "\u5408\u5E76\u540E\u8BC4\u8BBA" : pending.closeOnly ? "\u76F4\u63A5\u5173\u95ED\uFF08\u4E0D\u8BC4\u8BBA\uFF09" : pending.close ? "\u8BC4\u8BBA\u540E\u5173\u95ED" : "\u4EC5\u8BC4\u8BBA";
      body.append(el(
        "div",
        "pp-notice amber",
        el("div", "pp-notice-title", `\u68C0\u6D4B\u5230\u4E0A\u6B21\u672A\u5B8C\u6210\u7684\u76F4\u53D1\u64CD\u4F5C\uFF08${actionText}\uFF09`),
        el("pre", "pp-pre sm", pending.body),
        button("\u7EED\u505A\u672A\u5B8C\u6210\u6B65\u9AA4", async () => {
          if (!await confirmAction(`\u6838\u67E5 ${ref.repo}#${ref.number}\uFF0C\u7EE7\u7EED\u6267\u884C\u300C${actionText}\u300D\uFF1F`)) return;
          await api2("/direct-reply", { ...ref, ...pending });
          drafts.open(info.viewer, ref).request()("");
          dialog.close();
          notify("\u5DF2\u8865\u5B8C\u672A\u5B8C\u6210\u6B65\u9AA4", "success");
          await refresh();
        }, "primary")
      ));
    }
    function openLightbox(src, alt, origUrl) {
      const { body: lbBody } = modal(alt || "\u56FE\u7247\u9884\u89C8", origUrl ? "\u70B9\u51FB\u53F3\u4E0A\u89D2\u6216 Esc \u5173\u95ED" : "");
      const fullImg = el("img", "pp-lightbox-img");
      fullImg.src = src;
      fullImg.alt = alt || "\u56FE\u7247";
      fullImg.referrerPolicy = "no-referrer";
      const link = origUrl ? el("a", "pp-btn ghost pp-lightbox-link", "\u5728\u6D4F\u89C8\u5668\u6253\u5F00\u539F\u56FE \u2197") : null;
      if (link) {
        link.href = origUrl;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
      }
      appendNodes(lbBody, el("div", "pp-lightbox-stage", fullImg), link ? el("div", "pp-modal-footer", link) : null);
    }
    function makeImageNode(url, alt = "\u56FE\u7247") {
      const wrap = el("div", "pp-md-img-wrap");
      const img = el("img", "pp-md-img");
      img.alt = alt || "\u56FE\u7247";
      img.loading = "lazy";
      img.referrerPolicy = "no-referrer";
      img.title = "\u70B9\u51FB\u67E5\u770B\u5927\u56FE";
      let triedProxy = false;
      const showFallback = () => {
        const a = el("a", "pp-md-img-fallback", `\u{1F5BC} ${alt && alt !== "image" ? alt : "\u67E5\u770B\u56FE\u7247"} \u2197`);
        a.href = url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        wrap.replaceChildren(a);
      };
      img.onerror = async () => {
        if (triedProxy) return showFallback();
        triedProxy = true;
        try {
          const res = await api2("/image", { url });
          if (res?.dataUrl) {
            img.src = res.dataUrl;
            return;
          }
        } catch {
        }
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
        if (m[0].toLowerCase().startsWith("<img")) {
          const parsed = extractHtmlImgAttrs(m[0]);
          if (parsed) parent.append(makeImageNode(parsed.src, parsed.alt));
          else parent.append(document.createTextNode(m[0]));
        } else if (m[2]) {
          const src = safeHttpsUrl(m[2]);
          if (src) parent.append(makeImageNode(src, m[1] || "\u56FE\u7247"));
          else parent.append(document.createTextNode(m[0]));
        } else if (m[3]) {
          parent.append(el("code", "pp-md-inline-code", m[3]));
        } else if (m[5]) {
          const href = safeHttpsUrl(m[5]);
          if (href) {
            const a = el("a", "pp-md-link", m[4]);
            a.href = href;
            a.target = "_blank";
            a.rel = "noopener noreferrer";
            parent.append(a);
          } else {
            parent.append(document.createTextNode(m[0]));
          }
        } else if (m[6]) {
          parent.append(el("strong", "", m[6]));
        } else if (m[7]) {
          const rawUrl = m[7].replace(/[.,;:!?]+$/, "");
          const trail = m[7].slice(rawUrl.length);
          const href = safeHttpsUrl(rawUrl);
          if (href) {
            const label = rawUrl.length > 56 ? rawUrl.slice(0, 53) + "\u2026" : rawUrl;
            const a = el("a", "pp-md-link", label);
            a.href = href;
            a.title = rawUrl;
            a.target = "_blank";
            a.rel = "noopener noreferrer";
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
      const container = el("div", "pp-md");
      const lines = String(raw || "").replace(/\r\n/g, "\n").split("\n");
      let i = 0;
      let paraLines = [];
      const flushPara = () => {
        if (!paraLines.length) return;
        const p = el("div", "pp-md-p");
        paraLines.forEach((ln, idx) => {
          if (idx > 0) p.append(document.createElement("br"));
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
          container.append(el("pre", "pp-md-code", el("code", "", codeLines.join("\n"))));
          continue;
        }
        if (/^>\s?/.test(trimmed)) {
          flushPara();
          const qLines = [];
          while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
            qLines.push(lines[i].trim().replace(/^>\s?/, ""));
            i++;
          }
          const bq = el("blockquote", "pp-md-quote");
          bq.append(renderRichMarkdown(qLines.join("\n")));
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
          const h = el("div", `pp-md-h h${heading[1].length}`);
          appendInline(h, heading[2]);
          container.append(h);
          i++;
          continue;
        }
        const bullet = trimmed.match(/^(?:[-*+]|\d+\.)\s+(.+)$/);
        if (bullet) {
          flushPara();
          const li = el("div", "pp-md-li");
          li.append(el("span", "pp-md-bullet", "\u2022"));
          const span = el("span", "pp-md-li-body");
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
      const head = el(
        "div",
        "pp-msg-head",
        el("span", "pp-msg-author", `@${author || "unknown"}`),
        isOp ? el("span", "pp-msg-tag", "\u4F5C\u8005") : null,
        createdAt ? el("span", "pp-msg-time", formatRelTime(createdAt)) : null
      );
      return el("div", `pp-msg-card${isOp ? " op" : ""}`, head, renderRichMarkdown(text || "\uFF08\u6B63\u6587\u4E3A\u7A7A\uFF09"));
    }
    const threadWrap = el("div", "pp-thread-scroll");
    threadWrap.append(makeMessageCard({
      author: detail.author?.login,
      createdAt: detail.createdAt,
      text: detail.body || "\uFF08\u6B63\u6587\u4E3A\u7A7A\uFF09",
      isOp: true
    }));
    for (const c of detail.comments || []) {
      threadWrap.append(makeMessageCard({
        author: c.author,
        createdAt: c.createdAt,
        text: c.body,
        isOp: c.author && detail.author?.login && c.author.toLowerCase() === detail.author.login.toLowerCase()
      }));
    }
    const contextDetails = el(
      "details",
      "pp-discussion",
      el("summary", "pp-collapse-summary", `\u67E5\u770B\u539F\u6587\u4E0E\u8BA8\u8BBA\uFF08${detail.comments.length} \u6761\u8BC4\u8BBA\uFF09`),
      threadWrap
    );
    const isMaintainer = allowedActions.workflowRole === "maintainer";
    const draft = drafts.open(info.viewer, ref);
    const bodyArea = el("textarea", "pp-textarea");
    bodyArea.rows = 8;
    bodyArea.placeholder = "\u8F93\u5165\u56DE\u590D\u6B63\u6587\u2026";
    bodyArea.value = draft.edited ? draft.body : isMaintainer ? info.replyDraft : "";
    bodyArea.oninput = () => draft.edit(bodyArea.value);
    const choices = [["comment", "\u4EC5\u53D1\u8868\u8BC4\u8BBA"]];
    if (allowedActions.close) {
      choices.push(["close", ref.kind === "pr" ? "\u8BC4\u8BBA\u540E\u5173\u95ED PR" : "\u8BC4\u8BBA\u540E\u5173\u95ED Issue"]);
      choices.push(["close-only", ref.kind === "pr" ? "\u76F4\u63A5\u5173\u95ED PR\uFF08\u4E0D\u8BC4\u8BBA\uFF09" : "\u76F4\u63A5\u5173\u95ED Issue\uFF08\u4E0D\u8BC4\u8BBA\uFF09"]);
    }
    if (allowedActions.mergePr) choices.push(["merge", "Squash \u5408\u5E76\u540E\u8BC4\u8BBA"]);
    const modeSel = select(choices);
    const versionInput = input(info.targetVersion, "\u7559\u7A7A\u5199\u300C\u4E0B\u4E2A\u7248\u672C\u300D\uFF0C\u586B - \u7701\u7565");
    const shaInput = input(info.matchedSha, "\u77ED SHA\uFF0C\u5982 bbfc367");
    const tplSel = select(TEMPLATES, info.suggestedTemplate);
    const styleSel = select([["", "\u8DDF\u968F\u4ED3\u5E93\u98CE\u683C"], ...styleOptions()]);
    const buildArgs = () => ({
      ...ref,
      item: { repo: ref.repo, kind: ref.kind, number: ref.number, title: detail.title, state: detail.state, merged: detail.merged, labels: detail.labels },
      workflowRole: allowedActions.workflowRole,
      close: modeSel.value === "close" || modeSel.value === "close-only",
      closeOnly: modeSel.value === "close-only",
      mergePr: modeSel.value === "merge",
      template: tplSel.value,
      shortSha: shaInput.value,
      targetVersion: versionInput.value,
      overrideStyleId: styleSel.value
    });
    const bodyField = field("\u56DE\u590D\u6B63\u6587", bodyArea);
    const submitBtn = button("\u53D1\u5E03\u56DE\u590D", async () => {
      const isCloseOnly = modeSel.value === "close-only";
      if (!isCloseOnly && !bodyArea.value.trim()) throw new Error("\u8BF7\u586B\u5199\u56DE\u590D\u6B63\u6587\uFF0C\u6216\u9009\u62E9\u76F4\u63A5\u5173\u95ED\uFF08\u4E0D\u8BC4\u8BBA\uFF09");
      if (!await confirmAction(`\u786E\u8BA4\u5BF9 ${ref.repo}#${ref.number} \u6267\u884C\u300C${modeSel.selectedOptions[0].text}\u300D\uFF1F`, "\u786E\u8BA4\u6267\u884C", "\u53D6\u6D88")) return;
      await api2("/direct-reply", { ...buildArgs(), body: isCloseOnly ? "" : bodyArea.value });
      draft.request()("");
      dialog.close();
      notify(isCloseOnly ? `\u5DF2\u5173\u95ED #${ref.number}` : "\u5DF2\u53D1\u5E03\u56DE\u590D", "success");
      await refresh();
    }, "primary");
    function syncModeUi() {
      const isCloseOnly = modeSel.value === "close-only";
      bodyField.classList.toggle("hidden", isCloseOnly);
      submitBtn.textContent = isCloseOnly ? ref.kind === "pr" ? "\u5173\u95ED PR" : "\u5173\u95ED Issue" : modeSel.value === "close" ? "\u8BC4\u8BBA\u5E76\u5173\u95ED" : modeSel.value === "merge" ? "\u5408\u5E76\u5E76\u8BC4\u8BBA" : "\u53D1\u5E03\u56DE\u590D";
    }
    async function regenerate() {
      if (!isMaintainer || modeSel.value === "close-only") return;
      if (draft.edited && !await confirmAction("\u68C0\u6D4B\u5230\u4F60\u5DF2\u624B\u52A8\u7F16\u8F91\u8349\u7A3F\uFF0C\u662F\u5426\u7528\u6A21\u677F\u66FF\u6362\uFF1F", "\u66FF\u6362\u8349\u7A3F", "\u4FDD\u7559\u539F\u7A3F")) return;
      const apply2 = draft.request();
      const response = await api2("/draft", buildArgs());
      if (dialog.open && ticket === modalGeneration && apply2(response.draft)) bodyArea.value = draft.body;
    }
    modeSel.onchange = () => {
      syncModeUi();
      if (isMaintainer && modeSel.value !== "close-only") regenerate().catch(fail);
    };
    for (const ctrl of [styleSel, tplSel, versionInput, shaInput]) {
      ctrl.onchange = () => regenerate().catch(fail);
    }
    syncModeUi();
    appendNodes(
      body,
      contextDetails,
      detail.warnings?.length ? el("div", "pp-notice amber", detail.warnings.join("\uFF1B")) : null,
      !isMaintainer ? el("div", "pp-notice info", allowedActions.close ? `\u8FD9\u662F\u4F60\u672C\u4EBA\u63D0\u4EA4\u7684 ${ref.kind === "pr" ? "PR" : "Issue"}\uFF0C\u53EF\u53D1\u8868\u8BC4\u8BBA\u6216\u76F4\u63A5\u5173\u95ED\uFF1B\u4EE3\u7801\u63D0\u4EA4\u8BF7\u4F7F\u7528\u5361\u7247\u300C\u63A8\u9001\u5E76\u63D0 PR / \u63A8\u9001\u66F4\u65B0\u300D\u3002` : "\u5F53\u524D\u4E3A\u5916\u90E8\u8D21\u732E/\u5BA1\u9605\u6A21\u5F0F\uFF0C\u4EC5\u53D1\u8868\u666E\u901A\u8BC4\u8BBA\uFF1B\u4EE3\u7801\u63D0\u4EA4\u8BF7\u4F7F\u7528\u5361\u7247\u300C\u63A8\u9001\u5E76\u63D0 PR\u300D\u3002") : null,
      isMaintainer ? el("div", "pp-grid-2", field("\u6267\u884C\u52A8\u4F5C", modeSel), field("\u56DE\u590D\u98CE\u683C", styleSel)) : allowedActions.close ? field("\u6267\u884C\u52A8\u4F5C", modeSel) : null,
      isMaintainer ? el("div", "pp-grid-3", field("\u6A21\u677F\u7C7B\u578B", tplSel), field("\u63D0\u4EA4 SHA", shaInput), field("\u76EE\u6807\u7248\u672C", versionInput)) : null,
      bodyField,
      el(
        "div",
        "pp-modal-footer",
        button("\u53D6\u6D88", () => dialog.close(), "ghost"),
        isMaintainer ? button("\u5957\u7528\u6A21\u677F", regenerate, "secondary") : null,
        submitBtn
      )
    );
  }
  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = Object.assign(el("textarea", "pp-textarea"), { value: text, rows: 12, readOnly: true });
      modal("\u5C1A\u672A\u53D1\u9001\uFF0C\u8BF7\u624B\u52A8\u590D\u5236 Prompt").body.append(area);
      area.select();
    }
  }
  async function dispatch(path, ref, task) {
    const push = path === "/push-reply";
    const preview = host.preview?.(push, task) || false;
    const workspacePaths = !push ? await host.paths?.() || [] : void 0;
    const prepared = await api2(path, { ...ref, preview, workspacePaths, retry: push && task?.status === "failed" });
    const text = prepared.message || prepared.prompt;
    if (preview) {
      await copy(text);
      notify("\u5DF2\u590D\u5236\u5B8C\u6574 Prompt\uFF0C\u5C1A\u672A\u53D1\u9001", "info");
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
      await api2("/tasks/dispatch-ack", { taskId, runId, ...receipt });
      notify(receipt.delivered ? "\u5DF2\u6D3E\u53D1\u5230\u4F1A\u8BDD" : receipt.error, receipt.delivered ? "success" : "error");
    } else if (prepared.sessionId) {
      host.open?.(prepared.sessionId);
      notify("\u5DF2\u521B\u5EFA\u5E76\u6253\u5F00\u4F1A\u8BDD", "success");
    }
    await refresh();
  }
  function renderStatusBadge(task, item) {
    if (task?.historical) return el("span", "pp-badge muted", "\u5386\u53F2");
    if (task?.status && STATUS_META[task.status]) {
      const m = STATUS_META[task.status];
      return el("span", `pp-badge ${m.cls}`, m.pulse ? el("span", "pp-pulse") : null, m.text);
    }
    if (item.merged) return el("span", "pp-badge green", "\u5DF2\u5408\u5E76");
    if (item.state !== "open") return el("span", "pp-badge closed", "\u5DF2\u5173\u95ED");
    return el("span", "pp-badge open", "\u672A\u5F00\u59CB");
  }
  function card(item) {
    const { repo, number, kind: itemKind, allowedActions: actions } = item;
    const task = data.tasks?.[`${repo}#${number}`];
    const ref = { repo, number, kind: itemKind, viewer: data.viewer, taskId: task?.taskId, runId: task?.runId };
    const role = actions.workflowRole;
    const isAssignedToMe = !!data.viewer && (item.assignees || []).some((a) => (a.login || "").toLowerCase() === data.viewer.toLowerCase());
    const badges = el(
      "div",
      "pp-badge-row",
      role !== "maintainer" ? el("span", `pp-badge role-${role}`, role === "reviewer" ? "\u5BA1\u9605" : role === "author" ? "\u6211\u7684 PR" : "\u8D21\u732E") : null,
      isAssignedToMe && itemKind === "issue" ? el("span", "pp-badge green", "\u6211\u5DF2\u8BA4\u9886") : null,
      actions.assignedToOthers ? el("span", "pp-badge muted", "\u4ED6\u4EBA\u5DF2\u6307\u6D3E") : null,
      renderStatusBadge(task, item)
    );
    const repoShort = (data.selectedRepos || []).length > 1 ? `${repo} ` : "";
    const topRow = el(
      "div",
      "pp-card-top",
      el("span", "pp-item-id", `${repoShort}#${number}`),
      badges
    );
    const titleBtn = button(item.title, () => reply(ref), "title");
    const assigneesText = (item.assignees || []).map((a) => `@${a.login}`).join(", ");
    const metaRow = el(
      "div",
      "pp-card-meta",
      el("span", "pp-author", `@${item.author?.login || "unknown"}`),
      assigneesText ? el("span", "pp-dot-sep", "\xB7") : null,
      assigneesText ? el("span", "pp-assignee", `\u6307\u6D3E: ${assigneesText}`) : null,
      item.updatedAt ? el("span", "pp-dot-sep", "\xB7") : null,
      item.updatedAt ? el("span", "pp-time", formatRelTime(item.updatedAt)) : null,
      item.commentsCount > 0 ? el("span", "pp-dot-sep", "\xB7") : null,
      item.commentsCount > 0 ? el("span", "pp-time", `${item.commentsCount} \u8BC4\u8BBA`) : null
    );
    const labelsRow = item.labels?.length ? el("div", "pp-labels") : null;
    if (labelsRow) {
      for (const lbl of item.labels.slice(0, 5)) {
        const chip = el("span", "pp-label-chip", lbl.name);
        const hex = safeHexColor(lbl.color);
        if (hex) {
          chip.style.borderColor = `${hex}55`;
          chip.style.backgroundColor = `${hex}1f`;
        }
        labelsRow.append(chip);
      }
    }
    const article = el("article", "pp-card", topRow, titleBtn, metaRow, labelsRow);
    if (task?.prUrl && /^https:\/\//.test(task.prUrl)) {
      const link = Object.assign(el("a", "pp-pr-link", `PR #${task.prNumber}`), {
        href: task.prUrl,
        target: "_blank",
        rel: "noopener noreferrer"
      });
      if (host.link) link.onclick = (e) => {
        e.preventDefault();
        host.link(task.prUrl).catch(fail);
      };
      article.append(el(
        "div",
        "pp-pr-bar",
        link,
        task.prState ? el("span", "pp-badge muted", task.prState) : null,
        task.reviewDecision ? el("span", "pp-badge review", task.reviewDecision) : null
      ));
    }
    if (task?.status === "review" && task.localPath) {
      article.append(el("pre", "pp-git-box", `${task.currentBranch || task.branch}
${task.statusShort || "\u5DE5\u4F5C\u533A\u5E72\u51C0"}`));
    }
    if (task?.lastError) {
      article.append(el("div", "pp-card-error", task.lastError));
    }
    const btnRow = el("div", "pp-card-actions");
    const active = !task?.historical && ["running", "dispatching", "pushing"].includes(task?.status);
    const uncertain = task?.operation === "push" && ["unknown", "pr_submitted"].includes(task.status);
    if (actions.push || actions.retry) {
      const name = role === "author" ? "\u63A8\u9001\u66F4\u65B0" : role === "contributor" ? "\u63A8\u9001\u5E76\u63D0 PR" : "\u63A8\u9001\u5E76\u56DE\u590D";
      btnRow.append(button((actions.retry ? "\u91CD\u8BD5\uFF1A" : "") + name, () => dispatch("/push-reply", ref, task), "primary"));
    } else if (!active && !uncertain) {
      if (actions.solve) {
        btnRow.append(button(role === "author" ? "\u66F4\u65B0 PR" : role === "contributor" ? "\u53C2\u4E0E\u8D21\u732E" : "\u89E3\u51B3", () => dispatch("/solve", ref), "primary"));
      }
      btnRow.append(button(role === "reviewer" ? "\u5BA1\u9605" : "\u6838\u67E5", () => dispatch("/verify", ref), "secondary"));
    }
    if (uncertain) btnRow.append(button("\u6838\u67E5\u8FDC\u7AEF", () => refresh({ remoteOnly: true, target: ref }), "secondary"));
    if (task?.sessionId && host.open && !task.historical) btnRow.append(button("\u6253\u5F00\u4F1A\u8BDD", () => host.open(task.sessionId), "secondary"));
    const update = async (path) => {
      await api2(path, ref);
      await refresh();
    };
    if (task?.sessionId && task.operation !== "push" && ["running", "unknown"].includes(task.status) && !task.historical) {
      btnRow.append(button("\u786E\u8BA4\u5DF2\u5B8C\u6210", () => update("/tasks/confirm-first"), "secondary"));
    }
    if (active && task.operation !== "push") btnRow.append(button("\u53D6\u6D88", () => update("/tasks/cancel"), "ghost"));
    if (actions.reopen) {
      btnRow.append(button("\u91CD\u5F00", async () => {
        if (await confirmAction(`\u91CD\u65B0\u6253\u5F00 ${repo}#${number}\uFF1F`, "\u91CD\u65B0\u6253\u5F00", "\u53D6\u6D88")) await update("/reopen");
      }, "ghost"));
    }
    if (!active) btnRow.append(button(actions.close ? "\u56DE\u590D / \u5173\u95ED" : "\u76F4\u63A5\u56DE\u590D", () => reply(ref), "ghost"));
    article.append(btnRow);
    return article;
  }
  function renderItems(items) {
    const q = search.value.trim().toLowerCase();
    const visible = q ? (items || []).filter((item) => {
      const numStr = `#${item.number}`;
      return numStr.includes(q) || String(item.number) === q || item.repo.toLowerCase().includes(q) || item.title.toLowerCase().includes(q) || (item.author?.login || "").toLowerCase().includes(q) || (item.assignees || []).some((a) => (a.login || "").toLowerCase().includes(q)) || (item.labels || []).some((l) => (l.name || "").toLowerCase().includes(q));
    }) : items || [];
    list.replaceChildren(...visible.map(card));
    if (!visible.length) {
      list.append(el("div", "pp-empty", data.selectedRepos?.length ? "\u5F53\u524D\u7B5B\u9009\u4E0B\u6CA1\u6709\u5339\u914D\u7684\u6761\u76EE" : "\u70B9\u51FB\u4E0A\u65B9\u300C\u9009\u62E9\u4ED3\u5E93\u300D\u52FE\u9009\u6216\u6DFB\u52A0 GitHub \u4ED3\u5E93"));
    }
    if (filter === "unclaimed" && data.nextPages) {
      list.append(button("\u52A0\u8F7D\u66F4\u591A\u53EF\u8BA4\u9886 Issue", () => refresh({ nextPages: data.nextPages })));
    }
  }
  let refreshInFlight = false;
  let pollBackoffUntil = 0;
  async function refresh({ force = false, remoteOnly = false, target, nextPages } = {}) {
    const ticket = ++generation;
    refreshInFlight = true;
    try {
      const result = remoteOnly ? await api2("/tasks/check-remote", { repos: data.selectedRepos, kind, viewer: data.viewer, target }) : await api2("/items", { repos: data.selectedRepos, kind, filter, search: "", force, nextPages });
      if (ticket !== generation || disposed) return;
      if (data.viewer !== result.viewer) {
        modalGeneration++;
        pollBackoffUntil = 0;
        Object.assign(data, { items: [], tasks: {}, meta: {}, accountRepos: [], nextPages: null });
        list.replaceChildren();
        root.querySelectorAll("dialog").forEach((d) => d.close());
        return bootstrap();
      }
      const prevRepos = (data.repos || []).join(",");
      if (remoteOnly && !result.errors.length) {
        const changed = Object.entries(result.tasks).some(([id, task]) => ["review", "failed"].includes(task.status) && data.tasks[id]?.status !== task.status);
        if (changed) return refresh();
        for (const item of data.items) {
          const task = result.tasks[`${item.repo}#${item.number}`];
          if (task?.status === "closed" && ["closed", "merged"].includes(task.itemState)) {
            item.state = task.itemState;
            item.merged = item.state === "merged";
            item.allowedActions.solve = false;
          }
        }
      }
      if (nextPages) {
        const merged = new Map([...data.items, ...result.items].map((item) => [`${item.repo}#${item.number}`, item]));
        result.items = [...merged.values()].sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt));
      }
      Object.assign(data, result);
      if ((data.repos || []).join(",") !== prevRepos) renderPicker();
      host.observe?.(Object.values(data.tasks || {}), () => refresh({ force: true }), fail);
      renderItems(data.items);
      if (data.errors?.length) {
        const msg = data.errors.map((e) => `${e.repo}: ${e.error}`).join("\uFF1B");
        if (data.errors.some((entry) => isRateLimitError(entry.error))) pollBackoffUntil = Date.now() + 12e4;
        notify(msg, "error");
      }
    } catch (error) {
      if (ticket === generation && isRateLimitError(error)) {
        pollBackoffUntil = Date.now() + 12e4;
      }
      throw error;
    } finally {
      if (ticket === generation) refreshInFlight = false;
    }
  }
  async function bootstrap() {
    const result = await api2("/bootstrap", { workspacePaths: await host.paths?.() || [] });
    if (disposed) return;
    Object.assign(data, result);
    renderPicker();
    if (!data.auth?.ok) {
      list.replaceChildren(el("div", "pp-empty", "\u672A\u68C0\u6D4B\u5230 GitHub CLI \u767B\u5F55\uFF0C\u8BF7\u5728\u7EC8\u7AEF\u6267\u884C gh auth login \u540E\u70B9\u51FB\u53F3\u4E0A\u89D2\u5237\u65B0\u3002"));
      notify(data.auth?.error || "GitHub CLI \u672A\u767B\u5F55", "error");
      return;
    }
    await refresh();
  }
  const filterTabs = el("div", "pp-segmented");
  const filterTabMap = /* @__PURE__ */ new Map();
  function syncFilterTabs() {
    const unclaimedTab = filterTabMap.get("unclaimed");
    if (unclaimedTab) unclaimedTab.classList.toggle("hidden", kind !== "issue");
    if (kind !== "issue" && filter === "unclaimed") filter = "open";
    for (const [id, tab] of filterTabMap) tab.classList.toggle("active", id === filter);
  }
  for (const [id, label, title] of [
    ["open", "\u672A\u5173\u95ED", "\u6240\u6709\u672A\u5173\u95ED\u6761\u76EE"],
    ["unclaimed", "\u53EF\u8BA4\u9886", "\u672A\u88AB\u4ED6\u4EBA\u8BA4\u9886\u7684\u672A\u5173\u95ED Issue\uFF08\u672A\u6307\u6D3E\u6216\u4EC5\u6307\u6D3E\u7ED9\u81EA\u5DF1\uFF09"],
    ["all", "\u5168\u90E8", "\u5305\u542B\u5DF2\u5173\u95ED\u6761\u76EE"],
    ["mine", "\u6211\u7684", "\u6211\u8BA4\u9886\u3001\u521B\u5EFA\u6216\u53C2\u4E0E\u8BA8\u8BBA\u7684\u672A\u5173\u95ED\u6761\u76EE"]
  ]) {
    const tab = button(label, () => {
      filter = id;
      syncFilterTabs();
      list.replaceChildren(el("div", "pp-empty", "\u52A0\u8F7D\u4E2D\u2026"));
      return refresh();
    }, "seg", { lock: false });
    tab.title = title;
    filterTabMap.set(id, tab);
    filterTabs.append(tab);
  }
  const kindTabs = el("div", "pp-segmented");
  for (const [id, label] of [["issue", "Issue"], ["pr", "PR"]]) {
    const tab = button(label, () => {
      kind = id;
      for (const c of kindTabs.children) c.classList.remove("active");
      tab.classList.add("active");
      syncFilterTabs();
      list.replaceChildren(el("div", "pp-empty", "\u52A0\u8F7D\u4E2D\u2026"));
      return refresh();
    }, "seg", { lock: false });
    if (id === kind) tab.classList.add("active");
    kindTabs.append(tab);
  }
  syncFilterTabs();
  search.oninput = () => {
    renderItems(data.items);
  };
  const reloadBtn = iconButton(ICONS.refresh(), "\u5237\u65B0\u5217\u8868", async (btn) => {
    btn.classList.add("spinning");
    try {
      await (data.viewer ? refresh({ force: true }) : bootstrap());
    } finally {
      btn.classList.remove("spinning");
    }
  });
  const cfgBtn = iconButton(ICONS.settings(), "\u4ED3\u5E93\u4E0E\u98CE\u683C\u914D\u7F6E", () => {
    settingsOpen = !settingsOpen;
    if (settingsOpen) renderSettings();
    settings.classList.toggle("hidden", !settingsOpen);
  });
  const dockBtn = host.dock ? iconButton(ICONS.dock(), "\u505C\u9760\u53F3\u4FA7\u680F", host.dock) : null;
  const header = el(
    "header",
    "pp-header",
    el(
      "div",
      "pp-title-row",
      el("div", "pp-brand", ICONS.brand(), el("span", "pp-title", "PatchPier")),
      el("div", "pp-header-actions", dockBtn, reloadBtn, cfgBtn)
    ),
    pickerWrap,
    el("div", "pp-bar-row", kindTabs, filterTabs),
    searchWrap
  );
  root.classList.add("pp-root");
  root.replaceChildren(header, banner, settings, list);
  bootstrap().catch(fail);
  const timer = setInterval(() => {
    if (disposed || refreshInFlight || document.hidden || Date.now() < pollBackoffUntil) return;
    if (Object.values(data.tasks || {}).some(shouldPollTask)) {
      refresh({ remoteOnly: true }).catch(fail);
    }
  }, 3e4);
  return () => {
    disposed = true;
    clearInterval(timer);
    clearTimeout(searchTimer);
    clearTimeout(bannerTimer);
    document.removeEventListener("click", onDocClick);
    host.dispose?.();
    root.replaceChildren();
  };
}

// packages/ui/styles.css
var styles_default = ':host, :root {\n  color-scheme: light dark;\n  --pp-bg: var(--color-background-primary, var(--background, var(--dsw-alias-bg-base, #141416)));\n  --pp-surface: var(--color-background-secondary, var(--card, var(--dsw-alias-bg-layer-1, #1b1b1e)));\n  --pp-surface-2: var(--secondary, var(--dsw-alias-bg-layer-2, #232328));\n  --pp-surface-hover: var(--dsw-alias-interactive-bg-hover, #2b2b32);\n  --pp-border: var(--color-border-primary, var(--border, var(--dsw-alias-border-l1, rgba(255, 255, 255, 0.09))));\n  --pp-border-strong: var(--dsw-alias-border-l2, rgba(255, 255, 255, 0.16));\n  --pp-text: var(--color-text-primary, var(--foreground, var(--dsw-alias-label-primary, #ececef)));\n  --pp-text-muted: var(--color-text-secondary, var(--muted-foreground, var(--dsw-alias-label-secondary, #8e8e98)));\n  --pp-primary-bg: #f4f4f5;\n  --pp-primary-fg: #111113;\n  --pp-primary-hover: #ffffff;\n  --pp-blue-bg: rgba(59, 130, 246, 0.16);\n  --pp-blue-fg: #60a5fa;\n  --pp-amber-bg: rgba(245, 158, 11, 0.15);\n  --pp-amber-fg: #f5b942;\n  --pp-green-bg: rgba(34, 197, 94, 0.15);\n  --pp-green-fg: #4ade80;\n  --pp-red-bg: rgba(239, 68, 68, 0.15);\n  --pp-red-fg: #f87171;\n  --pp-purple-bg: rgba(168, 85, 247, 0.16);\n  --pp-purple-fg: #c084fc;\n}\n\n@media (prefers-color-scheme: light) {\n  :host, :root {\n    --pp-bg: var(--color-background-primary, var(--background, #fafafa));\n    --pp-surface: var(--color-background-secondary, var(--card, #ffffff));\n    --pp-surface-2: var(--secondary, #f2f2f5);\n    --pp-surface-hover: #e7e7ec;\n    --pp-border: var(--color-border-primary, var(--border, rgba(0, 0, 0, 0.09)));\n    --pp-border-strong: rgba(0, 0, 0, 0.16);\n    --pp-text: var(--color-text-primary, var(--foreground, #18181b));\n    --pp-text-muted: var(--color-text-secondary, var(--muted-foreground, #63636e));\n    --pp-primary-bg: #18181b;\n    --pp-primary-fg: #ffffff;\n    --pp-primary-hover: #27272a;\n    --pp-blue-bg: rgba(37, 99, 235, 0.12);\n    --pp-blue-fg: #1d4ed8;\n    --pp-amber-bg: rgba(217, 119, 6, 0.12);\n    --pp-amber-fg: #b45309;\n    --pp-green-bg: rgba(22, 163, 74, 0.12);\n    --pp-green-fg: #15803d;\n    --pp-red-bg: rgba(220, 38, 38, 0.12);\n    --pp-red-fg: #b91c1c;\n    --pp-purple-bg: rgba(147, 51, 234, 0.12);\n    --pp-purple-fg: #7e22ce;\n  }\n}\n\n*, *::before, *::after { box-sizing: border-box; min-width: 0; }\n\n:host, html, body {\n  margin: 0;\n  padding: 0;\n  height: 100%;\n  background: var(--pp-bg);\n  color: var(--pp-text);\n  font: 13px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", Roboto, sans-serif;\n  -webkit-font-smoothing: antialiased;\n}\n:host { display: block; }\n\n.hidden { display: none !important; }\n\n.pp-root {\n  display: flex;\n  flex-direction: column;\n  height: 100%;\n  min-height: 100%;\n  background: var(--pp-bg);\n  color: var(--pp-text);\n  overflow: hidden;\n}\n\n/* Header */\n.pp-header {\n  flex: none;\n  padding: 12px 12px 10px;\n  border-bottom: 1px solid var(--pp-border);\n  background: var(--pp-bg);\n  display: flex;\n  flex-direction: column;\n  gap: 8px;\n}\n\n.pp-title-row {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px;\n}\n\n.pp-brand {\n  display: inline-flex;\n  align-items: center;\n  gap: 7px;\n  color: var(--pp-text);\n}\n\n.pp-title {\n  font-size: 14px;\n  font-weight: 600;\n  letter-spacing: -0.01em;\n}\n\n.pp-header-actions {\n  display: flex;\n  align-items: center;\n  gap: 2px;\n}\n\n.pp-icon-btn {\n  width: 26px;\n  height: 26px;\n  padding: 0;\n  border: none;\n  border-radius: 6px;\n  background: transparent;\n  color: var(--pp-text-muted);\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  cursor: pointer;\n  transition: background 0.15s, color 0.15s;\n}\n.pp-icon-btn:hover { background: var(--pp-surface-2); color: var(--pp-text); }\n.pp-icon-btn.sm { width: 22px; height: 22px; }\n.pp-icon-btn.spinning svg { animation: pp-spin 0.8s linear infinite; }\n@keyframes pp-spin { to { transform: rotate(360deg); } }\n\n/* Repo Picker */\n.pp-picker-wrap { position: relative; }\n\n.pp-picker-trigger {\n  width: 100%;\n  height: 30px;\n  padding: 0 10px;\n  border-radius: 7px;\n  border: 1px solid var(--pp-border-strong);\n  background: var(--pp-surface);\n  color: var(--pp-text);\n  font: inherit;\n  font-size: 12.5px;\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px;\n  cursor: pointer;\n  transition: border-color 0.15s, background 0.15s;\n}\n.pp-picker-trigger:hover, .pp-picker-trigger.open {\n  background: var(--pp-surface-2);\n  border-color: var(--pp-border-strong);\n}\n.pp-picker-label {\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n  text-align: left;\n  font-weight: 500;\n}\n\n.pp-picker-menu {\n  margin-top: 6px;\n  padding: 10px;\n  border-radius: 10px;\n  border: 1px solid var(--pp-border-strong);\n  background: var(--pp-surface);\n  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.35);\n  display: flex;\n  flex-direction: column;\n  gap: 8px;\n}\n\n.pp-picker-add {\n  display: flex;\n  align-items: center;\n  gap: 6px;\n}\n.pp-picker-add .pp-input { flex: 1; }\n\n.pp-picker-quick {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 6px;\n}\n.pp-picker-quick-btns { display: flex; align-items: center; gap: 8px; }\n.pp-muted-xs { font-size: 11.5px; color: var(--pp-text-muted); }\n\n.pp-picker-list {\n  max-height: 220px;\n  overflow-y: auto;\n  display: flex;\n  flex-direction: column;\n  gap: 2px;\n  padding-right: 2px;\n}\n\n.pp-repo-row {\n  display: flex;\n  flex-direction: row;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px;\n  padding: 5px 6px;\n  border-radius: 6px;\n  transition: background 0.12s;\n}\n.pp-repo-row:hover { background: var(--pp-surface-2); }\n\n.pp-repo-check {\n  flex: 1;\n  display: flex;\n  flex-direction: row;\n  align-items: center;\n  gap: 8px;\n  cursor: pointer;\n  overflow: hidden;\n}\n\n.pp-checkbox {\n  width: 14px;\n  height: 14px;\n  margin: 0;\n  flex: none;\n  accent-color: var(--pp-blue-fg);\n  cursor: pointer;\n}\n\n.pp-repo-name {\n  font-size: 12.5px;\n  color: var(--pp-text);\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.pp-repo-right {\n  flex: none;\n  display: inline-flex;\n  align-items: center;\n  gap: 6px;\n}\n\n.pp-count-pill {\n  font-size: 11px;\n  line-height: 1;\n  padding: 3px 6px;\n  border-radius: 999px;\n  background: var(--pp-surface-2);\n  color: var(--pp-text-muted);\n  border: 1px solid var(--pp-border);\n}\n\n.pp-picker-footer {\n  display: flex;\n  justify-content: flex-end;\n  gap: 6px;\n  padding-top: 6px;\n  border-top: 1px solid var(--pp-border);\n}\n\n.pp-picker-section-title {\n  margin-top: 6px;\n  padding: 6px 4px 2px;\n  border-top: 1px solid var(--pp-border);\n  font-size: 11px;\n  font-weight: 600;\n  color: var(--pp-text-muted);\n}\n\n.pp-repo-row.remote { align-items: flex-start; }\n.pp-remote-info { flex: 1; display: flex; flex-direction: column; gap: 2px; overflow: hidden; }\n.pp-remote-head { display: flex; align-items: center; gap: 6px; overflow: hidden; }\n.pp-remote-desc {\n  font-size: 11px;\n  color: var(--pp-text-muted);\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n/* Segmented Tabs & Search */\n.pp-bar-row {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 6px;\n  flex-wrap: wrap;\n}\n\n.pp-segmented {\n  display: inline-flex;\n  align-items: center;\n  padding: 2px;\n  gap: 2px;\n  border-radius: 7px;\n  background: var(--pp-surface);\n  border: 1px solid var(--pp-border);\n}\n\n.pp-btn.seg {\n  height: 23px;\n  padding: 0 9px;\n  border: none;\n  border-radius: 5px;\n  background: transparent;\n  color: var(--pp-text-muted);\n  font-size: 12px;\n  font-weight: 500;\n}\n.pp-btn.seg:hover { color: var(--pp-text); background: transparent; }\n.pp-btn.seg.active {\n  background: var(--pp-surface-2);\n  color: var(--pp-text);\n  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);\n}\n\n.pp-search-wrap {\n  display: flex;\n  align-items: center;\n  gap: 7px;\n  height: 30px;\n  padding: 0 9px;\n  border-radius: 7px;\n  border: 1px solid var(--pp-border);\n  background: var(--pp-surface);\n  color: var(--pp-text-muted);\n}\n.pp-search-wrap:focus-within { border-color: var(--pp-border-strong); }\n.pp-search-input {\n  flex: 1;\n  border: none;\n  background: transparent;\n  color: var(--pp-text);\n  font: inherit;\n  font-size: 12.5px;\n  outline: none;\n}\n.pp-search-input::placeholder { color: var(--pp-text-muted); }\n\n/* Banner */\n.pp-banner {\n  flex: none;\n  margin: 8px 12px 0;\n  padding: 7px 10px;\n  border-radius: 8px;\n  font-size: 12px;\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px;\n  background: var(--pp-blue-bg);\n  color: var(--pp-blue-fg);\n}\n.pp-banner[data-type="success"] { background: var(--pp-green-bg); color: var(--pp-green-fg); }\n.pp-banner[data-type="error"] { background: var(--pp-red-bg); color: var(--pp-red-fg); }\n.pp-banner-text { overflow-wrap: anywhere; }\n\n/* Settings Drawer */\n.pp-drawer {\n  flex: none;\n  margin: 8px 12px 0;\n  padding: 12px;\n  border-radius: 10px;\n  border: 1px solid var(--pp-border-strong);\n  background: var(--pp-surface);\n  display: flex;\n  flex-direction: column;\n  gap: 10px;\n  max-height: 60vh;\n  overflow-y: auto;\n}\n.pp-drawer-head {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n}\n.pp-drawer-title { font-size: 13px; font-weight: 600; }\n.pp-drawer-actions {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px;\n  padding-top: 4px;\n  flex-wrap: wrap;\n}\n\n/* Forms */\n.pp-stack { display: flex; flex-direction: column; gap: 9px; }\n.pp-field { display: flex; flex-direction: column; gap: 4px; }\n.pp-input-row { display: flex; align-items: center; gap: 6px; }\n.pp-input-row .pp-input { flex: 1; }\n.pp-locate-list { display: flex; flex-direction: column; gap: 4px; margin-top: 4px; }\n.pp-locate-list .pp-btn { justify-content: flex-start; text-align: left; height: auto; padding: 5px 8px; white-space: normal; overflow-wrap: anywhere; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11.5px; }\n.pp-label { font-size: 11.5px; font-weight: 500; color: var(--pp-text-muted); }\n.pp-grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(125px, 1fr)); gap: 8px; }\n.pp-grid-3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(100px, 1fr)); gap: 8px; }\n.pp-row-between { display: flex; align-items: center; justify-content: space-between; gap: 8px; }\n\n.pp-input, .pp-select, .pp-textarea {\n  width: 100%;\n  border-radius: 7px;\n  border: 1px solid var(--pp-border-strong);\n  background: var(--pp-bg);\n  color: var(--pp-text);\n  font: inherit;\n  font-size: 12.5px;\n  outline: none;\n  transition: border-color 0.15s;\n}\n.pp-input, .pp-select { height: 30px; padding: 0 9px; }\n.pp-input.sm { height: 28px; font-size: 12px; }\n.pp-textarea {\n  padding: 8px 10px;\n  resize: vertical;\n  line-height: 1.5;\n  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;\n  font-size: 12px;\n}\n.pp-input:focus, .pp-select:focus, .pp-textarea:focus { border-color: var(--pp-blue-fg); }\n.pp-input[readonly], .pp-textarea[readonly] { opacity: 0.72; }\n\n/* Buttons */\n.pp-btn {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  gap: 5px;\n  height: 27px;\n  padding: 0 10px;\n  border-radius: 6px;\n  font: inherit;\n  font-size: 12px;\n  font-weight: 500;\n  cursor: pointer;\n  white-space: nowrap;\n  transition: background 0.14s, color 0.14s, border-color 0.14s, opacity 0.14s;\n}\n.pp-btn:disabled { opacity: 0.5; cursor: progress; }\n\n.pp-btn.primary {\n  border: 1px solid transparent;\n  background: var(--pp-primary-bg);\n  color: var(--pp-primary-fg);\n}\n.pp-btn.primary:hover:not(:disabled) { background: var(--pp-primary-hover); }\n\n.pp-btn.secondary {\n  border: 1px solid var(--pp-border-strong);\n  background: var(--pp-surface-2);\n  color: var(--pp-text);\n}\n.pp-btn.secondary:hover:not(:disabled) { background: var(--pp-surface-hover); }\n\n.pp-btn.ghost {\n  border: 1px solid var(--pp-border);\n  background: transparent;\n  color: var(--pp-text-muted);\n}\n.pp-btn.ghost:hover:not(:disabled) { background: var(--pp-surface-2); color: var(--pp-text); }\n\n.pp-btn.danger {\n  border: 1px solid transparent;\n  background: var(--pp-red-bg);\n  color: var(--pp-red-fg);\n}\n.pp-btn.danger:hover:not(:disabled) { filter: brightness(1.1); }\n\n.pp-btn.link, .pp-btn.link-danger {\n  height: auto;\n  padding: 2px 4px;\n  border: none;\n  background: transparent;\n  font-size: 11.5px;\n  color: var(--pp-blue-fg);\n}\n.pp-btn.link-danger { color: var(--pp-text-muted); }\n.pp-btn.link-danger:hover { color: var(--pp-red-fg); }\n\n.pp-btn.title {\n  height: auto;\n  padding: 0;\n  border: none;\n  background: transparent;\n  color: var(--pp-text);\n  font-size: 13.5px;\n  font-weight: 600;\n  line-height: 1.4;\n  text-align: left;\n  white-space: normal;\n  justify-content: flex-start;\n  overflow-wrap: anywhere;\n}\n.pp-btn.title:hover { color: var(--pp-blue-fg); }\n\n/* List & Cards */\n.pp-list {\n  flex: 1;\n  overflow-y: auto;\n  padding: 10px 12px 18px;\n  display: flex;\n  flex-direction: column;\n  gap: 8px;\n}\n\n.pp-card {\n  padding: 11px 12px;\n  border-radius: 10px;\n  border: 1px solid var(--pp-border);\n  background: var(--pp-surface);\n  display: flex;\n  flex-direction: column;\n  gap: 7px;\n  transition: border-color 0.15s;\n}\n.pp-card:hover { border-color: var(--pp-border-strong); }\n\n.pp-card-top {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 6px;\n}\n\n.pp-item-id {\n  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;\n  font-size: 11.5px;\n  color: var(--pp-text-muted);\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.pp-badge-row {\n  flex: none;\n  display: inline-flex;\n  align-items: center;\n  gap: 5px;\n}\n\n.pp-badge {\n  display: inline-flex;\n  align-items: center;\n  gap: 4px;\n  padding: 2px 7px;\n  border-radius: 999px;\n  font-size: 11px;\n  font-weight: 500;\n  line-height: 1.3;\n  background: var(--pp-surface-2);\n  color: var(--pp-text-muted);\n}\n.pp-badge.running { background: var(--pp-blue-bg); color: var(--pp-blue-fg); }\n.pp-badge.review { background: var(--pp-amber-bg); color: var(--pp-amber-fg); }\n.pp-badge.green { background: var(--pp-green-bg); color: var(--pp-green-fg); }\n.pp-badge.error { background: var(--pp-red-bg); color: var(--pp-red-fg); }\n.pp-badge.role-contributor, .pp-badge.role-author { background: var(--pp-purple-bg); color: var(--pp-purple-fg); }\n.pp-badge.role-reviewer { background: var(--pp-blue-bg); color: var(--pp-blue-fg); }\n.pp-badge.closed { opacity: 0.72; }\n\n.pp-pulse {\n  width: 6px;\n  height: 6px;\n  border-radius: 50%;\n  background: currentColor;\n  animation: pp-pulse 1.2s ease-in-out infinite;\n}\n@keyframes pp-pulse { 50% { opacity: 0.3; } }\n\n.pp-card-meta {\n  display: flex;\n  align-items: center;\n  gap: 5px;\n  flex-wrap: wrap;\n  font-size: 11.5px;\n  color: var(--pp-text-muted);\n}\n\n.pp-labels {\n  display: flex;\n  align-items: center;\n  gap: 5px;\n  flex-wrap: wrap;\n}\n.pp-label-chip {\n  font-size: 11px;\n  padding: 1px 7px;\n  border-radius: 999px;\n  border: 1px solid var(--pp-border);\n  background: var(--pp-surface-2);\n  color: var(--pp-text);\n}\n\n.pp-pr-bar {\n  display: flex;\n  align-items: center;\n  gap: 6px;\n  flex-wrap: wrap;\n  padding: 5px 8px;\n  border-radius: 7px;\n  background: var(--pp-surface-2);\n  font-size: 12px;\n}\n.pp-pr-link {\n  color: var(--pp-green-fg);\n  font-weight: 500;\n  text-decoration: none;\n}\n.pp-pr-link:hover { text-decoration: underline; }\n\n.pp-git-box {\n  margin: 0;\n  padding: 7px 9px;\n  border-radius: 7px;\n  border: 1px solid var(--pp-border);\n  background: var(--pp-bg);\n  color: var(--pp-text-muted);\n  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;\n  font-size: 11.5px;\n  white-space: pre-wrap;\n  max-height: 96px;\n  overflow: auto;\n}\n\n.pp-card-error {\n  font-size: 11.5px;\n  color: var(--pp-red-fg);\n  background: var(--pp-red-bg);\n  padding: 5px 8px;\n  border-radius: 6px;\n  overflow-wrap: anywhere;\n}\n\n.pp-card-actions {\n  display: flex;\n  align-items: center;\n  gap: 6px;\n  flex-wrap: wrap;\n  padding-top: 2px;\n}\n\n.pp-empty {\n  padding: 36px 16px;\n  text-align: center;\n  color: var(--pp-text-muted);\n  font-size: 12.5px;\n}\n.pp-empty-inline {\n  padding: 10px 6px;\n  text-align: center;\n  color: var(--pp-text-muted);\n  font-size: 12px;\n}\n\n/* Modals */\n.pp-modal {\n  padding: 0;\n  border: 1px solid var(--pp-border-strong);\n  border-radius: 12px;\n  background: var(--pp-surface);\n  color: var(--pp-text);\n  width: min(94vw, 520px);\n  max-height: 90vh;\n  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.52);\n  overflow: hidden;\n}\n.pp-modal[open] {\n  display: flex;\n  flex-direction: column;\n}\n.pp-modal::backdrop {\n  background: rgba(0, 0, 0, 0.56);\n  backdrop-filter: blur(3px);\n}\n\n.pp-modal-header {\n  flex: none;\n  padding: 12px 14px;\n  border-bottom: 1px solid var(--pp-border);\n  display: flex;\n  align-items: flex-start;\n  justify-content: space-between;\n  gap: 10px;\n}\n.pp-modal-title-group { display: flex; flex-direction: column; gap: 2px; overflow: hidden; }\n.pp-modal-title { font-size: 14px; font-weight: 600; overflow-wrap: anywhere; }\n.pp-modal-sub { font-size: 11.5px; color: var(--pp-text-muted); }\n\n.pp-modal-output {\n  flex: none;\n  margin: 10px 14px 0;\n  padding: 7px 10px;\n  border-radius: 7px;\n  font-size: 12px;\n  background: var(--pp-blue-bg);\n  color: var(--pp-blue-fg);\n}\n.pp-modal-output[data-type="error"] { background: var(--pp-red-bg); color: var(--pp-red-fg); }\n.pp-modal-output[data-type="success"] { background: var(--pp-green-bg); color: var(--pp-green-fg); }\n\n.pp-modal-body {\n  flex: 1;\n  overflow-y: auto;\n  padding: 12px 14px 14px;\n  display: flex;\n  flex-direction: column;\n  gap: 10px;\n}\n\n.pp-modal-footer {\n  display: flex;\n  align-items: center;\n  justify-content: flex-end;\n  gap: 8px;\n  flex-wrap: wrap;\n  padding-top: 4px;\n}\n\n.pp-confirm-text { margin: 4px 0; font-size: 13px; line-height: 1.55; }\n\n/* Style Editor Pills */\n.pp-style-editor { display: flex; flex-direction: column; gap: 10px; }\n.pp-pills { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }\n.pp-btn.pill {\n  height: 25px;\n  padding: 0 10px;\n  border-radius: 999px;\n  border: 1px solid var(--pp-border);\n  background: transparent;\n  color: var(--pp-text-muted);\n  font-size: 11.5px;\n}\n.pp-btn.pill:hover { color: var(--pp-text); background: var(--pp-surface-2); }\n.pp-btn.pill.active {\n  background: var(--pp-primary-bg);\n  color: var(--pp-primary-fg);\n  border-color: transparent;\n}\n.pp-var-hint {\n  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;\n  font-size: 11px;\n  color: var(--pp-text-muted);\n  line-height: 1.5;\n}\n\n/* Collapse & Notices */\n.pp-collapse {\n  border: 1px solid var(--pp-border);\n  border-radius: 8px;\n  background: var(--pp-bg);\n  padding: 8px 10px;\n}\n.pp-collapse-summary {\n  cursor: pointer;\n  font-size: 12px;\n  font-weight: 500;\n  color: var(--pp-text-muted);\n}\n.pp-collapse-summary:hover { color: var(--pp-text); }\n\n.pp-pre {\n  margin: 8px 0 0;\n  white-space: pre-wrap;\n  overflow-wrap: anywhere;\n  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;\n  font-size: 11.5px;\n  line-height: 1.5;\n  color: var(--pp-text);\n  max-height: 180px;\n  overflow: auto;\n}\n.pp-pre.sm { max-height: 100px; }\n.pp-pre.comment {\n  padding-top: 8px;\n  border-top: 1px solid var(--pp-border);\n}\n\n/* Discussion Thread & Rich Markdown */\n.pp-discussion {\n  border: 1px solid var(--pp-border);\n  border-radius: 10px;\n  background: var(--pp-bg);\n  overflow: hidden;\n}\n.pp-discussion > .pp-collapse-summary {\n  padding: 8px 11px;\n  user-select: none;\n  list-style-position: inside;\n}\n.pp-discussion[open] > .pp-collapse-summary {\n  border-bottom: 1px solid var(--pp-border);\n  background: var(--pp-surface);\n}\n.pp-thread-scroll {\n  display: flex;\n  flex-direction: column;\n  gap: 8px;\n  padding: 9px;\n  max-height: 46vh;\n  overflow-y: auto;\n}\n.pp-msg-card {\n  border: 1px solid var(--pp-border);\n  border-radius: 8px;\n  background: var(--pp-surface);\n  padding: 9px 11px;\n  display: flex;\n  flex-direction: column;\n  gap: 6px;\n}\n.pp-msg-card.op {\n  border-color: var(--pp-border-strong);\n}\n.pp-msg-head {\n  display: flex;\n  align-items: center;\n  gap: 6px;\n  font-size: 11.5px;\n  padding-bottom: 5px;\n  border-bottom: 1px solid var(--pp-border);\n}\n.pp-msg-author {\n  font-weight: 600;\n  color: var(--pp-text);\n}\n.pp-msg-tag {\n  font-size: 10px;\n  font-weight: 500;\n  padding: 1px 6px;\n  border-radius: 999px;\n  background: var(--pp-blue-bg);\n  color: var(--pp-blue-fg);\n}\n.pp-msg-time {\n  margin-left: auto;\n  font-size: 11px;\n  color: var(--pp-text-muted);\n}\n\n.pp-md {\n  display: flex;\n  flex-direction: column;\n  gap: 6px;\n  font-size: 12.5px;\n  line-height: 1.55;\n  color: var(--pp-text);\n  overflow-wrap: anywhere;\n}\n.pp-md-p { margin: 0; }\n.pp-md-h { font-weight: 600; margin-top: 2px; }\n.pp-md-h.h1 { font-size: 14px; }\n.pp-md-h.h2 { font-size: 13.5px; }\n.pp-md-h.h3, .pp-md-h.h4 { font-size: 12.5px; }\n.pp-md-li { display: flex; align-items: flex-start; gap: 6px; padding-left: 2px; }\n.pp-md-bullet { color: var(--pp-text-muted); flex: none; }\n.pp-md-li-body { flex: 1; }\n.pp-md-quote {\n  margin: 2px 0;\n  padding: 6px 10px;\n  border-left: 3px solid var(--pp-border-strong);\n  background: rgba(127, 127, 127, 0.08);\n  border-radius: 0 6px 6px 0;\n  color: var(--pp-text-muted);\n}\n.pp-md-quote .pp-md { font-size: 12px; color: var(--pp-text-muted); }\n.pp-md-code {\n  margin: 2px 0;\n  padding: 8px 10px;\n  border-radius: 6px;\n  background: var(--pp-bg);\n  border: 1px solid var(--pp-border);\n  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;\n  font-size: 11.5px;\n  line-height: 1.45;\n  overflow-x: auto;\n  white-space: pre;\n}\n.pp-md-inline-code {\n  padding: 1px 5px;\n  border-radius: 4px;\n  background: rgba(127, 127, 127, 0.16);\n  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;\n  font-size: 11.5px;\n}\n.pp-md-link {\n  color: var(--pp-blue-fg);\n  text-decoration: none;\n  word-break: break-all;\n}\n.pp-md-link:hover { text-decoration: underline; }\n.pp-md-img-wrap {\n  margin: 4px 0;\n  display: flex;\n  align-items: flex-start;\n}\n.pp-md-img {\n  max-width: 100%;\n  max-height: 240px;\n  width: auto;\n  height: auto;\n  object-fit: contain;\n  border-radius: 6px;\n  border: 1px solid var(--pp-border);\n  background: var(--pp-bg);\n  cursor: zoom-in;\n  transition: border-color 0.15s, transform 0.15s;\n}\n.pp-md-img:hover { border-color: var(--pp-border-strong); }\n.pp-md-img-fallback {\n  display: inline-flex;\n  align-items: center;\n  gap: 4px;\n  padding: 5px 9px;\n  border-radius: 6px;\n  border: 1px solid var(--pp-border);\n  background: var(--pp-bg);\n  color: var(--pp-blue-fg);\n  font-size: 12px;\n  text-decoration: none;\n}\n.pp-md-img-fallback:hover { border-color: var(--pp-border-strong); text-decoration: underline; }\n\n.pp-lightbox-stage {\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  background: var(--pp-bg);\n  border: 1px solid var(--pp-border);\n  border-radius: 8px;\n  padding: 8px;\n  max-height: 72vh;\n  overflow: auto;\n}\n.pp-lightbox-img {\n  max-width: 100%;\n  max-height: 68vh;\n  object-fit: contain;\n  border-radius: 4px;\n}\n.pp-lightbox-link { text-decoration: none; }\n\n.pp-notice {\n  padding: 8px 10px;\n  border-radius: 8px;\n  font-size: 12px;\n  display: flex;\n  flex-direction: column;\n  gap: 6px;\n}\n.pp-notice.amber { background: var(--pp-amber-bg); color: var(--pp-amber-fg); }\n.pp-notice.info { background: var(--pp-blue-bg); color: var(--pp-blue-fg); }\n.pp-notice-title { font-weight: 600; }\n';

// plugins/dsh/src/client.jsx
var TAB_ID = "dsh-patchpier";
var TAB_KIND = "patchpier";
async function api(path, payload) {
  const response = await fetch("/patchpier/api" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-patchpier-ui": "1" },
    body: JSON.stringify(payload)
  });
  const raw = await response.text();
  let data;
  try {
    data = raw ? JSON.parse(raw) : {};
  } catch {
    throw new Error(`HTTP ${response.status}: ${raw.slice(0, 80) || response.statusText}`);
  }
  if (!response.ok || data.error) throw new Error(data.error || response.statusText);
  return data;
}
function makeServices(ctx) {
  const bag = {};
  const listeners = /* @__PURE__ */ new Set();
  const notify = () => {
    for (const listener of listeners) listener();
  };
  for (const name of ["sessions", "remote", "uiWorkspace", "sidebarRight"]) {
    ctx.inject([name], (child) => {
      const service = child[name];
      bag[name] = service;
      const unsubscribe = name === "sessions" ? service.list?.subscribe?.(notify) : void 0;
      child.effect(() => () => {
        unsubscribe?.();
        if (bag[name] === service) delete bag[name];
      });
      if (name === "sessions") notify();
    });
  }
  return {
    getService: (name) => bag[name],
    watchSessions(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  };
}
function createPanelComponent({ getService, watchSessions }, main) {
  return function PatchPier(props = {}) {
    const activeId = props?.sessionId;
    const container = (0, import_react.useRef)(null);
    const activeIdRef = (0, import_react.useRef)(activeId);
    activeIdRef.current = activeId;
    (0, import_react.useEffect)(() => {
      if (!container.current) return;
      const shadow = container.current.shadowRoot || container.current.attachShadow({ mode: "open" });
      const root = document.createElement("main");
      shadow.replaceChildren(Object.assign(document.createElement("style"), { textContent: styles_default }), root);
      try {
        const snapshot = () => getService("sessions")?.list?.getSnapshot?.()?.byId || {};
        const open = (id) => getService("uiWorkspace")?.openSession?.(id);
        const watched = /* @__PURE__ */ new Map();
        const onSessionsChanged = () => {
          for (const [runId, entry] of watched) {
            const { task, refresh, fail } = entry;
            const row = snapshot()[task.sessionId];
            if (!row) continue;
            if (row.running) entry.started = true;
            if (!entry.started || row.running !== false) continue;
            watched.delete(runId);
            api("/tasks/report-stage", {
              taskId: task.taskId,
              runId,
              repo: task.repo,
              kind: task.kind,
              number: task.number,
              sessionId: task.sessionId,
              operation: task.operation,
              outcome: task.operation === "push" ? "unknown" : "succeeded"
            }).then(refresh).catch(fail);
          }
        };
        const dispose = mountPanel(root, {
          api,
          open,
          dock: main ? () => {
            const sidebar = getService("sidebarRight");
            if (!sidebar?.openTab) throw new Error("DSH \u53F3\u4FA7\u680F\u6682\u4E0D\u53EF\u7528");
            return sidebar.openTab(TAB_KIND);
          } : void 0,
          paths: () => [snapshot()[activeIdRef.current]?.cwd].filter(Boolean),
          observe(tasks, refresh, fail) {
            for (const task of tasks) {
              if (task.historical || !task.sessionId || !["running", "pushing"].includes(task.status)) watched.delete(task.runId);
              else if (!watched.has(task.runId)) watched.set(task.runId, { task, refresh, fail, started: snapshot()[task.sessionId]?.running });
            }
          },
          async send(prepared) {
            const sessionsSvc = getService("sessions");
            const remoteSvc = getService("remote");
            if (!sessionsSvc?.create || !remoteSvc?.session?.prompt) throw new Error("DSH \u4F1A\u8BDD\u670D\u52A1\u6682\u4E0D\u53EF\u7528");
            if (prepared.sessionId && !snapshot()[prepared.sessionId]) throw new Error("\u539F\u4F1A\u8BDD\u4E0D\u5B58\u5728");
            const sessionId = prepared.sessionId || await sessionsSvc.create(prepared.localPath ? { cwd: prepared.localPath } : {});
            if (!sessionId) throw new Error("\u672A\u786E\u8BA4\u4F1A\u8BDD");
            if (!prepared.sessionId && remoteSvc.session.rename) await remoteSvc.session.rename({ sessionId, title: prepared.title });
            open(sessionId);
            const response = await remoteSvc.session.prompt({
              requestId: crypto.randomUUID(),
              sessionId,
              mode: "queue",
              content: [{ type: "text", text: prepared.message || prepared.prompt }],
              clientTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
            });
            if (response?.ok === false) throw new Error(response.error?.message || "\u6295\u9012\u5931\u8D25");
            return { delivered: true, sessionId };
          }
        });
        const unsubscribe = watchSessions(onSessionsChanged);
        return () => {
          unsubscribe();
          dispose();
        };
      } catch (err) {
        root.style.padding = "16px";
        root.style.color = "#f87171";
        root.textContent = `PatchPier \u521D\u59CB\u5316\u5931\u8D25\uFF1A${err?.message || String(err)}`;
      }
    }, []);
    return /* @__PURE__ */ import_react.default.createElement("div", { ref: container, style: { width: "100%", height: "100%", flex: "1 1 0%", minWidth: 0, minHeight: 0, overflow: "hidden", display: "flex", flexDirection: "column" } });
  };
}
var inject = ["slots"];
function apply(ctx) {
  const services = makeServices(ctx);
  const icon = () => /* @__PURE__ */ import_react.default.createElement("svg", { width: "18", height: "18", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", "aria-label": "PatchPier" }, /* @__PURE__ */ import_react.default.createElement("circle", { cx: "12", cy: "5", r: "2.5" }), /* @__PURE__ */ import_react.default.createElement("line", { x1: "12", y1: "7.5", x2: "12", y2: "20" }), /* @__PURE__ */ import_react.default.createElement("path", { d: "M6 13a6 6 0 0 0 12 0" }), /* @__PURE__ */ import_react.default.createElement("line", { x1: "9", y1: "11", x2: "15", y2: "11" }));
  const title = () => "PatchPier";
  ctx.slots.inject("sidebar.panellist", () => ctx.slots.register({ name: "sidebar.panellist", id: TAB_KIND, order: 22, label: title }, icon));
  ctx.slots.inject("main", () => ctx.slots.register({ name: "main", key: TAB_KIND }, createPanelComponent(services, true)));
  ctx.inject(["sidebarRightTabs", "sidebarRight"], (context) => {
    context.effect(() => context.sidebarRightTabs.register({
      id: TAB_ID,
      kind: TAB_KIND,
      priority: "extension",
      title,
      keepMounted: true,
      guide: [{ id: TAB_KIND, order: 25, title, description: () => "From issue to shipped.", icon }]
    }));
    context.effect(() => context.slots.inject("sidebar.right.pane.tab", () => context.slots.register({ name: "sidebar.right.pane.tab", key: TAB_ID }, createPanelComponent(services, false))));
  });
}

    })(module, exports, require);
    return module.exports;
  },
});
