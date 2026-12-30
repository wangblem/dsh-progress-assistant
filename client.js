window.__ModuleLoader__.load({
  id: 'dsh-progress-assistant',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useCallback, useEffect, useMemo, useState, useSyncExternalStore } = React;

    const TAB_ID = 'dsh-progress-assistant';
    const TAB_KIND = 'progress-assistant';
    const TAB_LABEL = '待参与和过程汇报';
    const API_PREFIX = '/progress-assistant/api';
    const OPENED_KEY = 'dsh-progress-assistant:auto-opened-v1';
    const DRAFT_PREFIX = 'dsh-progress-assistant:draft:';

    const TYPE_LABEL = { choice: '选择', review: '批改', input: '补充信息' };
    const STATUS_LABEL = { pending: '待处理', submitting: '提交中', answered: '已提交', cancelled: '已取消' };
    const STATUS_TONE = { pending: 'neutral', submitting: 'info', answered: 'ok', cancelled: 'muted' };

    const STYLES = `
.pa-root{display:flex;flex-direction:column;height:100%;min-height:0;color:inherit;font:inherit;font-size:14px;line-height:1.58}
.pa-root *{box-sizing:border-box}
.pa-header{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:11px 12px 9px;border-bottom:1px solid color-mix(in srgb,currentColor 13%,transparent);flex:none}
.pa-head-main{display:flex;align-items:baseline;gap:8px;min-width:0}
.pa-title{font:var(--dsw-font-s-14,400 14px/22px var(--dsw-font-family,inherit));color:var(--dsw-alias-label-primary,inherit);white-space:nowrap}
.pa-count{font:var(--dsw-font-xxs-12,400 12px/18px var(--dsw-font-family,inherit));color:var(--dsw-alias-label-tertiary,currentColor);white-space:nowrap}
.pa-head-actions{display:flex;align-items:center;gap:4px;flex:none}
.pa-icon-btn{border:1px solid transparent;background:transparent;color:inherit;opacity:.9;border-radius:6px;padding:4px 8px;font:var(--dsw-font-s-14,400 14px/22px var(--dsw-font-family,inherit));cursor:pointer}
.pa-icon-btn:hover{opacity:1;background:color-mix(in srgb,currentColor 8%,transparent)}
.pa-icon-btn[aria-pressed="true"]{background:color-mix(in srgb,currentColor 10%,transparent);opacity:1}
.pa-scroll{flex:1;min-height:0;overflow:auto;padding:11px 11px 26px;display:flex;flex-direction:column;gap:10px}
.pa-banner{border-radius:8px;padding:8px 10px;font-size:13px;line-height:1.5;background:color-mix(in srgb,currentColor 5%,transparent);border:1px solid color-mix(in srgb,currentColor 14%,transparent)}
.pa-banner.block{border-color:color-mix(in srgb,#e69a3c 45%,transparent);background:color-mix(in srgb,#e69a3c 9%,transparent)}
.pa-banner.error{border-color:color-mix(in srgb,#d9534f 45%,transparent);background:color-mix(in srgb,#d9534f 8%,transparent)}
.pa-banner .pa-link{margin-left:6px}
.pa-card{border:1px solid color-mix(in srgb,currentColor 17%,transparent);border-radius:10px;padding:10px 11px 11px;background:color-mix(in srgb,currentColor 3%,transparent);display:flex;flex-direction:column;gap:8px}
.pa-card.is-blocking{border-color:color-mix(in srgb,#e69a3c 50%,transparent);background:color-mix(in srgb,#e69a3c 6%,transparent)}
.pa-card.is-history{opacity:.84;padding:9px 10px}
.pa-card-head{display:flex;align-items:center;flex-wrap:wrap;gap:5px}
.pa-chip{display:inline-flex;align-items:center;border-radius:999px;padding:1px 8px;font-size:12px;line-height:1.65;border:1px solid color-mix(in srgb,currentColor 18%,transparent);background:color-mix(in srgb,currentColor 5%,transparent);white-space:nowrap}
.pa-chip.type{font-weight:600}
.pa-chip.block{border-color:color-mix(in srgb,#e69a3c 55%,transparent);background:color-mix(in srgb,#e69a3c 13%,transparent)}
.pa-chip.ok{border-color:color-mix(in srgb,#3fb27f 48%,transparent);background:color-mix(in srgb,#3fb27f 11%,transparent)}
.pa-chip.info{border-color:color-mix(in srgb,#4f8ef7 48%,transparent);background:color-mix(in srgb,#4f8ef7 11%,transparent)}
.pa-chip.muted{opacity:.62}
.pa-id{margin-left:auto;font-size:11.5px;opacity:.64;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.pa-question{margin:0;font-size:14.5px;line-height:1.45;font-weight:650;word-break:break-word}
.pa-context{margin:0;opacity:.86;font-size:13px;line-height:1.55;white-space:pre-wrap;word-break:break-word}
.pa-rec{border-left:2px solid color-mix(in srgb,#4f8ef7 60%,transparent);padding:2px 0 2px 8px;font-size:13px;line-height:1.55;white-space:pre-wrap;word-break:break-word}
.pa-rec b{font-weight:650}
.pa-form{display:flex;flex-direction:column;gap:7px}
.pa-options{display:flex;flex-direction:column;gap:5px}
.pa-option{display:flex;align-items:flex-start;gap:7px;border:1px solid color-mix(in srgb,currentColor 13%,transparent);border-radius:7px;padding:6px 7px;cursor:pointer;background:color-mix(in srgb,currentColor 1.5%,transparent)}
.pa-option input{margin:3px 0 0;accent-color:#4f8ef7;flex:none}
.pa-option:hover{border-color:color-mix(in srgb,currentColor 25%,transparent)}
.pa-option.is-selected{border-color:color-mix(in srgb,#4f8ef7 62%,transparent);background:color-mix(in srgb,#4f8ef7 8%,transparent)}
.pa-option-main{display:flex;flex-direction:column;gap:1px;min-width:0}
.pa-option-label{font-size:13.5px;font-weight:550;word-break:break-word}
.pa-option-desc{font-size:12.5px;opacity:.82;line-height:1.45;word-break:break-word}
.pa-option-tag{font-size:10.5px;color:#4f8ef7;margin-left:5px;white-space:nowrap}
.pa-input,.pa-textarea{width:100%;border:1px solid color-mix(in srgb,currentColor 22%,transparent);border-radius:7px;background:transparent;color:inherit;font:inherit;font-size:13.5px;line-height:1.5;padding:6px 8px;outline:none}
.pa-textarea{resize:vertical;min-height:56px}
.pa-textarea:focus,.pa-input:focus{border-color:color-mix(in srgb,#4f8ef7 70%,transparent)}
.pa-textarea[readonly]{opacity:.76;background:color-mix(in srgb,currentColor 3%,transparent)}
.pa-textarea.pa-code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11.5px;line-height:1.5;white-space:pre;overflow:auto}
.pa-block{border:1px solid color-mix(in srgb,currentColor 13%,transparent);border-radius:8px;padding:7px;display:flex;flex-direction:column;gap:5px}
.pa-block.is-removed{opacity:.55}
.pa-block-head{display:flex;align-items:center;flex-wrap:wrap;gap:5px}
.pa-block-label{font-size:12px;font-weight:600;margin-right:auto;min-width:0;word-break:break-word}
.pa-seg{display:inline-flex;border:1px solid color-mix(in srgb,currentColor 16%,transparent);border-radius:6px;overflow:hidden}
.pa-seg button{border:0;background:transparent;color:inherit;font:inherit;font-size:12px;padding:2px 7px;cursor:pointer;opacity:.82}
.pa-seg button+button{border-left:1px solid color-mix(in srgb,currentColor 13%,transparent)}
.pa-seg button.is-active{background:color-mix(in srgb,currentColor 12%,transparent);opacity:1;font-weight:600}
.pa-seg button:disabled{opacity:.35;cursor:default}
.pa-small{font-size:12px;opacity:.78;line-height:1.45}
.pa-actions{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:1px}
.pa-actions-right{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.pa-btn{border:1px solid color-mix(in srgb,currentColor 24%,transparent);border-radius:7px;background:transparent;color:inherit;font:inherit;font-size:13px;line-height:1.4;padding:5px 11px;cursor:pointer;white-space:nowrap}
.pa-btn:hover:not(:disabled){background:color-mix(in srgb,currentColor 7%,transparent)}
.pa-btn.primary{border-color:transparent;background:#3f7ff0;color:#fff;font-weight:600}
.pa-btn.primary:hover:not(:disabled){background:#3471df}
.pa-btn.danger{border-color:color-mix(in srgb,#d9534f 45%,transparent);color:color-mix(in srgb,#d9534f 88%,currentColor)}
.pa-btn.ghost{border-color:transparent;opacity:.82;padding:4px 6px}
.pa-btn.ghost:hover:not(:disabled){opacity:1}
.pa-btn.small{font-size:12px;padding:3px 8px}
.pa-btn:disabled{opacity:.45;cursor:default}
.pa-link{border:0;background:transparent;color:#3b7de8;font:inherit;font-size:12.5px;padding:0;cursor:pointer;text-decoration:underline;text-underline-offset:2px}
.pa-error{font-size:12.5px;line-height:1.45;color:color-mix(in srgb,#e0605b 92%,currentColor);white-space:pre-wrap;word-break:break-word}
.pa-answer{margin:0;white-space:pre-wrap;word-break:break-word;font:inherit;font-size:13px;line-height:1.55;opacity:.88;border-left:2px solid color-mix(in srgb,currentColor 22%,transparent);padding-left:8px}
.pa-empty{border:1px dashed color-mix(in srgb,currentColor 20%,transparent);border-radius:10px;padding:22px 14px;text-align:center;display:flex;flex-direction:column;align-items:center;gap:6px}
.pa-empty-mark{width:26px;height:26px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:14px;background:color-mix(in srgb,currentColor 8%,transparent);opacity:.7}
.pa-empty-title{font-size:14px;font-weight:600}
.pa-empty-desc{font-size:12.5px;opacity:.8;line-height:1.55;max-width:270px}
.pa-history{border-top:1px solid color-mix(in srgb,currentColor 12%,transparent);padding-top:6px;margin-top:2px}
.pa-history>summary{cursor:pointer;font-size:12.5px;opacity:.84;padding:3px 1px;user-select:none}
.pa-history-list{display:flex;flex-direction:column;gap:7px;margin-top:7px}
.pa-settings{border:1px solid color-mix(in srgb,currentColor 22%,transparent);border-radius:10px;padding:12px;display:flex;flex-direction:column;gap:11px;background:color-mix(in srgb,currentColor 3.5%,transparent);color:var(--dsw-alias-label-primary,inherit);font-family:var(--dsw-font-family,inherit)}
.pa-settings-title{font:var(--dsw-font-s-14,400 14px/22px var(--dsw-font-family,inherit));color:var(--dsw-alias-label-primary,inherit)}
.pa-settings-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px 9px}
.pa-field{display:flex;flex-direction:column;gap:5px;font-size:13px;min-width:0;padding:7px 8px 8px;border:1px solid color-mix(in srgb,currentColor 16%,transparent);border-radius:8px;background:color-mix(in srgb,currentColor 2%,transparent);color:var(--dsw-alias-label-primary,inherit)}
.pa-field.is-on{border-color:color-mix(in srgb,#4f8ef7 48%,transparent);background:color-mix(in srgb,#4f8ef7 5%,transparent)}
.pa-field.is-fixed{background:color-mix(in srgb,currentColor 4%,transparent)}
.pa-field-head{display:flex;align-items:center;gap:7px;min-width:0;min-height:20px}
.pa-field-name{font:var(--dsw-font-xs-13,400 13px/20px var(--dsw-font-family,inherit));color:var(--dsw-alias-label-primary,inherit);word-break:break-word}
.pa-field.is-off .pa-field-name{opacity:.72}
.pa-field-hint{font:var(--dsw-font-xxs-12,400 12px/18px var(--dsw-font-family,inherit));color:var(--dsw-alias-label-tertiary,currentColor);opacity:.9}
.pa-field .pa-input{padding:5px 8px;font-size:13.5px}
.pa-input:disabled{opacity:.52;background:color-mix(in srgb,currentColor 4%,transparent);cursor:not-allowed}
.pa-switch{appearance:none;-webkit-appearance:none;box-sizing:border-box;position:relative;flex:0 0 auto;width:36px;height:20px;padding:2px;margin:0;border:0;border-radius:999px;corner-shape:round;background:var(--dsw-alias-border-l3,color-mix(in srgb,currentColor 22%,transparent));cursor:pointer;transition:background 120ms ease}
.pa-switch::after{content:"";display:block;width:16px;height:16px;border-radius:50%;corner-shape:round;background:var(--dsw-alias-switch-thumb,#fff);transition:transform 120ms ease}
.pa-switch:checked{background:var(--dsw-alias-brand-primary,#1f2328)}
.pa-switch:checked::after{transform:translateX(16px);background:var(--dsw-alias-label-primary-foreground,#fff)}
.pa-switch:disabled{opacity:.5;cursor:default}
.pa-switch:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-brand-primary,#4f8ef7));outline-offset:2px}
.pa-check{display:flex;align-items:flex-start;gap:8px;font:var(--dsw-font-xs-13,400 13px/20px var(--dsw-font-family,inherit));line-height:20px;color:var(--dsw-alias-label-primary,inherit);cursor:pointer;padding:1px 0}
.pa-check .pa-switch{margin-top:0}
.pa-settings-checks{border:1px solid color-mix(in srgb,currentColor 16%,transparent);border-radius:8px;padding:8px 9px;display:flex;flex-direction:column;gap:7px;background:color-mix(in srgb,currentColor 2%,transparent)}
.pa-settings-notes{font:var(--dsw-font-xs-13,400 13px/20px var(--dsw-font-family,inherit));color:var(--dsw-alias-label-secondary,currentColor);line-height:1.65;display:flex;flex-direction:column;gap:4px;border-left:3px solid color-mix(in srgb,#3f7ff0 55%,transparent);padding-left:9px}
.pa-settings-foot{display:flex;align-items:center;justify-content:space-between;gap:8px}
.pa-saved{font-size:12px;color:color-mix(in srgb,#3fb27f 88%,currentColor)}
.pa-tab-title{display:inline-flex;align-items:center;gap:5px;min-width:0}
.pa-tab-badge{display:inline-flex;align-items:center;justify-content:center;min-width:17px;height:17px;padding:0 4px;border-radius:999px;font-size:11px;line-height:17px;font-weight:650;background:color-mix(in srgb,#4f8ef7 32%,transparent);color:inherit}
.pa-tab-badge.is-blocking{background:color-mix(in srgb,#e69a3c 38%,transparent)}
`;

    const EMPTY_SNAPSHOT = Object.freeze({ loading: false, data: null, error: null, updatedAt: 0 });
    const watches = new Map();

    function errorText(error) {
      if (error && typeof error.message === 'string') return error.message;
      return String(error || '未知错误');
    }

    function getWatch(sessionId) {
      let watch = watches.get(sessionId);
      if (!watch) {
        watch = {
          snapshot: { loading: true, data: null, error: null, updatedAt: 0 },
          listeners: new Set(),
          timer: null,
          inflight: null,
          started: false,
        };
        watches.set(sessionId, watch);
      }
      return watch;
    }

    function emit(watch) {
      for (const listener of Array.from(watch.listeners)) {
        try { listener(); } catch { /* one bad subscriber must not stop others */ }
      }
    }

    async function api(method, payload, signal) {
      let response;
      try {
        response = await fetch(`${API_PREFIX}/${method}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
          credentials: 'same-origin',
          signal,
        });
      } catch (error) {
        if (error && error.name === 'AbortError') throw error;
        throw new Error(`无法连接插件服务：${errorText(error)}`);
      }
      let body = null;
      try { body = await response.json(); } catch { throw new Error(`插件服务返回了无效响应（HTTP ${response.status}）。`); }
      if (!response.ok || !body || body.ok !== true) {
        const message = body && body.error && body.error.message ? body.error.message : `请求失败（HTTP ${response.status}）。`;
        throw new Error(message);
      }
      return body.value;
    }

    function applyServerValue(sessionId, value) {
      const watch = getWatch(sessionId);
      watch.snapshot = { loading: false, data: value, error: null, updatedAt: Date.now() };
      emit(watch);
    }

    async function refreshSession(sessionId) {
      if (!sessionId) return;
      const watch = getWatch(sessionId);
      if (watch.inflight) return watch.inflight;
      const request = api('state', { sessionId }).then((value) => {
        if (!value || value.sessionId !== sessionId) return;
        applyServerValue(sessionId, value);
      }).catch((error) => {
        const message = errorText(error);
        if (watch.snapshot.error === message && !watch.snapshot.loading) return;
        watch.snapshot = { ...watch.snapshot, loading: false, error: message };
        emit(watch);
      }).finally(() => {
        if (watch.inflight === request) watch.inflight = null;
      });
      watch.inflight = request;
      return request;
    }

    function subscribeSession(sessionId, listener) {
      if (!sessionId) return () => {};
      const watch = getWatch(sessionId);
      watch.listeners.add(listener);
      if (!watch.timer) {
        watch.timer = setInterval(() => {
          if (typeof document === 'undefined' || document.visibilityState !== 'hidden') void refreshSession(sessionId);
        }, 2500);
      }
      if (!watch.started) {
        watch.started = true;
        void refreshSession(sessionId);
      }
      return () => {
        watch.listeners.delete(listener);
        if (watch.listeners.size === 0) {
          if (watch.timer) clearInterval(watch.timer);
          watch.timer = null;
          watch.started = false;
        }
      };
    }

    function getSessionSnapshot(sessionId) {
      if (!sessionId) return EMPTY_SNAPSHOT;
      return getWatch(sessionId).snapshot;
    }

    function useSession(sessionId) {
      const sid = typeof sessionId === 'string' ? sessionId : '';
      const subscribe = useCallback((listener) => subscribeSession(sid, listener), [sid]);
      const getSnapshot = useCallback(() => getSessionSnapshot(sid), [sid]);
      return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
    }

    function loadOpened() {
      try {
        const parsed = JSON.parse(localStorage.getItem(OPENED_KEY) || '[]');
        return new Set(Array.isArray(parsed) ? parsed.filter((entry) => typeof entry === 'string') : []);
      } catch {
        return new Set();
      }
    }

    function saveOpened(set) {
      try {
        const list = Array.from(set);
        localStorage.setItem(OPENED_KEY, JSON.stringify(list.slice(Math.max(0, list.length - 300))));
      } catch { /* storage may be unavailable; auto-open still works for this page */ }
    }

    function maybeAutoOpen(ctx, sessionId, data) {
      if (!data || !sessionId) return;
      const mounted = ctx.sidebarRight.mounted.getSnapshot();
      if (mounted !== sessionId) return;
      const items = Array.isArray(data.items) ? data.items : [];
      const seen = loadOpened();
      let changed = false;
      let shouldOpen = false;
      const openKeys = [];
      for (const item of items) {
        if (!item || item.status !== 'pending' || item.blocking !== true) continue;
        const key = `${sessionId}:${item.id}`;
        if (seen.has(key)) continue;
        if (data.settings?.autoOpen !== false) {
          shouldOpen = true;
          openKeys.push(key);
        } else {
          seen.add(key);
          changed = true;
        }
      }
      if (shouldOpen) {
        try {
          ctx.sidebarRight.openTab(TAB_KIND);
          for (const key of openKeys) seen.add(key);
          changed = true;
        } catch (error) {
          console.warn('[dsh-progress-assistant] auto-open failed:', error);
        }
      }
      if (changed) saveOpened(seen);
    }

    function draftKeyOf(sessionId, itemId) {
      return `${DRAFT_PREFIX}${sessionId}:${itemId}`;
    }

    function loadDraft(key) {
      try {
        const parsed = JSON.parse(localStorage.getItem(key) || 'null');
        return parsed && typeof parsed === 'object' ? parsed : null;
      } catch {
        return null;
      }
    }

    function saveDraft(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
    }

    function clearDraft(key) {
      try { localStorage.removeItem(key); } catch { /* ignore */ }
    }

    function formatTime(timestamp, withDate) {
      if (!timestamp) return '';
      try {
        const date = new Date(timestamp);
        if (withDate) return date.toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
        return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
      } catch {
        return '';
      }
    }

    function Chip({ tone, children }) {
      return h('span', { className: `pa-chip${tone ? ` ${tone}` : ''}` }, children);
    }

    function ChoiceForm({ item, draftKey, busy, onSubmit }) {
      const [initialDraft] = useState(() => loadDraft(draftKey));
      const [selected, setSelected] = useState(() => {
        const ids = new Set((item.options || []).map((option) => option.id));
        return Array.isArray(initialDraft?.selected) ? initialDraft.selected.filter((id) => ids.has(id)) : [];
      });
      const [custom, setCustom] = useState(() => typeof initialDraft?.custom === 'string' ? initialDraft.custom : '');
      const [error, setError] = useState('');

      useEffect(() => { saveDraft(draftKey, { selected, custom }); }, [draftKey, selected, custom]);

      const options = item.options || [];
      const recommendedOption = options.find((option) => option.recommended === true)
        || (item.recommendation ? options.find((option) => option.label === item.recommendation.trim()) : undefined);

      function toggle(option) {
        if (item.multi) {
          setSelected((current) => current.includes(option.id) ? current.filter((id) => id !== option.id) : [...current, option.id]);
        } else {
          setSelected([option.id]);
        }
        setError('');
      }

      function submit() {
        const text = custom.trim();
        if (selected.length === 0 && !text) {
          setError('请至少选择一个选项，或填写补充内容。');
          return;
        }
        const answer = { kind: 'choice', selected };
        if (text) answer.custom = text;
        void Promise.resolve(onSubmit(answer)).catch(() => {});
      }

      return h('div', { className: 'pa-form' },
        h('div', { className: 'pa-options', role: item.multi ? 'group' : 'radiogroup' },
          options.map((option) => {
            const checked = selected.includes(option.id);
            return h('label', { key: option.id, className: `pa-option${checked ? ' is-selected' : ''}` },
              h('input', {
                type: item.multi ? 'checkbox' : 'radio',
                name: `pa-${item.id}`,
                checked,
                disabled: busy,
                onChange: () => toggle(option),
              }),
              h('span', { className: 'pa-option-main' },
                h('span', { className: 'pa-option-label' },
                  option.label,
                  option.recommended ? h('span', { className: 'pa-option-tag' }, '推荐') : null),
                option.description ? h('span', { className: 'pa-option-desc' }, option.description) : null));
          })),
        h('textarea', {
          className: 'pa-textarea',
          rows: 2,
          value: custom,
          disabled: busy,
          placeholder: item.multi ? '补充说明（可选）' : '也可以补充你的想法或约束…',
          onChange: (event) => { setCustom(event.target.value); setError(''); },
          onKeyDown: (event) => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) submit(); },
        }),
        error ? h('div', { className: 'pa-error', role: 'alert' }, error) : null,
        h('div', { className: 'pa-actions' },
          h('div', { className: 'pa-actions-right' },
            recommendedOption ? h('button', {
              type: 'button',
              className: 'pa-btn ghost small',
              disabled: busy,
              title: '按推荐选项提交',
              onClick: () => { void Promise.resolve(onSubmit({ kind: 'choice', selected: [recommendedOption.id] })).catch(() => {}); },
            }, `采用推荐：${recommendedOption.label.slice(0, 22)}${recommendedOption.label.length > 22 ? '…' : ''}`) : null),
          h('button', { type: 'button', className: 'pa-btn primary', disabled: busy, onClick: submit }, busy ? '提交中…' : item.multi ? '提交选择' : '提交选择')));
    }

    function ReviewForm({ item, draftKey, busy, onSubmit }) {
      const [initialDraft] = useState(() => loadDraft(draftKey));
      const blocks = item.proposal?.blocks || [];
      const [states, setStates] = useState(() => blocks.map((block) => {
        const saved = Array.isArray(initialDraft?.blocks) ? initialDraft.blocks.find((entry) => entry && entry.id === block.id) : null;
        const op = saved && ['accept', 'replace', 'remove'].includes(saved.op) ? saved.op : 'accept';
        return {
          id: block.id,
          label: block.label || block.id,
          original: block.content,
          op,
          value: saved && typeof saved.value === 'string' ? saved.value : block.content,
          comment: saved && typeof saved.comment === 'string' ? saved.comment : '',
        };
      }));
      const [overallComment, setOverallComment] = useState(() => typeof initialDraft?.overallComment === 'string' ? initialDraft.overallComment : '');
      const [error, setError] = useState('');

      useEffect(() => {
        saveDraft(draftKey, { blocks: states, overallComment });
      }, [draftKey, states, overallComment]);

      function patch(id, changes) {
        setStates((current) => current.map((entry) => entry.id === id ? { ...entry, ...changes } : entry));
        setError('');
      }

      function submit() {
        for (const entry of states) {
          if (entry.op === 'replace' && !entry.value.trim()) {
            setError(`「${entry.label}」选择了改写但内容为空；如不需要这一段，请选择删除。`);
            return;
          }
        }
        const answerBlocks = states.map((entry) => {
          const out = { id: entry.id, op: entry.op };
          if (entry.op === 'replace') out.value = entry.value;
          const comment = entry.comment.trim();
          if (comment) out.comment = comment;
          return out;
        });
        const answer = { kind: 'review', blocks: answerBlocks };
        const comment = overallComment.trim();
        if (comment) answer.overallComment = comment;
        void Promise.resolve(onSubmit(answer)).catch(() => {});
      }

      const code = item.proposal?.format === 'diff';
      return h('div', { className: 'pa-form' },
        blocks.length === 0 ? h('div', { className: 'pa-error' }, '提案内容为空，无法批改。') : null,
        states.map((entry) => h('div', { key: entry.id, className: `pa-block${entry.op === 'remove' ? ' is-removed' : ''}` },
          h('div', { className: 'pa-block-head' },
            h('span', { className: 'pa-block-label' }, entry.label),
            h('div', { className: 'pa-seg', role: 'group', 'aria-label': `${entry.label} 处理方式` },
              h('button', {
                type: 'button', disabled: busy, className: entry.op === 'accept' ? 'is-active' : '',
                onClick: () => patch(entry.id, { op: 'accept' }),
              }, '同意'),
              h('button', {
                type: 'button', disabled: busy, className: entry.op === 'replace' ? 'is-active' : '',
                onClick: () => patch(entry.id, { op: 'replace' }),
              }, '改写'),
              h('button', {
                type: 'button', disabled: busy, className: entry.op === 'remove' ? 'is-active' : '',
                onClick: () => patch(entry.id, { op: 'remove' }),
              }, '删除'))),
          entry.op === 'remove'
            ? h('div', { className: 'pa-small' }, '这一段将从修改结果中移除。')
            : h('textarea', {
              className: `pa-textarea${code ? ' pa-code' : ''}`,
              rows: code ? Math.min(12, Math.max(3, Math.ceil(entry.value.split('\n').length))) : Math.min(12, Math.max(2, entry.value.split('\n').length + 1)),
              value: entry.value,
              readOnly: entry.op !== 'replace' || busy,
              disabled: busy,
              spellCheck: false,
              onChange: (event) => patch(entry.id, { value: event.target.value, op: 'replace' }),
              onFocus: () => { if (entry.op === 'accept') patch(entry.id, { op: 'replace' }); },
            }),
          entry.op === 'remove' ? null : h('input', {
            type: 'text',
            className: 'pa-input',
            value: entry.comment,
            disabled: busy,
            placeholder: entry.op === 'accept' ? '对这一段的批注（可选）' : '改写说明（可选）',
            onChange: (event) => patch(entry.id, { comment: event.target.value }),
          }))),
        h('textarea', {
          className: 'pa-textarea', rows: 2, value: overallComment, disabled: busy,
          placeholder: '总体意见（可选）',
          onChange: (event) => { setOverallComment(event.target.value); setError(''); },
        }),
        h('div', { className: 'pa-small' }, '默认同意原文；点「改写」后可直接编辑，点「删除」则从修改结果中移除。'),
        error ? h('div', { className: 'pa-error', role: 'alert' }, error) : null,
        h('div', { className: 'pa-actions' },
          h('span', { className: 'pa-small' }, code ? 'diff' : item.proposal?.format || 'markdown'),
          h('button', { type: 'button', className: 'pa-btn primary', disabled: busy, onClick: submit }, busy ? '提交中…' : '提交批改')));
    }

    function InputForm({ item, draftKey, busy, onSubmit }) {
      const [initialDraft] = useState(() => loadDraft(draftKey));
      const [text, setText] = useState(() => typeof initialDraft?.text === 'string' ? initialDraft.text : '');
      const [error, setError] = useState('');

      useEffect(() => { saveDraft(draftKey, { text }); }, [draftKey, text]);

      function submit() {
        if (!text.trim()) {
          setError('请先填写内容再提交。');
          return;
        }
        void Promise.resolve(onSubmit({ kind: 'input', text: text.trim() })).catch(() => {});
      }

      return h('div', { className: 'pa-form' },
        h('textarea', {
          className: 'pa-textarea', rows: 4, value: text, disabled: busy,
          placeholder: item.placeholder || '请写下你的补充、约束或决定…',
          onChange: (event) => { setText(event.target.value); setError(''); },
          onKeyDown: (event) => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) submit(); },
        }),
        error ? h('div', { className: 'pa-error', role: 'alert' }, error) : null,
        h('div', { className: 'pa-actions' },
          h('span', { className: 'pa-small' }, 'Ctrl/⌘ + Enter 提交'),
          h('button', { type: 'button', className: 'pa-btn primary', disabled: busy, onClick: submit }, busy ? '提交中…' : '提交补充')));
    }

    function renderAnswer(item) {
      const answer = item.answer;
      if (!answer) return item.status === 'cancelled' ? '已取消，未提交答复。' : '';
      if (answer.kind === 'cancelled') return '已取消。DeepSeek 会按合理默认继续，若仍无法推进会重新登记。';
      if (answer.kind === 'choice') {
        const labels = (answer.selected || []).map((id) => {
          const hit = (item.options || []).find((option) => option.id === id);
          return hit ? hit.label : id;
        });
        const lines = [];
        if (labels.length > 0) lines.push(`选择：${labels.join('、')}`);
        if (answer.custom) lines.push(`补充：${answer.custom}`);
        return lines.join('\n') || '已提交选择。';
      }
      if (answer.kind === 'review') {
        if (answer.decision === 'accepted') return '已接受全部原文。';
        if (answer.decision === 'rejected') return '已拒绝全部内容（所有段落均删除）。';
        const lines = [];
        for (const block of answer.blocks || []) {
          const proposalBlock = (item.proposal?.blocks || []).find((entry) => entry.id === block.id);
          const label = proposalBlock?.label || block.id;
          if (block.op === 'replace') lines.push(`【改写】${label}\n${block.value || ''}${block.comment ? `\n批注：${block.comment}` : ''}`);
          else if (block.op === 'remove') lines.push(`【删除】${label}${block.comment ? `\n批注：${block.comment}` : ''}`);
          else if (block.comment) lines.push(`【同意并批注】${label}：${block.comment}`);
        }
        if (answer.overallComment) lines.push(`【总体意见】${answer.overallComment}`);
        return lines.join('\n\n') || '已提交批改。';
      }
      if (answer.kind === 'input') return answer.text || '';
      return '';
    }

    function ItemCard({ item, sessionId, busy, onSubmit, onCancel }) {
      const [cancelArmed, setCancelArmed] = useState(false);
      const [working, setWorking] = useState(false);
      const [submitError, setSubmitError] = useState('');
      const pending = item.status === 'pending' || item.status === 'submitting';
      const locked = working || busy || item.status === 'submitting';
      const draftKey = draftKeyOf(sessionId, item.id);
      const type = TYPE_LABEL[item.kind] || item.kind;
      const answerText = pending ? '' : renderAnswer(item);
      const historyTime = item.answeredAt || item.createdAt;

      async function send(answer) {
        if (locked) return;
        setWorking(true);
        setSubmitError('');
        try {
          await onSubmit(answer);
        } catch (error) {
          setSubmitError(errorText(error));
          throw error;
        } finally {
          setWorking(false);
        }
      }

      return h('article', { className: `pa-card${item.blocking ? ' is-blocking' : ''}${pending ? '' : ' is-history'}`, 'data-item-id': item.id },
        h('div', { className: 'pa-card-head' },
          h(Chip, { tone: 'type' }, type),
          item.blocking ? h(Chip, { tone: 'block' }, '当前阻塞') : h(Chip, null, '可继续工作'),
          pending ? null : h(Chip, { tone: STATUS_TONE[item.status] || 'neutral' }, STATUS_LABEL[item.status] || item.status),
          h('span', { className: 'pa-id' }, `#${String(item.id).replace(/^pa-/, '')} · ${formatTime(pending ? item.createdAt : historyTime, !pending)}`)),
        h('h3', { className: 'pa-question' }, item.question),
        item.context ? h('p', { className: 'pa-context' }, item.context) : null,
        item.recommendation ? h('div', { className: 'pa-rec' }, h('b', null, '建议：'), item.recommendation) : null,
        item.status === 'submitting' ? h('div', { className: 'pa-small' }, '正在提交，请稍候…') : null,
        pending && item.status === 'pending' ? (
          item.kind === 'choice'
            ? h(ChoiceForm, { item, draftKey, busy: locked, onSubmit: send })
            : item.kind === 'review'
              ? h(ReviewForm, { item, draftKey, busy: locked, onSubmit: send })
              : h(InputForm, { item, draftKey, busy: locked, onSubmit: send })
        ) : null,
        submitError ? h('div', { className: 'pa-error', role: 'alert' }, submitError) : null,
        pending && item.status === 'pending' ? h('div', { className: 'pa-actions' },
          h('div', { className: 'pa-actions-right' },
            cancelArmed ? h(React.Fragment, null,
              h('span', { className: 'pa-small' }, '确认取消并通知 DeepSeek？'),
              h('button', { type: 'button', className: 'pa-btn danger small', disabled: locked, onClick: () => { setCancelArmed(false); void send({ kind: 'cancelled' }).catch(() => {}); } }, '确认取消'),
              h('button', { type: 'button', className: 'pa-btn ghost small', disabled: locked, onClick: () => setCancelArmed(false) }, '再想想'))
            : h('button', { type: 'button', className: 'pa-btn ghost small', disabled: locked, onClick: () => setCancelArmed(true), title: '取消后 DeepSeek 会收到通知，并可自行按默认继续或重新询问' }, '不需要这项…'))) : null,
        !pending && answerText ? h('pre', { className: 'pa-answer' }, answerText) : null);
    }

    const NUMBER_SETTING_FIELDS = [
      { key: 'everyTurns', label: '每 N 个用户轮次', fallback: 5, toggle: true },
      { key: 'everySteps', label: '每 N 个模型步骤', fallback: 8, toggle: true },
      { key: 'everyTools', label: '每 N 次工具调用', fallback: 20, toggle: true },
      { key: 'todoEvery', label: '每完成 N 项待办', fallback: 2, toggle: true },
      { key: 'goalEvery', label: '每推进 N 个 goal 轮次', fallback: 1, toggle: true },
      { key: 'silentSeconds', label: '无进展触发提醒时间（秒）', fallback: 180, toggle: true },
      { key: 'hardSeconds', label: '无进展强制唤醒时间（秒）', fallback: 480, min: 0 },
      { key: 'minIntervalSeconds', label: '最小汇报间隔（秒）', fallback: 30, min: 0, max: 3600 },
      { key: 'maxPending', label: '最多同时待处理（项）', fallback: 5, min: 1, max: 20 },
    ];

    function SettingsForm({ settings, onSave, onClose }) {
      const [draft, setDraft] = useState(() => {
        const next = {};
        for (const field of NUMBER_SETTING_FIELDS) {
          const value = Number(settings?.[field.key] ?? 0);
          next[field.key] = String(Number.isFinite(value) ? value : 0);
          if (field.toggle) next[`${field.key}On`] = value > 0;
        }
        next.workflowOn = settings?.workflowOn !== false;
        next.autoRecover = settings?.autoRecover === true;
        next.autoOpen = settings?.autoOpen !== false;
        next.guardReport = settings?.guardReport !== false;
        return next;
      });
      const [busy, setBusy] = useState(false);
      const [error, setError] = useState('');

      async function save() {
        const payload = {};
        for (const field of NUMBER_SETTING_FIELDS) {
          const raw = Number(draft[field.key]);
          if (field.toggle) {
            const on = Boolean(draft[`${field.key}On`]);
            payload[field.key] = on ? (Number.isFinite(raw) && raw > 0 ? Math.round(raw) : field.fallback) : 0;
          } else {
            payload[field.key] = Number.isFinite(raw) ? Math.round(raw) : field.fallback;
          }
        }
        payload.workflowOn = Boolean(draft.workflowOn);
        payload.autoRecover = Boolean(draft.autoRecover);
        payload.autoOpen = Boolean(draft.autoOpen);
        payload.guardReport = Boolean(draft.guardReport);
        setBusy(true);
        setError('');
        try {
          await onSave(payload);
          if (onClose) onClose();
        } catch (saveError) {
          setError(errorText(saveError));
        } finally {
          setBusy(false);
        }
      }

      function num(key, event) {
        setDraft((current) => ({ ...current, [key]: event.target.value }));
      }
      function bool(key, event) {
        setDraft((current) => ({ ...current, [key]: event.target.checked }));
      }
      function toggleNumber(field, event) {
        const on = event.target.checked;
        setDraft((current) => {
          const next = { ...current, [`${field.key}On`]: on };
          if (on && !(Number(current[field.key]) > 0)) next[field.key] = String(field.fallback);
          return next;
        });
      }

      return h('div', { className: 'pa-settings' },
        h('div', { className: 'pa-settings-title' }, '汇报与待参与设置'),
        h('div', { className: 'pa-settings-grid' },
          NUMBER_SETTING_FIELDS.map((field) => {
            const enabled = !field.toggle || Boolean(draft[`${field.key}On`]);
            return h('div', { key: field.key, className: `pa-field${field.toggle ? (enabled ? ' is-on' : ' is-off') : ' is-fixed'}` },
              field.toggle
                ? h('label', { className: 'pa-field-head', title: '点击开启或关闭此项', style: { cursor: 'pointer' } },
                  h('input', {
                    className: 'pa-switch', type: 'checkbox', role: 'switch', checked: enabled, disabled: busy,
                    'aria-label': `启用：${field.label}`,
                    onChange: (event) => toggleNumber(field, event),
                  }),
                  h('span', { className: 'pa-field-name' }, field.label))
                : h('div', { className: 'pa-field-head' }, h('span', { className: 'pa-field-name' }, field.label)),
              h('input', {
                className: 'pa-input', type: 'number', min: field.min ?? (field.toggle ? 1 : 0), max: field.max, step: 1,
                value: draft[field.key], disabled: busy || !enabled,
                'aria-label': `${field.label}数值`,
                onChange: (event) => num(field.key, event),
              }));
          })),
        h('div', { className: 'pa-settings-checks' },
          h('div', { className: 'pa-field-name' }, '行为开关'),
          h('label', { className: 'pa-check' }, h('input', { className: 'pa-switch', type: 'checkbox', role: 'switch', checked: draft.workflowOn, disabled: busy, onChange: (event) => bool('workflowOn', event) }), h('span', null, 'workflow 切换阶段时汇报')),
          h('label', { className: 'pa-check' }, h('input', { className: 'pa-switch', type: 'checkbox', role: 'switch', checked: draft.guardReport, disabled: busy, onChange: (event) => bool('guardReport', event) }), h('span', null, '汇报守门：未先输出可见汇报就调用工具时，拦截一次普通工具调用并提醒先汇报')),
          h('label', { className: 'pa-check' }, h('input', { className: 'pa-switch', type: 'checkbox', role: 'switch', checked: draft.autoRecover, disabled: busy, onChange: (event) => bool('autoRecover', event) }), h('span', null, '长时间无进展时自动中止当前步骤并唤醒（可能中止正在执行的工具）')),
          h('label', { className: 'pa-check' }, h('input', { className: 'pa-switch', type: 'checkbox', role: 'switch', checked: draft.autoOpen, disabled: busy, onChange: (event) => bool('autoOpen', event) }), h('span', null, '出现新的阻塞项时自动展开右侧栏'))),
        h('div', { className: 'pa-settings-notes' },
          h('div', null, '“汇报守门”只在模型收到进度通知后的新回复里检查：若它尚未向用户输出可见正文（至少 8 个非空白字符）就先调用普通工具，会拦截这一次调用并提示先汇报；原生提问和待参与登记不受影响，且不会连续拦截。'),
          h('div', null, '“无进展触发提醒时间”到了后，先提醒模型简短汇报在等什么、卡在哪里，不会中止任务。'),
          h('div', null, '“无进展强制唤醒时间”到了后，会判定可能卡住并发出卡住提醒；只有在下方开启“长时间无进展时自动中止当前步骤并唤醒”时，才会随后尝试中止当前步骤并唤醒模型继续，默认只提醒、不中止。'),
          h('div', null, '两项都从上次有新进展开始计时；等待你回答或审批时不算，自动唤醒每个用户轮次最多 1 次。一般建议把触发提醒时间设得比强制唤醒时间短。')),
        error ? h('div', { className: 'pa-error', role: 'alert' }, error) : null,
        h('div', { className: 'pa-settings-foot' },
          h('span', { className: 'pa-small' }, '设置保存在本机'),
          h('div', { className: 'pa-actions-right' },
            onClose ? h('button', { type: 'button', className: 'pa-btn ghost small', disabled: busy, onClick: onClose }, '取消') : null,
            h('button', { type: 'button', className: 'pa-btn primary small', disabled: busy, onClick: () => { void save(); } }, busy ? '保存中…' : '保存设置'))));
    }

    function ParticipationPanel(props) {
      const sessionId = typeof props.sessionId === 'string' ? props.sessionId : '';
      const snapshot = useSession(sessionId);
      const [showSettings, setShowSettings] = useState(false);
      const data = snapshot.data;
      const items = useMemo(() => Array.isArray(data?.items) ? data.items : [], [data]);
      const pending = useMemo(() => items
        .filter((item) => item && (item.status === 'pending' || item.status === 'submitting'))
        .sort((a, b) => Number(b.blocking === true) - Number(a.blocking === true) || (a.createdAt || 0) - (b.createdAt || 0)), [items]);
      const history = useMemo(() => items
        .filter((item) => item && (item.status === 'answered' || item.status === 'cancelled'))
        .sort((a, b) => (b.answeredAt || b.createdAt || 0) - (a.answeredAt || a.createdAt || 0)), [items]);
      const blockingCount = pending.filter((item) => item.blocking === true).length;

      async function saveSettings(next) {
        await api('settings', { settings: next });
        await refreshSession(sessionId);
      }

      function submitCard(item, answer) {
        return api('answer', { sessionId, itemId: item.id, answer }).then((value) => {
          clearDraft(draftKeyOf(sessionId, item.id));
          applyServerValue(sessionId, value);
        }).catch((error) => {
          throw new Error(errorText(error));
        });
      }

      if (!sessionId) {
        return h('div', { className: 'pa-root pa-scroll' }, h('div', { className: 'pa-empty' }, h('div', { className: 'pa-empty-title' }, '没有选中的会话')));
      }
      if (!data && snapshot.loading) {
        return h('div', { className: 'pa-root' },
          h('div', { className: 'pa-header' }, h('div', { className: 'pa-head-main' }, h('span', { className: 'pa-title' }, TAB_LABEL))),
          h('div', { className: 'pa-scroll' }, h('div', { className: 'pa-empty' }, h('div', { className: 'pa-empty-desc' }, '正在读取待参与清单…'))));
      }
      if (!data && snapshot.error) {
        return h('div', { className: 'pa-root' },
          h('div', { className: 'pa-header' }, h('div', { className: 'pa-head-main' }, h('span', { className: 'pa-title' }, TAB_LABEL))),
          h('div', { className: 'pa-scroll' },
            h('div', { className: 'pa-banner error', role: 'alert' }, snapshot.error,
              h('button', { type: 'button', className: 'pa-link', onClick: () => { void refreshSession(sessionId); } }, '重试'))));
      }

      return h('div', { className: 'pa-root' },
        h('div', { className: 'pa-header' },
          h('div', { className: 'pa-head-main' },
            h('span', { className: 'pa-title' }, TAB_LABEL),
            pending.length > 0 ? h('span', { className: 'pa-count' }, `${pending.length} 项待处理`) : null),
          h('div', { className: 'pa-head-actions' },
            h('button', { type: 'button', className: 'pa-icon-btn', title: '刷新清单', onClick: () => { void refreshSession(sessionId); } }, '刷新'),
            h('button', {
              type: 'button', className: 'pa-icon-btn', 'aria-pressed': showSettings,
              title: '汇报与待参与设置', onClick: () => setShowSettings((value) => !value),
            }, showSettings ? '收起设置' : '设置'))),
        h('div', { className: 'pa-scroll' },
          snapshot.error ? h('div', { className: 'pa-banner error', role: 'alert' },
            `刷新失败：${snapshot.error}`,
            h('button', { type: 'button', className: 'pa-link', onClick: () => { void refreshSession(sessionId); } }, '重试')) : null,
          showSettings ? h(SettingsForm, {
            settings: data?.settings || {},
            onSave: saveSettings,
            onClose: () => setShowSettings(false),
          }) : null,
          pending.length > 0 ? h('div', { className: `pa-banner${blockingCount > 0 ? ' block' : ''}` },
            blockingCount > 0
              ? `有 ${blockingCount} 项正在阻塞后续工作。提交后 DeepSeek 会收到答复并继续；删掉右侧栏不会取消这些事项。`
              : '这些事项不阻塞当前工作；DeepSeek 可以继续，你的答复会在合适的步骤送达。') : null,
          pending.length === 0
            ? h('div', { className: 'pa-empty' },
              h('div', { className: 'pa-empty-mark' }, '✓'),
              h('div', { className: 'pa-empty-title' }, '暂时没有需要你参与的事项'),
              h('div', { className: 'pa-empty-desc' }, 'DeepSeek 遇到必须由你决定、批改或补充的事情时，会放到这里。日常工作汇报仍直接出现在对话里。'))
            : pending.map((item) => h(ItemCard, {
              key: item.id,
              item,
              sessionId,
              busy: false,
              onSubmit: (answer) => submitCard(item, answer),
              onCancel: () => submitCard(item, { kind: 'cancelled' }),
            })),
          history.length > 0 ? h('details', { className: 'pa-history' },
            h('summary', null, `已处理 ${history.length} 项`),
            h('div', { className: 'pa-history-list' },
              history.map((item) => h(ItemCard, {
                key: item.id,
                item,
                sessionId,
                busy: true,
                onSubmit: () => Promise.resolve(),
                onCancel: () => Promise.resolve(),
              })))) : null));
    }

    function ParticipationTitle(props) {
      const sessionId = typeof props.sessionId === 'string' ? props.sessionId : '';
      const snapshot = useSession(sessionId);
      const items = snapshot.data && Array.isArray(snapshot.data.items) ? snapshot.data.items : [];
      const pending = items.filter((item) => item && (item.status === 'pending' || item.status === 'submitting'));
      const blocking = pending.some((item) => item.blocking === true);
      return h('span', { className: 'pa-tab-title' },
        h('span', null, TAB_LABEL),
        pending.length > 0 ? h('span', { className: `pa-tab-badge${blocking ? ' is-blocking' : ''}` }, String(pending.length)) : null);
    }

    function installStyles() {
      if (typeof document === 'undefined') return () => {};
      let element = document.getElementById('dsh-progress-assistant-styles');
      if (!element) {
        element = document.createElement('style');
        element.id = 'dsh-progress-assistant-styles';
        element.textContent = STYLES;
        document.head.appendChild(element);
      }
      return () => { if (element && element.parentNode) element.remove(); };
    }

    return {
      name: 'dsh-progress-assistant-client',
      apply(ctx) {
        // DSH 的客户端服务只能通过注入访问；等右侧栏服务就绪后再注册，
        // 避免未注入时抛出 "cannot get property ... without inject" 拖垮客户端启动。
        ctx.inject(['sidebarRightTabs', 'sidebarRight', 'slots'], (ctx) => {
          ctx.effect(() => installStyles(), 'progress-assistant: styles');
          ctx.effect(() => ctx.sidebarRightTabs.register({
            id: TAB_ID,
            kind: TAB_KIND,
            title: () => TAB_LABEL,
            guide: [{
              id: 'progress-assistant-participation',
              order: 80,
              title: () => TAB_LABEL,
              description: () => '查看 DeepSeek 的过程汇报，以及等待你决定、批改或补充的事项',
            }],
          }), 'progress-assistant: tab type');
          ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
            name: 'sidebar.right.pane.tab',
            key: TAB_ID,
            inject: (sessionId) => ({ sessionId }),
          }, ParticipationPanel)), 'progress-assistant: pane body');
          ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register({
            name: 'sidebar.right.pane.tab.title',
            key: TAB_ID,
            inject: (sessionId) => ({ sessionId }),
          }, ParticipationTitle)), 'progress-assistant: pane title');
          ctx.effect(() => {
            let stopSession = null;
            let current = undefined;
            const switchSession = (sessionId) => {
              if (stopSession) { stopSession(); stopSession = null; }
              current = typeof sessionId === 'string' ? sessionId : undefined;
              if (!current) return;
              stopSession = subscribeSession(current, () => {
                maybeAutoOpen(ctx, current, getSessionSnapshot(current).data);
              });
              maybeAutoOpen(ctx, current, getSessionSnapshot(current).data);
            };
            const sync = () => switchSession(ctx.sidebarRight.mounted.getSnapshot());
            const off = ctx.sidebarRight.mounted.subscribe(sync);
            sync();
            return () => {
              off();
              if (stopSession) stopSession();
              stopSession = null;
            };
          }, 'progress-assistant: auto-open watcher');
        });
      },
    };
  },
});
