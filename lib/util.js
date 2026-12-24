import { randomUUID } from 'node:crypto';

export const PLUGIN_NAME = 'dsh-progress-assistant';
export const TAB_KIND = 'progress-assistant';
export const SESSION_SOURCE = 'progress-assistant';
export const API_PREFIX = '/progress-assistant/api';

export function isTopLevelAgent(agent) {
  const header = agent?.session?.header;
  if (!header) return true;
  if (header.origin === 'subagent') return false;
  if ((header.delegationDepth ?? 0) > 0) return false;
  return true;
}

export function makeNotice(text, summary) {
  return {
    id: randomUUID(),
    role: 'user',
    content: [{ type: 'text', text }],
    source: {
      kind: SESSION_SOURCE,
      form: 'notice',
      summary: String(summary || text).replace(/\s+/g, ' ').slice(0, 120),
    },
  };
}

export function logWarn(ctx, message, detail) {
  try {
    const logger = ctx?.logger;
    if (typeof logger?.warn === 'function') {
      logger.warn(message, detail);
      return;
    }
    if (typeof logger === 'function') {
      const scoped = logger(PLUGIN_NAME);
      if (typeof scoped?.warn === 'function') scoped.warn(message, detail);
    }
  } catch {
    // Logging must never be able to take down the Host.
  }
}

export function shortText(value, max) {
  if (typeof value !== 'string') return '';
  const text = value.trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

export function rawText(value, max) {
  if (typeof value !== 'string') return '';
  return value.length > max ? value.slice(0, max) : value;
}
