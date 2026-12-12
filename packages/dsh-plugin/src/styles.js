export const PANEL_CSS = `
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
