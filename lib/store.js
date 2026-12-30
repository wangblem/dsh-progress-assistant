import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { logWarn } from './util.js';

export const DEFAULT_SETTINGS = Object.freeze({
  everyTurns: 0,
  everySteps: 8,
  everyTools: 20,
  todoEvery: 2,
  goalEvery: 0,
  workflowOn: true,
  silentSeconds: 180,
  hardSeconds: 480,
  autoRecover: false,
  minIntervalSeconds: 30,
  autoOpen: true,
  maxPending: 5,
  guardReport: true,
});

export const SETTING_LIMITS = Object.freeze({
  everyTurns: [0, 9999],
  everySteps: [0, 9999],
  everyTools: [0, 9999],
  todoEvery: [0, 9999],
  goalEvery: [0, 9999],
  silentSeconds: [0, 86400],
  hardSeconds: [0, 86400],
  minIntervalSeconds: [0, 3600],
  maxPending: [1, 20],
});

const BOOLEAN_KEYS = ['workflowOn', 'autoRecover', 'autoOpen', 'guardReport'];
const MAX_ITEMS_PER_SESSION = 60;

function clampInteger(value, min, max, fallback) {
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

export function sanitizeSettings(input, base = DEFAULT_SETTINGS) {
  const source = input && typeof input === 'object' ? input : {};
  const result = { ...base };
  for (const [key, [min, max]] of Object.entries(SETTING_LIMITS)) {
    if (source[key] !== undefined) {
      result[key] = clampInteger(source[key], min, max, base[key]);
    }
  }
  for (const key of BOOLEAN_KEYS) {
    if (typeof source[key] === 'boolean') result[key] = source[key];
  }
  return result;
}

function stateFile() {
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
  return path.join(home, 'state', 'dsh-progress-assistant', 'state.json');
}

function loadState(ctx, file) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    const settings = sanitizeSettings(parsed?.settings);
    const sessions = {};
    if (parsed?.sessions && typeof parsed.sessions === 'object') {
      for (const [sessionId, session] of Object.entries(parsed.sessions)) {
        if (!session || !Array.isArray(session.items)) continue;
        sessions[sessionId] = {
          items: session.items.filter((item) => item && typeof item.id === 'string'
            && typeof item.question === 'string'
            && ['choice', 'review', 'input'].includes(item.kind)
            && ['pending', 'submitting', 'answered', 'cancelled'].includes(item.status)),
        };
        for (const item of sessions[sessionId].items) {
          if (item.status === 'submitting') item.status = 'pending';
        }
      }
    }
    return { version: 1, settings, sessions };
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      try {
        if (fs.existsSync(file)) fs.renameSync(file, `${file}.corrupt-${Date.now()}`);
      } catch {
        // A corrupt file must not stop the plugin from loading.
      }
      logWarn(ctx, 'dsh-progress-assistant: state file was unreadable; starting fresh', error);
    }
    return { version: 1, settings: { ...DEFAULT_SETTINGS }, sessions: {} };
  }
}

export function createStore(ctx) {
  const file = stateFile();
  let data = loadState(ctx, file);
  let timer = null;

  function flush() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const temporary = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(temporary, JSON.stringify(data));
      try {
        fs.renameSync(temporary, file);
      } catch {
        fs.writeFileSync(file, JSON.stringify(data));
        try { fs.unlinkSync(temporary); } catch { /* ignore */ }
      }
    } catch (error) {
      logWarn(ctx, 'dsh-progress-assistant: failed to persist state', error);
    }
  }

  function scheduleSave() {
    if (timer) return;
    timer = setTimeout(flush, 200);
    timer.unref?.();
  }

  function getSettings() {
    return { ...data.settings };
  }

  function updateSettings(patch) {
    data.settings = sanitizeSettings(patch, data.settings);
    scheduleSave();
    return getSettings();
  }

  function getItems(sessionId) {
    const session = data.sessions[sessionId];
    return session ? session.items : [];
  }

  function trimSession(session) {
    while (session.items.length > MAX_ITEMS_PER_SESSION) {
      let lastHistory = -1;
      for (let index = session.items.length - 1; index >= 0; index -= 1) {
        const status = session.items[index].status;
        if (status === 'answered' || status === 'cancelled') {
          lastHistory = index;
          break;
        }
      }
      if (lastHistory < 0) break;
      session.items.splice(lastHistory, 1);
    }
  }

  function addItem(sessionId, item) {
    if (!data.sessions[sessionId]) data.sessions[sessionId] = { items: [] };
    const session = data.sessions[sessionId];
    session.items.unshift(item);
    trimSession(session);
    scheduleSave();
    return item;
  }

  function markItem(sessionId, itemId, status, extra = {}) {
    const item = getItems(sessionId).find((entry) => entry.id === itemId);
    if (!item) return null;
    item.status = status;
    Object.assign(item, extra);
    scheduleSave();
    return item;
  }

  return {
    file,
    flush,
    getSettings,
    updateSettings,
    getItems,
    addItem,
    markItem,
  };
}
