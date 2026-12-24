import { createStore } from './lib/store.js';
import { createEngine } from './lib/engine.js';
import { createParticipation } from './lib/participation.js';
import { PLUGIN_NAME } from './lib/util.js';

export const name = PLUGIN_NAME;
export const inject = ['tools', 'webServer', 'agents'];

export function apply(ctx) {
  const store = createStore(ctx);
  createEngine(ctx, store);
  createParticipation(ctx, store);
  ctx.effect(() => () => store.flush(), 'progress-assistant: flush state');
}
