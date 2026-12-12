window.__ModuleLoader__.load({
  id: 'dsh-github-issues',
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

// packages/dsh-plugin/src/client.jsx
var client_exports = {};
__export(client_exports, {
  apply: () => apply,
  inject: () => inject
});
module.exports = __toCommonJS(client_exports);
var import_react = __toESM(require("react"), 1);
var import_react_dom = require("react-dom");

// packages/dsh-plugin/src/styles.js
var PANEL_CSS = `
/* Host theme tokens are --dsw-alias-* / --dsw-specific-*, defined on body and
   re-declared under body[data-ds-dark-theme]; mapping them here makes the panel
   follow the host light/dark switch with no selector of its own. */
.ghip-dsh-root {
  --gh-bg: var(--dsw-alias-bg-base, #141416);
  --gh-surface: var(--dsw-alias-bg-layer-1, #1b1b1e);
  --gh-surface-2: var(--dsw-alias-bg-layer-2, #242428);
  --gh-surface-hover: var(--dsw-alias-interactive-bg-hover, rgba(255, 255, 255, 0.08));
  --gh-border: var(--dsw-alias-border-l1, rgba(255, 255, 255, 0.09));
  --gh-border-strong: var(--dsw-alias-border-l2, rgba(255, 255, 255, 0.16));
  --gh-text: var(--dsw-alias-label-primary, #ececef);
  --gh-text-muted: var(--dsw-alias-label-secondary, #8e8e98);
  --gh-primary-bg: var(--dsw-alias-button-primary-fill, #f4f4f5);
  --gh-primary-fg: var(--dsw-alias-label-primary-foreground, #111113);
  --gh-primary-hover: var(--dsw-alias-button-primary-hover, #ffffff);
  --gh-amber-bg: var(--dsw-alias-state-warn-tertiary, rgba(245, 158, 11, 0.15));
  --gh-amber-fg: var(--dsw-alias-state-warn-label, #f5b942);
  --gh-blue-bg: var(--dsw-alias-interactive-bg-hover-accent, rgba(59, 130, 246, 0.16));
  --gh-blue-fg: var(--dsw-alias-link, #60a5fa);
  --gh-green-bg: var(--dsw-alias-state-success-tertiary, rgba(34, 197, 94, 0.15));
  --gh-green-fg: var(--dsw-alias-state-success-primary, #4ade80);
  --gh-red-bg: var(--dsw-alias-interactive-bg-hover-danger, rgba(239, 68, 68, 0.14));
  --gh-red-fg: var(--dsw-alias-state-error-primary, #f87171);
  --gh-mask: var(--dsw-alias-bg-mask-1, rgba(0, 0, 0, 0.58));
  --gh-shadow: var(--dsw-shadow-lv3, 0 10px 28px rgba(0, 0, 0, 0.36));

  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  min-height: 0;
  overflow: hidden;
  background: var(--gh-bg);
  color: var(--gh-text);
  font-family: var(--dsw-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", Roboto, sans-serif);
  font-size: 13px;
  line-height: 1.45;
  box-sizing: border-box;
}

.ghip-dsh-root * { box-sizing: border-box; }

.ghip-dsh-header {
  flex: none;
  padding: 12px 14px 10px;
  border-bottom: 1px solid var(--gh-border);
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.ghip-dsh-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.ghip-dsh-title {
  font-size: 14px;
  font-weight: 600;
}

.ghip-dsh-hactions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.ghip-dsh-iconbtn {
  width: 26px;
  height: 26px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--gh-text-muted);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.ghip-dsh-iconbtn:hover { background: var(--gh-surface-2); color: var(--gh-text); }

.ghip-dsh-tabs {
  display: inline-flex;
  gap: 3px;
  padding: 2px;
  background: var(--gh-surface);
  border: 1px solid var(--gh-border);
  border-radius: 8px;
  width: fit-content;
}

.ghip-dsh-tab {
  border: none;
  background: transparent;
  color: var(--gh-text-muted);
  font-size: 12px;
  font-weight: 500;
  padding: 4px 12px;
  border-radius: 6px;
  cursor: pointer;
}
.ghip-dsh-tab.active { background: var(--gh-surface-2); color: var(--gh-text); }

.ghip-dsh-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.ghip-dsh-select {
  flex: 1 1 130px;
  min-width: 110px;
  height: 28px;
  padding: 0 8px;
  border-radius: 7px;
  border: 1px solid var(--gh-border-strong);
  background: var(--gh-surface);
  color: var(--gh-text);
  font-size: 12px;
  outline: none;
}

.ghip-dsh-picker {
  position: relative;
  flex: 1 1 135px;
  min-width: 120px;
}

.ghip-dsh-picker-btn {
  width: 100%;
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  cursor: pointer;
  text-align: left;
}

.ghip-dsh-picker-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ghip-dsh-picker-menu {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  min-width: 280px;
  max-width: 340px;
  background: var(--gh-surface);
  border: 1px solid var(--gh-border-strong);
  border-radius: 8px;
  box-shadow: var(--gh-shadow);
  z-index: 60;
  overflow: hidden;
}

.ghip-dsh-picker-search {
  padding: 6px 8px 4px;
  border-bottom: 1px solid var(--gh-border);
}

.ghip-dsh-picker-section {
  padding: 5px 7px 2px;
  font-size: 10.5px;
  font-weight: 600;
  color: var(--gh-text-muted);
  opacity: 0.75;
}

.ghip-dsh-picker-meta {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: none;
}

.ghip-dsh-picker-count {
  min-width: 18px;
  height: 16px;
  padding: 0 5px;
  border-radius: 999px;
  background: var(--gh-surface-2);
  color: var(--gh-text-muted);
  font-size: 10.5px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.ghip-dsh-picker-head {
  padding: 7px 10px;
  border-bottom: 1px solid var(--gh-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11px;
  color: var(--gh-text-muted);
}

.ghip-dsh-mini-link {
  border: none;
  background: transparent;
  color: var(--gh-blue-fg);
  font-size: 11px;
  cursor: pointer;
  padding: 0;
}
.ghip-dsh-mini-link:hover { text-decoration: underline; }

.ghip-dsh-picker-list {
  max-height: 220px;
  overflow-y: auto;
  padding: 4px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.ghip-dsh-picker-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 5px 7px;
  border-radius: 6px;
  font-size: 12px;
}
.ghip-dsh-picker-row:hover { background: var(--gh-surface-2); }

.ghip-dsh-picker-check {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  flex: 1;
  min-width: 0;
  cursor: pointer;
}

.ghip-dsh-picker-del {
  border: none;
  background: transparent;
  color: var(--gh-text-muted);
  font-size: 13px;
  line-height: 1;
  padding: 2px 5px;
  border-radius: 4px;
  cursor: pointer;
  opacity: 0.7;
}
.ghip-dsh-picker-del:hover { background: var(--gh-red-bg); color: var(--gh-red-fg); opacity: 1; }

.ghip-dsh-repo-chip {
  display: inline-flex;
  align-items: center;
  padding: 0 6px;
  height: 18px;
  border-radius: 5px;
  background: var(--gh-surface-2);
  border: 1px solid var(--gh-border);
  color: var(--gh-text-muted);
  font-size: 11px;
  font-weight: 500;
  margin-right: 5px;
  vertical-align: 1px;
}

.ghip-dsh-filters {
  display: inline-flex;
  background: var(--gh-surface);
  border: 1px solid var(--gh-border);
  border-radius: 7px;
  padding: 2px;
  gap: 2px;
}

.ghip-dsh-filter {
  border: none;
  background: transparent;
  color: var(--gh-text-muted);
  font-size: 11.5px;
  padding: 3px 8px;
  border-radius: 5px;
  cursor: pointer;
  white-space: nowrap;
}
.ghip-dsh-filter.active { background: var(--gh-surface-2); color: var(--gh-text); font-weight: 500; }

.ghip-dsh-textbtn {
  border: none;
  background: transparent;
  color: var(--gh-text-muted);
  font-size: 12px;
  padding: 4px 6px;
  border-radius: 5px;
  cursor: pointer;
}
.ghip-dsh-textbtn:hover { background: var(--gh-surface-2); color: var(--gh-text); }

.ghip-dsh-input {
  width: 100%;
  height: 28px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid var(--gh-border);
  background: var(--gh-surface);
  color: var(--gh-text);
  font-size: 12px;
  outline: none;
}

.ghip-dsh-banner {
  flex: none;
  margin: 8px 14px 0;
  padding: 7px 10px;
  border-radius: 7px;
  background: var(--gh-surface-2);
  border: 1px solid var(--gh-border);
  color: var(--gh-text-muted);
  font-size: 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.ghip-dsh-banner.error { background: var(--gh-red-bg); color: var(--gh-red-fg); border-color: var(--gh-red-fg); }
.ghip-dsh-banner.success { background: var(--gh-green-bg); color: var(--gh-green-fg); border-color: var(--gh-green-fg); }
.ghip-dsh-banner.info { background: var(--gh-blue-bg); color: var(--gh-blue-fg); border-color: var(--gh-blue-fg); }

.ghip-dsh-form {
  flex: none;
  margin: 10px 14px 0;
  padding: 10px;
  border-radius: 8px;
  background: var(--gh-surface);
  border: 1px solid var(--gh-border-strong);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ghip-dsh-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 6px 14px 20px;
}

.ghip-dsh-empty {
  padding: 36px 16px;
  text-align: center;
  color: var(--gh-text-muted);
  font-size: 12.5px;
}

.ghip-dsh-card {
  padding: 12px 0;
  border-bottom: 1px solid var(--gh-border);
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.ghip-dsh-card:last-child { border-bottom: none; }

.ghip-dsh-card-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--gh-text);
  cursor: pointer;
  word-break: break-word;
}
.ghip-dsh-card-title:hover { text-decoration: underline; }
.ghip-dsh-card-num { color: var(--gh-text-muted); margin-right: 4px; }

.ghip-dsh-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 11.5px;
  color: var(--gh-text-muted);
}

.ghip-dsh-label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--gh-surface-2);
  border: 1px solid var(--gh-border);
  font-size: 11px;
  color: var(--gh-text-muted);
}

.ghip-dsh-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex: none;
}

.ghip-dsh-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 2px;
}

.ghip-dsh-status-group {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.ghip-dsh-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 6px;
  font-size: 11.5px;
  font-weight: 500;
  background: var(--gh-surface-2);
  color: var(--gh-text-muted);
}
.ghip-dsh-badge.review { background: var(--gh-amber-bg); color: var(--gh-amber-fg); }
.ghip-dsh-badge.running,
.ghip-dsh-badge.pushing { background: var(--gh-blue-bg); color: var(--gh-blue-fg); }
.ghip-dsh-badge.closed { background: var(--gh-green-bg); color: var(--gh-green-fg); }

.ghip-dsh-assignee {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  color: var(--gh-text-muted);
}
.ghip-dsh-avatar {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  object-fit: cover;
}

.ghip-dsh-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  margin-left: auto;
}

.ghip-dsh-btn {
  height: 26px;
  padding: 0 10px;
  border-radius: 6px;
  border: 1px solid transparent;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
}
.ghip-dsh-btn:disabled { opacity: 0.5; cursor: default; }
.ghip-dsh-btn.primary { background: var(--gh-primary-bg); color: var(--gh-primary-fg); }
.ghip-dsh-btn.primary:hover:not(:disabled) { background: var(--gh-primary-hover); }
.ghip-dsh-btn.secondary { background: var(--gh-surface-2); color: var(--gh-text); border-color: var(--gh-border); }
.ghip-dsh-btn.secondary:hover:not(:disabled) { background: var(--gh-surface-hover); }
.ghip-dsh-btn.ghost { background: transparent; color: var(--gh-text-muted); }
.ghip-dsh-btn.ghost:hover:not(:disabled) { background: var(--gh-surface-2); color: var(--gh-text); }

/* Portaled to document.body, so it carries .ghip-dsh-root for the token scope
   but must not inherit the panel's flex/height/overflow box. */
.ghip-dsh-modal {
  position: fixed;
  inset: 0;
  display: flex;
  flex-direction: row;
  height: auto;
  width: auto;
  min-height: 0;
  overflow: visible;
  background: var(--gh-mask);
  align-items: center;
  justify-content: center;
  padding: 16px;
  z-index: 9999;
}

.ghip-dsh-modal-card {
  width: 100%;
  max-width: 520px;
  max-height: 88vh;
  background: var(--gh-surface);
  border: 1px solid var(--gh-border-strong);
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.ghip-dsh-modal-head {
  padding: 12px 14px;
  border-bottom: 1px solid var(--gh-border);
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px;
}

.ghip-dsh-modal-body {
  padding: 12px 14px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.ghip-dsh-modal-foot {
  padding: 10px 14px;
  border-top: 1px solid var(--gh-border);
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.ghip-dsh-preview {
  padding: 8px 10px;
  border-radius: 7px;
  background: var(--gh-bg);
  border: 1px solid var(--gh-border);
  font-size: 12px;
  color: var(--gh-text-muted);
  max-height: 120px;
  overflow-y: auto;
  white-space: pre-wrap;
  word-break: break-word;
}

.ghip-dsh-verify-notice {
  padding: 8px 10px;
  border-radius: 7px;
  font-size: 12px;
  line-height: 1.45;
  border: 1px solid var(--gh-amber-fg);
  background: var(--gh-amber-bg);
  color: var(--gh-amber-fg);
}
.ghip-dsh-verify-notice.matched {
  border-color: var(--gh-blue-fg);
  background: var(--gh-blue-bg);
  color: var(--gh-blue-fg);
}

.ghip-dsh-textarea {
  width: 100%;
  padding: 8px 10px;
  border-radius: 7px;
  border: 1px solid var(--gh-border);
  background: var(--gh-bg);
  color: var(--gh-text);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  line-height: 1.5;
  resize: vertical;
  outline: none;
}

.ghip-dsh-pills {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px;
}

.ghip-dsh-pill {
  border: 1px solid var(--gh-border);
  background: var(--gh-bg);
  color: var(--gh-text-muted);
  font-size: 11px;
  padding: 3px 8px;
  border-radius: 999px;
  cursor: pointer;
}
.ghip-dsh-pill.active,
.ghip-dsh-pill:hover {
  background: var(--gh-surface-2);
  color: var(--gh-text);
  border-color: var(--gh-border-strong);
}
`;

// packages/dsh-plugin/src/client.jsx
var API_PREFIX = "/github-issues/api";
var TAB_ID = "dsh-github-issues";
var TAB_KIND = "github-issues";
var itemKey = (repo, num) => `${repo}#${Number(num)}`;
var stylesMounted = 0;
function retainStyles() {
  if (typeof document === "undefined") return () => {
  };
  stylesMounted += 1;
  if (stylesMounted === 1) {
    const el = document.createElement("style");
    el.id = "dsh-github-issues-styles";
    el.textContent = PANEL_CSS;
    document.head.appendChild(el);
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    stylesMounted -= 1;
    if (stylesMounted === 0) {
      document.getElementById("dsh-github-issues-styles")?.remove();
    }
  };
}
async function apiPost(subpath, payload = {}) {
  const res = await fetch(`${API_PREFIX}${subpath}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-github-issues-ui": "1"
    },
    body: JSON.stringify(payload)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.error) {
    throw new Error(data?.error || `HTTP ${res.status}`);
  }
  return data;
}
function formatDateZh(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const diffMin = Math.floor((Date.now() - d.getTime()) / 6e4);
  if (diffMin < 1) return "\u521A\u521A";
  if (diffMin < 60) return `${diffMin}\u5206\u949F\u524D`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}\u5C0F\u65F6\u524D`;
  return `${d.getMonth() + 1}\u6708${d.getDate()}\u65E5`;
}
function stateLabel(item) {
  if (item.merged) return "\u5DF2\u5408\u5E76";
  if (item.state === "closed") return "\u5DF2\u5173\u95ED";
  if (item.draft) return "\u8349\u7A3F";
  return "\u5F00\u542F";
}
function makeUuid() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `ghip-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
function GithubIcon({ size = 18 }) {
  return /* @__PURE__ */ import_react.default.createElement("svg", { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.9", strokeLinecap: "round", strokeLinejoin: "round" }, /* @__PURE__ */ import_react.default.createElement("circle", { cx: "12", cy: "12", r: "9" }), /* @__PURE__ */ import_react.default.createElement("circle", { cx: "12", cy: "12", r: "2.2", fill: "currentColor", stroke: "none" }), /* @__PURE__ */ import_react.default.createElement("path", { d: "M16 7.5 18 9.5 21 6" }));
}
function RefreshIcon() {
  return /* @__PURE__ */ import_react.default.createElement("svg", { width: "14", height: "14", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /* @__PURE__ */ import_react.default.createElement("path", { d: "M21 12a9 9 0 1 1-2.64-6.36" }), /* @__PURE__ */ import_react.default.createElement("polyline", { points: "21 3 21 9 15 9" }));
}
function PlusIcon() {
  return /* @__PURE__ */ import_react.default.createElement("svg", { width: "14", height: "14", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /* @__PURE__ */ import_react.default.createElement("line", { x1: "12", y1: "5", x2: "12", y2: "19" }), /* @__PURE__ */ import_react.default.createElement("line", { x1: "5", y1: "12", x2: "19", y2: "12" }));
}
function GearIcon() {
  return /* @__PURE__ */ import_react.default.createElement("svg", { width: "14", height: "14", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /* @__PURE__ */ import_react.default.createElement("circle", { cx: "12", cy: "12", r: "3" }), /* @__PURE__ */ import_react.default.createElement("path", { d: "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" }));
}
function createPanelComponent(ctx, { mode = "main" } = {}) {
  return function GithubIssuesPanel(props) {
    (0, import_react.useEffect)(() => retainStyles(), []);
    const [repos, setRepos] = (0, import_react.useState)([]);
    const [accountRepos, setAccountRepos] = (0, import_react.useState)([]);
    const [selectedRepos, setSelectedRepos] = (0, import_react.useState)([]);
    const [pickerOpen, setPickerOpen] = (0, import_react.useState)(false);
    const [pickerFilter, setPickerFilter] = (0, import_react.useState)("");
    const [localPaths, setLocalPaths] = (0, import_react.useState)({});
    const [targetVersions, setTargetVersions] = (0, import_react.useState)({});
    const [kind, setKind] = (0, import_react.useState)("issue");
    const [filter, setFilter] = (0, import_react.useState)("open");
    const [search, setSearch] = (0, import_react.useState)("");
    const [items, setItems] = (0, import_react.useState)([]);
    const [tasks, setTasks] = (0, import_react.useState)({});
    const [loading, setLoading] = (0, import_react.useState)(false);
    const [busyKeys, setBusyKeys] = (0, import_react.useState)(() => /* @__PURE__ */ new Set());
    const [banner, setBanner] = (0, import_react.useState)(null);
    const [showAddRepo, setShowAddRepo] = (0, import_react.useState)(false);
    const [addingRepo, setAddingRepo] = (0, import_react.useState)(false);
    const [removingRepos, setRemovingRepos] = (0, import_react.useState)(false);
    const [confirmRemove, setConfirmRemove] = (0, import_react.useState)(null);
    const [newRepoInput, setNewRepoInput] = (0, import_react.useState)("");
    const [newRepoPath, setNewRepoPath] = (0, import_react.useState)("");
    const [showConfig, setShowConfig] = (0, import_react.useState)(false);
    const [cfgRepo, setCfgRepo] = (0, import_react.useState)("");
    const [cfgPath, setCfgPath] = (0, import_react.useState)("");
    const [cfgVer, setCfgVer] = (0, import_react.useState)("");
    const [modalItem, setModalItem] = (0, import_react.useState)(null);
    const [modalVerifyNotice, setModalVerifyNotice] = (0, import_react.useState)(null);
    const [modalPreview, setModalPreview] = (0, import_react.useState)("");
    const [modalTemplate, setModalTemplate] = (0, import_react.useState)("bug");
    const [modalSha, setModalSha] = (0, import_react.useState)("");
    const [modalVer, setModalVer] = (0, import_react.useState)("");
    const [modalBody, setModalBody] = (0, import_react.useState)("");
    const [modalClose, setModalClose] = (0, import_react.useState)(false);
    const [modalMerge, setModalMerge] = (0, import_react.useState)(false);
    const [modalSubmitting, setModalSubmitting] = (0, import_react.useState)(false);
    const pickerRef = (0, import_react.useRef)(null);
    const modalCardRef = (0, import_react.useRef)(null);
    const modalDraftsRef = (0, import_react.useRef)(/* @__PURE__ */ new Map());
    const tasksRef = (0, import_react.useRef)(tasks);
    tasksRef.current = tasks;
    const selectedReposRef = (0, import_react.useRef)(selectedRepos);
    selectedReposRef.current = selectedRepos;
    const kindRef = (0, import_react.useRef)(kind);
    kindRef.current = kind;
    (0, import_react.useEffect)(() => {
      if (!pickerOpen) return;
      const onDocClick = (e) => {
        if (pickerRef.current && !pickerRef.current.contains(e.target)) {
          setPickerOpen(false);
        }
      };
      document.addEventListener("click", onDocClick);
      return () => document.removeEventListener("click", onDocClick);
    }, [pickerOpen]);
    (0, import_react.useEffect)(() => {
      if (!banner || banner.type === "error") return;
      const t = setTimeout(() => setBanner(null), 4500);
      return () => clearTimeout(t);
    }, [banner]);
    (0, import_react.useEffect)(() => {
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
        if (e.key === "Escape") {
          e.stopPropagation();
          setModalItem(null);
          return;
        }
        if (e.key !== "Tab") return;
        const items2 = focusables();
        if (items2.length === 0) return;
        const edge = e.shiftKey ? items2[0] : items2[items2.length - 1];
        if (document.activeElement === edge || !card?.contains(document.activeElement)) {
          e.preventDefault();
          (e.shiftKey ? items2[items2.length - 1] : items2[0]).focus();
        }
      };
      document.addEventListener("keydown", onKeyDown, true);
      return () => {
        document.removeEventListener("keydown", onKeyDown, true);
        modalDraftsRef.current.set(key, {
          body: modalBody,
          close: modalClose,
          merge: modalMerge,
          template: modalTemplate
        });
        if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
      };
    }, [modalItem]);
    const getWorkspaceCwds = (0, import_react.useCallback)(() => {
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
    const loadItems = (0, import_react.useCallback)(async (reposOverride, kindOverride, filterOverride, searchOverride, silent = false) => {
      const targetRepos = reposOverride ?? selectedReposRef.current;
      const targetKind = kindOverride ?? kindRef.current;
      if (!Array.isArray(targetRepos) || targetRepos.length === 0) {
        setItems([]);
        setTasks({});
        return;
      }
      if (!silent) setLoading(true);
      try {
        const data = await apiPost("/items", {
          repos: targetRepos,
          kind: targetKind,
          filter: filterOverride ?? filter,
          search: searchOverride ?? search
        });
        setItems(data.items || []);
        setTasks(data.tasks || {});
        if (!silent && Array.isArray(data.errors) && data.errors.length > 0) {
          setBanner({ text: `\u90E8\u5206\u4ED3\u5E93\u62C9\u53D6\u5931\u8D25\uFF1A${data.errors.map((e) => `${e.repo}: ${e.error}`).join("\uFF1B")}`, type: "error" });
        }
      } catch (err) {
        if (!silent) setBanner({ text: err.message, type: "error" });
      } finally {
        if (!silent) setLoading(false);
      }
    }, [filter, search]);
    (0, import_react.useEffect)(() => {
      let alive = true;
      (async () => {
        try {
          const data = await apiPost("/bootstrap", { workspacePaths: getWorkspaceCwds() });
          if (!alive) return;
          const sel = Array.isArray(data.selectedRepos) ? data.selectedRepos : data.selectedRepo ? [data.selectedRepo] : [];
          setRepos(data.repos || []);
          setAccountRepos(data.accountRepos || []);
          setSelectedRepos(sel);
          setLocalPaths(data.localPaths || {});
          setTargetVersions(data.targetVersions || {});
          if (!data.auth?.ok) {
            setBanner({ text: "\u672A\u68C0\u6D4B\u5230 GitHub CLI \u767B\u5F55\uFF0C\u8BF7\u5728\u7EC8\u7AEF\u8FD0\u884C gh auth login", type: "error" });
          }
          if (sel.length > 0) {
            await loadItems(sel, "issue", "open", "", false);
          }
        } catch (err) {
          if (alive) setBanner({ text: `\u521D\u59CB\u5316\u5931\u8D25\uFF1A${err.message}`, type: "error" });
        }
      })();
      return () => {
        alive = false;
      };
    }, []);
    const selectedKey = selectedRepos.join(",");
    (0, import_react.useEffect)(() => {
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
    (0, import_react.useEffect)(() => {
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
          if (!row.running && task.status === "running") {
            setTasks((prev) => ({
              ...prev,
              [key]: { ...prev[key], status: "review" }
            }));
            apiPost("/tasks/record", {
              repo: task.repo,
              kind: curKind,
              number: Number(task.number),
              status: "review"
            }).catch(() => {
            });
          } else if (row.running && task.status === "review") {
            setTasks((prev) => ({
              ...prev,
              [key]: { ...prev[key], status: "running" }
            }));
          } else if (!row.running && task.status === "pushing") {
            loadItems(selectedReposRef.current, curKind, filter, search, true);
          }
        }
      };
      return listObs.subscribe(syncFromSnapshot);
    }, [filter, search, loadItems]);
    const applySelectedRepos = async (nextRepos) => {
      setSelectedRepos(nextRepos);
      await apiPost("/repos/select-multi", { repos: nextRepos }).catch(() => {
      });
    };
    const allAvailableRepos = (() => {
      const accMap = new Map((accountRepos || []).map((a) => [a.repo, a]));
      const out = [];
      const seen = /* @__PURE__ */ new Set();
      for (const r of repos || []) {
        if (!seen.has(r)) {
          seen.add(r);
          const acc = accMap.get(r);
          out.push(acc ? { ...acc, source: "account" } : { repo: r, private: false, openIssuesCount: null, source: "custom" });
        }
      }
      for (const a of accountRepos || []) {
        if (!seen.has(a.repo)) {
          seen.add(a.repo);
          out.push({ ...a, source: "account" });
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
        const res = await apiPost("/repos/account", { force: true });
        setAccountRepos(res.accountRepos || []);
        setBanner({ text: `\u5DF2\u540C\u6B65 ${(res.accountRepos || []).length} \u4E2A GitHub \u8D26\u53F7\u4ED3\u5E93`, type: "success" });
      } catch (err) {
        setBanner({ text: `\u5237\u65B0\u4ED3\u5E93\u5931\u8D25\uFF1A${err.message}`, type: "error" });
      }
    };
    const sendDshPrompt = async (sessionId, text) => {
      const remoteSession = ctx.remote?.session;
      if (!remoteSession?.prompt) {
        throw new Error("DSH session remote \u4E0D\u53EF\u7528\uFF0C\u8BF7\u66F4\u65B0\u6216\u91CD\u8F7D\u7A97\u53E3\u3002");
      }
      const res = await remoteSession.prompt({
        requestId: makeUuid(),
        sessionId,
        mode: "queue",
        content: [{ type: "text", text }],
        clientTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
      });
      if (res && res.ok === false) {
        throw new Error(res.error?.message || "\u53D1\u9001\u63D0\u793A\u8BCD\u5931\u8D25");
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
          throw new Error("DSH ctx.sessions.create \u4E0D\u53EF\u7528");
        }
        const cwds = getWorkspaceCwds();
        const prep = await apiPost("/solve", {
          repo: item.repo,
          kind: item.kind,
          number: item.number,
          workspacePath: localPaths[item.repo] || cwds[0] || ""
        });
        const targetCwd = prep.localPath || cwds[0] || void 0;
        const sessionId = await ctx.sessions.create(targetCwd ? { cwd: targetCwd } : {});
        if (ctx.remote?.session?.rename) {
          await ctx.remote.session.rename({ sessionId, title: prep.title }).catch(() => {
          });
        }
        const recorded = await apiPost("/tasks/record", {
          repo: item.repo,
          kind: item.kind,
          number: item.number,
          status: "running",
          sessionId,
          title: prep.title,
          localPath: targetCwd || "",
          targetVersion: prep.targetVersion || ""
        });
        setTasks((prev) => ({ ...prev, [key]: recorded.task }));
        openDshSession(sessionId);
        await sendDshPrompt(sessionId, prep.prompt);
        setBanner({ text: `\u5DF2\u521B\u5EFA ${item.repo}#${item.number} \u89E3\u51B3\u4F1A\u8BDD\uFF0CAgent \u6B63\u5728\u5904\u7406\u4E2D\u2026`, type: "success" });
      } catch (err) {
        setBanner({ text: `\u521B\u5EFA\u4F1A\u8BDD\u5931\u8D25\uFF1A${err.message}`, type: "error" });
      } finally {
        setBusy(key, false);
      }
    };
    const handlePushReply = async (item) => {
      const key = itemKey(item.repo, item.number);
      setBusy(key, true);
      try {
        const res = await apiPost("/push-reply", {
          repo: item.repo,
          kind: item.kind,
          number: item.number
        });
        setTasks((prev) => ({ ...prev, [key]: res.task }));
        openDshSession(res.sessionId);
        await sendDshPrompt(res.sessionId, res.message);
        setBanner({ text: `\u5DF2\u5411 ${item.repo}#${item.number} \u4F1A\u8BDD\u53D1\u9001 push & reply\uFF0C\u5C06\u6309 Motty \u98CE\u683C\u56DE\u590D\u5E76\u81EA\u52A8\u5173\u95ED`, type: "success" });
      } catch (err) {
        setBanner({ text: `\u53D1\u9001\u5931\u8D25\uFF1A${err.message}`, type: "error" });
      } finally {
        setBusy(key, false);
      }
    };
    const handleCancel = async (item) => {
      const key = itemKey(item.repo, item.number);
      try {
        const res = await apiPost("/tasks/cancel", {
          repo: item.repo,
          kind: item.kind,
          number: item.number
        });
        setTasks((prev) => {
          const next = { ...prev };
          delete next[key];
          return next;
        });
        setBanner({ text: res.banner || "\u5DF2\u53D6\u6D88\u4F1A\u8BDD", type: "info" });
      } catch (err) {
        setBanner({ text: err.message, type: "error" });
      }
    };
    const handleReopen = async (item) => {
      const key = itemKey(item.repo, item.number);
      setBusy(key, true);
      try {
        await apiPost("/reopen", { repo: item.repo, kind: item.kind, number: item.number });
        setBanner({ text: `\u5DF2\u91CD\u65B0\u6253\u5F00 ${item.repo}#${item.number}`, type: "success" });
        await loadItems(selectedRepos, kind, filter, search, true);
      } catch (err) {
        setBanner({ text: err.message, type: "error" });
      } finally {
        setBusy(key, false);
      }
    };
    const handleVerify = async (item) => {
      const key = itemKey(item.repo, item.number);
      setBusy(key, true);
      try {
        if (!ctx.sessions?.create) {
          throw new Error("DSH ctx.sessions.create \u4E0D\u53EF\u7528");
        }
        const cwds = getWorkspaceCwds();
        const prep = await apiPost("/verify", {
          repo: item.repo,
          kind: item.kind,
          number: item.number,
          workspacePath: localPaths[item.repo] || cwds[0] || ""
        });
        const targetCwd = prep.localPath || cwds[0] || void 0;
        const sessionId = await ctx.sessions.create(targetCwd ? { cwd: targetCwd } : {});
        if (ctx.remote?.session?.rename) {
          await ctx.remote.session.rename({ sessionId, title: prep.title }).catch(() => {
          });
        }
        const recorded = await apiPost("/tasks/record", {
          repo: item.repo,
          kind: item.kind,
          number: item.number,
          status: "running",
          sessionId,
          title: prep.title,
          localPath: targetCwd || "",
          targetVersion: prep.targetVersion || ""
        });
        setTasks((prev) => ({ ...prev, [key]: recorded.task }));
        openDshSession(sessionId);
        await sendDshPrompt(sessionId, prep.prompt);
        setBanner({ text: `\u5DF2\u521B\u5EFA ${item.repo}#${item.number} \u53EA\u8BFB\u4EE3\u7801\u6838\u67E5\u4F1A\u8BDD\uFF0CAgent \u5C06\u8BFB\u4EE3\u7801\u786E\u8BA4\u662F\u5426\u5DF2\u89E3\u51B3\u2026`, type: "success" });
      } catch (err) {
        setBanner({ text: `\u521B\u5EFA\u6838\u67E5\u4F1A\u8BDD\u5931\u8D25\uFF1A${err.message}`, type: "error" });
      } finally {
        setBusy(key, false);
      }
    };
    const openReplyModal = async (item) => {
      const key = itemKey(item.repo, item.number);
      const saved = modalDraftsRef.current.get(key);
      setModalItem(item);
      setModalVerifyNotice(null);
      setModalPreview("\u6B63\u5728\u52A0\u8F7D\u8BE6\u60C5\u2026");
      setModalBody(saved?.body || "");
      setModalClose(saved?.close ?? false);
      setModalMerge(saved?.merge ?? false);
      if (saved?.template) setModalTemplate(saved.template);
      try {
        const res = await apiPost("/detail", { repo: item.repo, kind: item.kind, number: item.number });
        if (!saved?.template) setModalTemplate(res.suggestedTemplate || "bug");
        const matched = Array.isArray(res.relatedCommits) ? res.relatedCommits : [];
        setModalSha(res.matchedSha || "");
        setModalVer(res.targetVersion || "");
        if (!saved) setModalBody(res.replyDraft || "");
        setModalPreview((res.detail?.body || "\uFF08\u6B63\u6587\u4E3A\u7A7A\uFF09").slice(0, 1200));
        if (matched.length > 0) {
          setModalVerifyNotice({
            matched: true,
            text: `\u5728\u672C\u5730 git log \u4E2D\u627E\u5230\u5173\u8054\u63D0\u4EA4\uFF1A${matched[0].sha}\uFF08${matched[0].subject}\uFF09\u3002\u6CE8\u610F\uFF1A\u4EC5\u51ED\u63D0\u4EA4\u4FE1\u606F\u672A\u8BFB\u4EE3\u7801\u6838\u9A8C\uFF0C\u5173\u95ED\u524D\u5EFA\u8BAE\u5148\u70B9\u300C\u8BFB\u4EE3\u7801\u6838\u67E5\u300D\u3002`
          });
        } else {
          setModalVerifyNotice({
            matched: false,
            text: `\u672A\u8BFB\u4EE3\u7801\u6838\u9A8C\uFF0C\u4E14\u672C\u5730 git log \u672A\u627E\u5230\u5F15\u7528 #${item.number} \u7684\u63D0\u4EA4\u3002\u4E0B\u65B9\u56DE\u590D\u4EC5\u4E3A\u6A21\u677F\u8349\u7A3F\uFF0C\u5207\u52FF\u76F4\u63A5\u5173\u95ED\uFF1B\u8BF7\u5148\u70B9\u300C\u8BFB\u4EE3\u7801\u6838\u67E5\u300D\u6216\u300C\u89E3\u51B3\u300D\u8BA9 Agent \u6838\u5BF9\u4EE3\u7801\u3002`
          });
        }
      } catch (err) {
        setModalPreview(`\u52A0\u8F7D\u8BE6\u60C5\u5931\u8D25\uFF1A${err.message}`);
      }
    };
    const regenDraft = async (tplOverride) => {
      if (!modalItem) return;
      const tpl = tplOverride || modalTemplate;
      try {
        const res = await apiPost("/draft", {
          repo: modalItem.repo,
          kind: modalItem.kind,
          number: modalItem.number,
          template: tpl,
          shortSha: modalSha.trim(),
          nextVersion: modalVer.trim()
        });
        setModalBody(res.draft || "");
        if (tpl === "need-info") setModalClose(false);
      } catch (err) {
        setBanner({ text: err.message, type: "error" });
      }
    };
    const submitDirectReply = async () => {
      if (!modalItem || !modalBody.trim()) return;
      setModalSubmitting(true);
      try {
        await apiPost("/direct-reply", {
          repo: modalItem.repo,
          kind: modalItem.kind,
          number: modalItem.number,
          body: modalBody.trim(),
          close: modalClose,
          mergePr: modalItem.kind === "pr" && modalMerge
        });
        const label = `${modalItem.repo}#${modalItem.number}`;
        modalDraftsRef.current.delete(itemKey(modalItem.repo, modalItem.number));
        setModalItem(null);
        setBanner({ text: `\u5DF2\u6309 Motty \u98CE\u683C\u56DE\u590D ${label}${modalClose ? " \u5E76\u5173\u95ED" : ""}`, type: "success" });
        await loadItems(selectedRepos, kind, filter, search, true);
      } catch (err) {
        setBanner({ text: `\u56DE\u590D\u5931\u8D25\uFF1A${err.message}`, type: "error" });
      } finally {
        setModalSubmitting(false);
      }
    };
    const handleAddRepo = async () => {
      if (!newRepoInput.trim() || addingRepo) return;
      setAddingRepo(true);
      try {
        const res = await apiPost("/repos/add", { repo: newRepoInput.trim(), localPath: newRepoPath.trim() });
        setRepos(res.repos || []);
        setSelectedRepos(res.selectedRepos || []);
        setLocalPaths(res.localPaths || {});
        setNewRepoInput("");
        setNewRepoPath("");
        setShowAddRepo(false);
      } catch (err) {
        setBanner({ text: err.message, type: "error" });
      } finally {
        setAddingRepo(false);
      }
    };
    const handleRemoveOneRepo = async (repo) => {
      try {
        const res = await apiPost("/repos/remove", { repo });
        setRepos(res.repos || []);
        setSelectedRepos(res.selectedRepos || []);
      } catch (err) {
        setBanner({ text: err.message, type: "error" });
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
          lastRes = await apiPost("/repos/remove", { repo: r });
        }
        if (lastRes) {
          setRepos(lastRes.repos || []);
          setSelectedRepos(lastRes.selectedRepos || []);
        }
        setBanner({ text: `\u5DF2\u79FB\u9664 ${targets.length} \u4E2A\u4ED3\u5E93`, type: "success" });
      } catch (err) {
        setBanner({ text: err.message, type: "error" });
      } finally {
        setRemovingRepos(false);
      }
    };
    const handleSaveConfig = async () => {
      if (!cfgRepo) return;
      try {
        const res = await apiPost("/repos/config", {
          repo: cfgRepo,
          localPath: cfgPath.trim(),
          targetVersion: cfgVer.trim()
        });
        setLocalPaths(res.localPaths || {});
        setTargetVersions(res.targetVersions || {});
        setShowConfig(false);
        setBanner({ text: `\u5DF2\u4FDD\u5B58 ${cfgRepo} \u914D\u7F6E`, type: "success" });
      } catch (err) {
        setBanner({ text: err.message, type: "error" });
      }
    };
    const pickerText = () => {
      if (allAvailableRepos.length === 0) return "\u70B9\u51FB + \u6DFB\u52A0\u4ED3\u5E93";
      if (selectedRepos.length === 0) return "\u8BF7\u9009\u62E9\u4ED3\u5E93";
      if (selectedRepos.length === 1) return selectedRepos[0];
      if (selectedRepos.length === allAvailableRepos.length) return `\u5168\u90E8\u4ED3\u5E93 (${allAvailableRepos.length})`;
      return `\u5DF2\u9009 ${selectedRepos.length} \u4E2A\u4ED3\u5E93`;
    };
    const renderBadge = (task, item) => {
      const st = task?.status || "idle";
      if (st === "running") return /* @__PURE__ */ import_react.default.createElement("span", { className: "ghip-dsh-badge running" }, "\u5904\u7406\u4E2D\u2026");
      if (st === "pushing") return /* @__PURE__ */ import_react.default.createElement("span", { className: "ghip-dsh-badge pushing" }, "\u63A8\u9001\u56DE\u590D\u4E2D\u2026");
      if (st === "review") return /* @__PURE__ */ import_react.default.createElement("span", { className: "ghip-dsh-badge review" }, "\u5F85\u5BA1\u9605");
      if (st === "closed" || item.state === "closed" || item.merged) {
        return /* @__PURE__ */ import_react.default.createElement("span", { className: "ghip-dsh-badge closed" }, item.merged ? "\u5DF2\u5408\u5E76" : "\u5DF2\u5173\u95ED");
      }
      return /* @__PURE__ */ import_react.default.createElement("span", { className: "ghip-dsh-badge" }, "\u672A\u5F00\u59CB");
    };
    const showRepoChip = selectedRepos.length > 1;
    return /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-root" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-header" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-title-row" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "ghip-dsh-title" }, "GitHub Issue"), /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-hactions" }, mode === "main" && ctx.sidebarRight?.openTab && /* @__PURE__ */ import_react.default.createElement(
      "button",
      {
        className: "ghip-dsh-textbtn",
        title: "\u5728\u5F53\u524D\u4F1A\u8BDD\u53F3\u4FA7\u680F\u505C\u9760\u6253\u5F00",
        onClick: () => {
          try {
            ctx.sidebarRight.openTab(TAB_KIND);
          } catch {
          }
        }
      },
      "\u505C\u9760\u53F3\u4FA7"
    ), /* @__PURE__ */ import_react.default.createElement("button", { className: "ghip-dsh-iconbtn", title: "\u5237\u65B0", "aria-label": "\u5237\u65B0\u5217\u8868", onClick: () => loadItems(selectedRepos, kind, filter, search, false) }, /* @__PURE__ */ import_react.default.createElement(RefreshIcon, null)), /* @__PURE__ */ import_react.default.createElement("button", { className: "ghip-dsh-iconbtn", title: "\u6DFB\u52A0\u4ED3\u5E93", "aria-label": "\u6DFB\u52A0\u4ED3\u5E93", onClick: () => {
      setPickerOpen(false);
      setShowConfig(false);
      setShowAddRepo((v) => !v);
    } }, /* @__PURE__ */ import_react.default.createElement(PlusIcon, null)), /* @__PURE__ */ import_react.default.createElement(
      "button",
      {
        className: "ghip-dsh-iconbtn",
        title: "\u4ED3\u5E93\u672C\u5730\u8DEF\u5F84\u4E0E\u76EE\u6807\u7248\u672C\u8BBE\u7F6E",
        "aria-label": "\u4ED3\u5E93\u8BBE\u7F6E",
        onClick: () => {
          if (allAvailableRepos.length === 0) return;
          setPickerOpen(false);
          setShowAddRepo(false);
          const target = selectedRepos[0] || allAvailableRepos[0].repo;
          setCfgRepo(target);
          setCfgPath(localPaths[target] || "");
          setCfgVer(targetVersions[target] || "");
          setShowConfig((v) => !v);
        }
      },
      /* @__PURE__ */ import_react.default.createElement(GearIcon, null)
    ))), /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-tabs" }, /* @__PURE__ */ import_react.default.createElement("button", { className: `ghip-dsh-tab ${kind === "issue" ? "active" : ""}`, onClick: () => setKind("issue") }, "Issue"), /* @__PURE__ */ import_react.default.createElement("button", { className: `ghip-dsh-tab ${kind === "pr" ? "active" : ""}`, onClick: () => setKind("pr") }, "PR")), /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-toolbar" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-picker", ref: pickerRef }, /* @__PURE__ */ import_react.default.createElement(
      "button",
      {
        type: "button",
        className: "ghip-dsh-select ghip-dsh-picker-btn",
        onClick: (e) => {
          e.stopPropagation();
          setPickerOpen((v) => !v);
        }
      },
      /* @__PURE__ */ import_react.default.createElement("span", { className: "ghip-dsh-picker-label" }, pickerText()),
      /* @__PURE__ */ import_react.default.createElement("span", { style: { fontSize: 10, color: "var(--gh-text-muted)" } }, "\u25BE")
    ), pickerOpen && /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-picker-menu" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-picker-head" }, /* @__PURE__ */ import_react.default.createElement("span", null, "\u53EF\u591A\u9009\u4ED3\u5E93"), /* @__PURE__ */ import_react.default.createElement("div", { style: { display: "inline-flex", gap: 7 } }, /* @__PURE__ */ import_react.default.createElement("button", { type: "button", className: "ghip-dsh-mini-link", onClick: refreshAccountRepos }, "\u5237\u65B0"), /* @__PURE__ */ import_react.default.createElement(
      "button",
      {
        type: "button",
        className: "ghip-dsh-mini-link",
        onClick: () => {
          const withOpen = allAvailableRepos.filter((x) => (x.openIssuesCount || 0) > 0).map((x) => x.repo);
          if (withOpen.length > 0) applySelectedRepos(withOpen);
        }
      },
      "\u9009\u6709\u5F85\u529E"
    ), /* @__PURE__ */ import_react.default.createElement("button", { type: "button", className: "ghip-dsh-mini-link", onClick: () => applySelectedRepos(allAvailableRepos.map((x) => x.repo)) }, "\u5168\u9009"), /* @__PURE__ */ import_react.default.createElement("button", { type: "button", className: "ghip-dsh-mini-link", onClick: () => allAvailableRepos.length && applySelectedRepos([selectedRepos[0] || allAvailableRepos[0].repo]) }, "\u4EC5\u7559\u9996\u9879"))), /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-picker-search" }, /* @__PURE__ */ import_react.default.createElement(
      "input",
      {
        className: "ghip-dsh-input",
        style: { height: 25, fontSize: 11.5 },
        type: "search",
        value: pickerFilter,
        onChange: (e) => setPickerFilter(e.target.value),
        placeholder: "\u7B5B\u9009\u4ED3\u5E93\u2026"
      }
    )), /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-picker-list" }, (() => {
      const q = pickerFilter.trim().toLowerCase();
      const filtered = q ? allAvailableRepos.filter((x) => x.repo.toLowerCase().includes(q)) : allAvailableRepos;
      if (filtered.length === 0) {
        return /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-empty", style: { padding: "14px 8px" } }, "\u672A\u5339\u914D\u5230\u4ED3\u5E93");
      }
      const customList = filtered.filter((x) => x.source === "custom");
      const accountList = filtered.filter((x) => x.source === "account");
      const renderEntry = (entry) => /* @__PURE__ */ import_react.default.createElement("div", { key: entry.repo, className: "ghip-dsh-picker-row" }, /* @__PURE__ */ import_react.default.createElement("label", { className: "ghip-dsh-picker-check" }, /* @__PURE__ */ import_react.default.createElement("input", { type: "checkbox", checked: selectedRepos.includes(entry.repo), onChange: () => toggleRepo(entry.repo) }), /* @__PURE__ */ import_react.default.createElement("span", { style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, title: entry.repo }, entry.repo)), /* @__PURE__ */ import_react.default.createElement("span", { className: "ghip-dsh-picker-meta" }, entry.private && /* @__PURE__ */ import_react.default.createElement("span", { style: { fontSize: 10 }, title: "\u79C1\u6709\u4ED3\u5E93" }, "\u{1F512}"), entry.openIssuesCount > 0 && /* @__PURE__ */ import_react.default.createElement("span", { className: "ghip-dsh-picker-count" }, entry.openIssuesCount), entry.source === "custom" && /* @__PURE__ */ import_react.default.createElement("button", { type: "button", className: "ghip-dsh-picker-del", title: `\u79FB\u9664 ${entry.repo}`, onClick: () => handleRemoveOneRepo(entry.repo) }, "\xD7")));
      return /* @__PURE__ */ import_react.default.createElement(import_react.default.Fragment, null, customList.length > 0 && /* @__PURE__ */ import_react.default.createElement(import_react.default.Fragment, null, /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-picker-section" }, "\u5916\u90E8 / \u624B\u52A8\u6DFB\u52A0 (", customList.length, ")"), customList.map(renderEntry)), accountList.length > 0 && /* @__PURE__ */ import_react.default.createElement(import_react.default.Fragment, null, /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-picker-section" }, "\u6211\u7684 GitHub \u4ED3\u5E93 (", accountList.length, ")"), accountList.map(renderEntry)));
    })()))), /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-filters" }, [["open", "\u672A\u5173\u95ED"], ["all", "\u5168\u90E8"], ["mine", "\u6211\u7684"]].map(([k, label]) => /* @__PURE__ */ import_react.default.createElement("button", { key: k, className: `ghip-dsh-filter ${filter === k ? "active" : ""}`, onClick: () => setFilter(k) }, label))), /* @__PURE__ */ import_react.default.createElement("button", { className: "ghip-dsh-textbtn", disabled: selectedRepos.length === 0 || removingRepos, onClick: handleRemoveSelected }, removingRepos ? "\u79FB\u9664\u4E2D\u2026" : "\u79FB\u9664")), confirmRemove && /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-banner error", role: "alert" }, /* @__PURE__ */ import_react.default.createElement("span", null, "\u786E\u8BA4\u79FB\u9664 ", confirmRemove.length, " \u4E2A\u4ED3\u5E93\uFF1F\uFF08", confirmRemove.join("\u3001"), "\uFF09\u4EC5\u79FB\u51FA\u9762\u677F\uFF0C\u4E0D\u5F71\u54CD GitHub\u3002"), /* @__PURE__ */ import_react.default.createElement("span", { style: { display: "inline-flex", gap: 6 } }, /* @__PURE__ */ import_react.default.createElement("button", { className: "ghip-dsh-btn ghost", onClick: () => setConfirmRemove(null) }, "\u53D6\u6D88"), /* @__PURE__ */ import_react.default.createElement("button", { className: "ghip-dsh-btn primary", onClick: () => runRemoveSelected(confirmRemove) }, "\u786E\u8BA4\u79FB\u9664"))), /* @__PURE__ */ import_react.default.createElement(
      "input",
      {
        className: "ghip-dsh-input",
        type: "search",
        value: search,
        onChange: (e) => setSearch(e.target.value),
        placeholder: "\u7B5B\u9009\u4ED3\u5E93\u3001\u7F16\u53F7\u3001\u6807\u9898\u3001\u4F5C\u8005\u6216\u6807\u7B7E\u2026"
      }
    )), banner && /* @__PURE__ */ import_react.default.createElement("div", { className: `ghip-dsh-banner ${banner.type || ""}`, role: banner.type === "error" ? "alert" : "status" }, /* @__PURE__ */ import_react.default.createElement("span", null, banner.text), /* @__PURE__ */ import_react.default.createElement("button", { className: "ghip-dsh-iconbtn", "aria-label": "\u5173\u95ED\u63D0\u793A", onClick: () => setBanner(null) }, "\xD7")), showAddRepo && /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-form" }, /* @__PURE__ */ import_react.default.createElement(
      "input",
      {
        className: "ghip-dsh-input",
        value: newRepoInput,
        onChange: (e) => setNewRepoInput(e.target.value),
        placeholder: "owner/repo \u6216 GitHub URL\uFF0C\u4F8B\u5982 t8y2/motty"
      }
    ), /* @__PURE__ */ import_react.default.createElement(
      "input",
      {
        className: "ghip-dsh-input",
        value: newRepoPath,
        onChange: (e) => setNewRepoPath(e.target.value),
        placeholder: "\u53EF\u9009\uFF1A\u672C\u5730\u4ED3\u5E93\u76EE\u5F55\u8DEF\u5F84"
      }
    ), /* @__PURE__ */ import_react.default.createElement("div", { style: { display: "flex", justifyContent: "flex-end", gap: 6 } }, /* @__PURE__ */ import_react.default.createElement("button", { className: "ghip-dsh-btn ghost", disabled: addingRepo, onClick: () => setShowAddRepo(false) }, "\u53D6\u6D88"), /* @__PURE__ */ import_react.default.createElement("button", { className: "ghip-dsh-btn primary", disabled: addingRepo || !newRepoInput.trim(), onClick: handleAddRepo }, addingRepo ? "\u6DFB\u52A0\u4E2D\u2026" : "\u6DFB\u52A0\u4ED3\u5E93"))), showConfig && /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-form" }, /* @__PURE__ */ import_react.default.createElement("div", { style: { fontSize: 12, fontWeight: 600 } }, "\u4ED3\u5E93\u914D\u7F6E"), /* @__PURE__ */ import_react.default.createElement(
      "select",
      {
        className: "ghip-dsh-select",
        style: { width: "100%" },
        value: cfgRepo,
        onChange: (e) => {
          const next = e.target.value;
          setCfgRepo(next);
          setCfgPath(localPaths[next] || "");
          setCfgVer(targetVersions[next] || "");
        }
      },
      allAvailableRepos.map((x) => /* @__PURE__ */ import_react.default.createElement("option", { key: x.repo, value: x.repo }, x.repo))
    ), /* @__PURE__ */ import_react.default.createElement(
      "input",
      {
        className: "ghip-dsh-input",
        value: cfgPath,
        onChange: (e) => setCfgPath(e.target.value),
        placeholder: "\u672C\u5730\u76EE\u5F55\u8DEF\u5F84\uFF0C\u4F8B\u5982 /Users/ccq/Documents/ChatGPT/motty"
      }
    ), /* @__PURE__ */ import_react.default.createElement(
      "input",
      {
        className: "ghip-dsh-input",
        value: cfgVer,
        onChange: (e) => setCfgVer(e.target.value),
        placeholder: "\u76EE\u6807\u7248\u672C\uFF08\u7559\u7A7A\u81EA\u52A8\u53D6 tag +1\uFF09\uFF0C\u4F8B\u5982 v0.4.61"
      }
    ), /* @__PURE__ */ import_react.default.createElement("div", { style: { display: "flex", justifyContent: "flex-end", gap: 6 } }, /* @__PURE__ */ import_react.default.createElement("button", { className: "ghip-dsh-btn ghost", onClick: () => setShowConfig(false) }, "\u53D6\u6D88"), /* @__PURE__ */ import_react.default.createElement("button", { className: "ghip-dsh-btn primary", onClick: handleSaveConfig }, "\u4FDD\u5B58\u914D\u7F6E"))), /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-list" }, allAvailableRepos.length === 0 && /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-empty" }, "\u5C1A\u672A\u6DFB\u52A0\u4ED3\u5E93\u3002\u70B9\u51FB\u53F3\u4E0A\u89D2 ", /* @__PURE__ */ import_react.default.createElement("strong", null, "+"), " \u6DFB\u52A0 ", /* @__PURE__ */ import_react.default.createElement("code", null, "owner/repo"), "\u3002"), allAvailableRepos.length > 0 && selectedRepos.length === 0 && /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-empty" }, "\u8BF7\u70B9\u51FB\u4E0A\u65B9\u4ED3\u5E93\u4E0B\u62C9\u6846\u52FE\u9009\u81F3\u5C11\u4E00\u4E2A\u4ED3\u5E93\u3002"), selectedRepos.length > 0 && loading && items.length === 0 && /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-empty" }, "\u6B63\u5728\u52A0\u8F7D ", selectedRepos.length === 1 ? selectedRepos[0] : `${selectedRepos.length} \u4E2A\u4ED3\u5E93`, " \u7684 ", kind === "pr" ? "PR" : "Issue", "\u2026"), selectedRepos.length > 0 && !loading && items.length === 0 && /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-empty" }, "\u5F53\u524D\u7B5B\u9009\u6761\u4EF6\u4E0B\u6CA1\u6709 ", kind === "pr" ? "PR" : "Issue", "\u3002"), items.map((item) => {
      const key = itemKey(item.repo, item.number);
      const task = tasks[key];
      const status = task?.status || "idle";
      const busy = busyKeys.has(key);
      const assignee = item.assignees?.[0];
      return /* @__PURE__ */ import_react.default.createElement("div", { key: `${item.kind}-${key}`, className: "ghip-dsh-card" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-card-title", onClick: () => openReplyModal(item) }, showRepoChip && /* @__PURE__ */ import_react.default.createElement("span", { className: "ghip-dsh-repo-chip" }, item.repo), /* @__PURE__ */ import_react.default.createElement("span", { className: "ghip-dsh-card-num" }, "#", item.number), item.title), /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-meta" }, /* @__PURE__ */ import_react.default.createElement("span", null, stateLabel(item), " \xB7 @", item.author?.login || "unknown", " \xB7 ", formatDateZh(item.createdAt), item.kind === "pr" && item.headRef ? ` \xB7 ${item.headRef} \u2192 ${item.baseRef}` : ""), (item.labels || []).map((l) => /* @__PURE__ */ import_react.default.createElement("span", { key: l.name, className: "ghip-dsh-label" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "ghip-dsh-dot", style: { background: `#${l.color}` } }), l.name))), /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-footer" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-status-group" }, renderBadge(task, item), assignee && /* @__PURE__ */ import_react.default.createElement("span", { className: "ghip-dsh-assignee" }, assignee.avatarUrl ? /* @__PURE__ */ import_react.default.createElement("img", { className: "ghip-dsh-avatar", src: assignee.avatarUrl, alt: "" }) : null, "\u6307\u6D3E\u7ED9 @", assignee.login)), /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-actions" }, status === "running" && /* @__PURE__ */ import_react.default.createElement(import_react.default.Fragment, null, /* @__PURE__ */ import_react.default.createElement("button", { className: "ghip-dsh-btn secondary", disabled: busy, onClick: () => openDshSession(task.sessionId) }, "\u6253\u5F00\u4F1A\u8BDD"), /* @__PURE__ */ import_react.default.createElement("button", { className: "ghip-dsh-btn ghost", disabled: busy, onClick: () => handleCancel(item) }, "\u53D6\u6D88\u5904\u7406")), status === "pushing" && /* @__PURE__ */ import_react.default.createElement(import_react.default.Fragment, null, /* @__PURE__ */ import_react.default.createElement("button", { className: "ghip-dsh-btn secondary", disabled: busy, onClick: () => openDshSession(task.sessionId) }, "\u6253\u5F00\u4F1A\u8BDD"), /* @__PURE__ */ import_react.default.createElement("button", { className: "ghip-dsh-btn ghost", disabled: busy, onClick: () => openReplyModal(item) }, "\u624B\u52A8\u56DE\u590D")), status === "review" && /* @__PURE__ */ import_react.default.createElement(import_react.default.Fragment, null, /* @__PURE__ */ import_react.default.createElement("button", { className: "ghip-dsh-btn secondary", disabled: busy, onClick: () => openDshSession(task.sessionId) }, "\u6253\u5F00\u4F1A\u8BDD"), /* @__PURE__ */ import_react.default.createElement("button", { className: "ghip-dsh-btn primary", disabled: busy, onClick: () => handlePushReply(item) }, "\u63A8\u9001\u5E76\u56DE\u590D"), /* @__PURE__ */ import_react.default.createElement("button", { className: "ghip-dsh-btn ghost", disabled: busy, onClick: () => handleCancel(item) }, "\u53D6\u6D88\u5904\u7406")), (status === "closed" || status === "idle" && (item.state === "closed" || item.merged)) && /* @__PURE__ */ import_react.default.createElement(import_react.default.Fragment, null, task?.sessionId && /* @__PURE__ */ import_react.default.createElement("button", { className: "ghip-dsh-btn secondary", disabled: busy, onClick: () => openDshSession(task.sessionId) }, "\u6253\u5F00\u4F1A\u8BDD"), !item.merged && /* @__PURE__ */ import_react.default.createElement("button", { className: "ghip-dsh-btn ghost", disabled: busy, onClick: () => handleReopen(item) }, "\u91CD\u65B0\u6253\u5F00")), status === "idle" && item.state !== "closed" && !item.merged && /* @__PURE__ */ import_react.default.createElement(import_react.default.Fragment, null, /* @__PURE__ */ import_react.default.createElement("button", { className: "ghip-dsh-btn ghost", disabled: busy, onClick: () => openReplyModal(item) }, "\u76F4\u63A5\u56DE\u590D"), /* @__PURE__ */ import_react.default.createElement("button", { className: "ghip-dsh-btn primary", disabled: busy, onClick: () => handleSolve(item) }, busy ? "\u521B\u5EFA\u4E2D\u2026" : "\u89E3\u51B3")))));
    })), modalItem && (0, import_react_dom.createPortal)(
      /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-root ghip-dsh-modal", onClick: (e) => {
        if (e.target === e.currentTarget) setModalItem(null);
      } }, /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-modal-card", role: "dialog", "aria-modal": "true", "aria-label": `\u56DE\u590D ${modalItem.repo}#${modalItem.number}`, ref: modalCardRef, tabIndex: -1 }, /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-modal-head" }, /* @__PURE__ */ import_react.default.createElement("div", null, /* @__PURE__ */ import_react.default.createElement("div", { style: { fontSize: 13.5, fontWeight: 600 } }, "#", modalItem.number, " ", modalItem.title), /* @__PURE__ */ import_react.default.createElement("div", { style: { fontSize: 11.5, color: "var(--gh-text-muted)", marginTop: 2 } }, modalItem.repo, " \xB7 ", modalItem.kind === "pr" ? "Pull Request" : "Issue")), /* @__PURE__ */ import_react.default.createElement("button", { className: "ghip-dsh-iconbtn", "aria-label": "\u5173\u95ED\u56DE\u590D\u7A97\u53E3", onClick: () => setModalItem(null) }, "\xD7")), /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-modal-body" }, modalVerifyNotice && /* @__PURE__ */ import_react.default.createElement("div", { className: `ghip-dsh-verify-notice ${modalVerifyNotice.matched ? "matched" : ""}` }, modalVerifyNotice.text), /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-preview" }, modalPreview), /* @__PURE__ */ import_react.default.createElement("div", { style: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6 } }, /* @__PURE__ */ import_react.default.createElement("span", { style: { fontSize: 11.5, color: "var(--gh-text-muted)" } }, "Motty \u6A21\u677F"), /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-pills" }, [["bug", "Bug \u4FEE\u590D"], ["feature", "\u529F\u80FD\u5B9E\u73B0"], ["pr-en", "PR \u5408\u5E76(EN)"], ["pr-zh", "PR \u5408\u5E76(ZH)"], ["need-info", "\u8865\u5145\u4FE1\u606F"]].map(([k, label]) => /* @__PURE__ */ import_react.default.createElement(
        "button",
        {
          key: k,
          className: `ghip-dsh-pill ${modalTemplate === k ? "active" : ""}`,
          onClick: () => {
            setModalTemplate(k);
            regenDraft(k);
          }
        },
        label
      )))), /* @__PURE__ */ import_react.default.createElement("div", { style: { display: "flex", gap: 6 } }, /* @__PURE__ */ import_react.default.createElement("input", { className: "ghip-dsh-input", value: modalSha, onChange: (e) => setModalSha(e.target.value), placeholder: "\u77ED SHA\uFF0C\u5982 bbfc367" }), /* @__PURE__ */ import_react.default.createElement("input", { className: "ghip-dsh-input", value: modalVer, onChange: (e) => setModalVer(e.target.value), placeholder: "\u76EE\u6807\u7248\u672C\uFF0C\u5982 v0.4.61" }), /* @__PURE__ */ import_react.default.createElement("button", { className: "ghip-dsh-btn ghost", onClick: () => regenDraft() }, "\u5957\u7528")), /* @__PURE__ */ import_react.default.createElement(
        "textarea",
        {
          className: "ghip-dsh-textarea",
          rows: 8,
          value: modalBody,
          onChange: (e) => setModalBody(e.target.value)
        }
      ), /* @__PURE__ */ import_react.default.createElement("div", { style: { display: "flex", gap: 14, flexWrap: "wrap", fontSize: 12, color: "var(--gh-text-muted)" } }, /* @__PURE__ */ import_react.default.createElement("label", { style: { display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" } }, /* @__PURE__ */ import_react.default.createElement("input", { type: "checkbox", checked: modalClose, onChange: (e) => setModalClose(e.target.checked) }), /* @__PURE__ */ import_react.default.createElement("span", null, modalItem.kind === "pr" ? "\u56DE\u590D\u540E\u5173\u95ED PR" : "\u56DE\u590D\u540E\u81EA\u52A8\u5173\u95ED Issue")), modalItem.kind === "pr" && /* @__PURE__ */ import_react.default.createElement("label", { style: { display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" } }, /* @__PURE__ */ import_react.default.createElement("input", { type: "checkbox", checked: modalMerge, onChange: (e) => setModalMerge(e.target.checked) }), /* @__PURE__ */ import_react.default.createElement("span", null, "\u540C\u65F6 Squash \u5408\u5E76 PR")))), /* @__PURE__ */ import_react.default.createElement("div", { className: "ghip-dsh-modal-foot" }, /* @__PURE__ */ import_react.default.createElement("button", { className: "ghip-dsh-btn ghost", onClick: () => setModalItem(null) }, "\u53D6\u6D88"), /* @__PURE__ */ import_react.default.createElement(
        "button",
        {
          className: "ghip-dsh-btn secondary",
          onClick: () => {
            const target = modalItem;
            setModalItem(null);
            handleVerify(target);
          }
        },
        "\u8BFB\u4EE3\u7801\u6838\u67E5"
      ), tasks[itemKey(modalItem.repo, modalItem.number)]?.sessionId && /* @__PURE__ */ import_react.default.createElement(
        "button",
        {
          className: "ghip-dsh-btn secondary",
          onClick: () => {
            const target = modalItem;
            setModalItem(null);
            handlePushReply(target);
          }
        },
        "\u53D1\u5230\u4F1A\u8BDD\u6267\u884C push & reply"
      ), /* @__PURE__ */ import_react.default.createElement("button", { className: "ghip-dsh-btn primary", disabled: modalSubmitting, onClick: submitDirectReply }, modalSubmitting ? "\u63D0\u4EA4\u4E2D\u2026" : modalItem.kind === "pr" && modalMerge ? "\u5408\u5E76\u5E76\u56DE\u590D" : modalClose ? "\u56DE\u590D\u5E76\u5173\u95ED" : "\u4EC5\u53D1\u8868\u8BC4\u8BBA")))),
      document.body
    ));
  };
}
var inject = ["slots"];
function apply(ctx) {
  const MainPanel = createPanelComponent(ctx, { mode: "main" });
  const RightSidebarPanel = createPanelComponent(ctx, { mode: "sidebar-right" });
  ctx.slots.inject(
    "sidebar.panellist",
    () => ctx.slots.register(
      { name: "sidebar.panellist", id: TAB_KIND, order: 22, label: () => "GitHub Issue" },
      () => /* @__PURE__ */ import_react.default.createElement(GithubIcon, { size: 18 })
    )
  );
  ctx.slots.inject(
    "main",
    () => ctx.slots.register({ name: "main", key: TAB_KIND }, MainPanel)
  );
  ctx.inject(["sidebarRightTabs", "sidebarRight"], (c) => {
    c.effect(
      () => c.sidebarRightTabs.register({
        id: TAB_ID,
        kind: TAB_KIND,
        priority: "extension",
        title: () => "GitHub Issue",
        keepMounted: true,
        guide: [
          {
            id: "github-issues",
            order: 25,
            title: () => "GitHub Issue",
            description: () => "\u6D4F\u89C8 Issue / PR\uFF0C\u652F\u6301\u591A\u4ED3\u5E93\u805A\u5408\u3001\u4E00\u952E\u89E3\u51B3\u4E0E Motty \u98CE\u683C\u63A8\u9001\u56DE\u590D\u5173\u95ED",
            icon: () => /* @__PURE__ */ import_react.default.createElement(GithubIcon, { size: 24 })
          }
        ]
      })
    );
    c.effect(
      () => c.slots.inject(
        "sidebar.right.pane.tab",
        () => c.slots.register({ name: "sidebar.right.pane.tab", key: TAB_ID }, RightSidebarPanel)
      )
    );
  });
}

    })(module, exports, require);
    return module.exports;
  },
});
