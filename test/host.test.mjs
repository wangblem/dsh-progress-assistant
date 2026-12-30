import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const importLib = (name) => import(pathToFileURL(path.join(root, 'lib', name)).href);
const { createStore } = await importLib('store.js');
const { createEngine, progressNotice, silenceNotice, hardNotice, recoverNotice } = await importLib('engine.js');
const { createParticipation, normalizeCreate, normalizeAnswer } = await importLib('participation.js');

process.env.DSH_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-progress-assistant-check-'));
const hooks = new Map();
const tools = [];
const routes = [];
const disposers = [];
const warnings = [];
const agents = new Map();
const ctx = {
  effect(fn) { const dispose = fn(); if (typeof dispose === 'function') disposers.push(dispose); },
  on(name, fn) { if (!hooks.has(name)) hooks.set(name, []); hooks.get(name).push(fn); },
  tools: { register(tool) { tools.push(tool); return () => {}; } },
  webServer: { register(route) { routes.push(route); return () => {}; } },
  agents: { get(id) { return agents.get(id); } },
  logger: { warn(...args) { warnings.push(args); } },
};

function makeAgent(id, status = 'running') {
  const agent = {
    id, status,
    session: { header: { origin: 'main', delegationDepth: 0 } },
    steers: [], follows: [], cancels: [],
    steer(message) { this.steers.push(message); return Promise.resolve(); },
    followup(message) { this.follows.push(message); return Promise.resolve(); },
    cancel(cause) { this.cancels.push(cause); return Promise.resolve(); },
  };
  agents.set(id, agent);
  return agent;
}

function text(message) {
  return message?.content?.map((part) => part.text || '').join('') || '';
}

function nextFor(value) {
  return async () => value;
}

const store = createStore(ctx);
assert.equal(store.getSettings().everySteps, 8);
assert.equal(store.getSettings().autoRecover, false);
assert.equal(store.getSettings().guardReport, true);
const engine = createEngine(ctx, store);
createParticipation(ctx, store);
assert.ok(tools.some((tool) => tool.name === 'request_participation'));
assert.equal(routes[0].kind, 'prefix');

// 进度脉搏：第 8 个模型步骤汇报一次
const progressAgent = makeAgent('progress-1');
const preStep = hooks.get('agent/pre-step')[0];
let lastPre;
for (let index = 0; index < 8; index += 1) {
  lastPre = await preStep({ agent: progressAgent, turn: 1, messages: [] }, nextFor({ kind: 'enter', messages: [] }));
}
assert.equal(lastPre.kind, 'enter');
assert.equal(lastPre.messages.length, 1);
assert.match(text(lastPre.messages[0]), /\[进度脉搏\] 触发：已进行 8 个模型步骤/);
assert.equal(lastPre.messages[0].source.summary, '进度脉搏（强制汇报）：已进行 8 个模型步骤');
assert.match(text(lastPre.messages[0]), /你必须在下一次回复的开头、调用任何工具之前，先用 2–3 句中文向用户做一次进度汇报/);
const ninth = await preStep({ agent: progressAgent, turn: 1, messages: [] }, nextFor({ kind: 'enter', messages: [] }));
assert.equal(ninth.messages?.length ?? 0, 0, '冷却期间不重复提醒');

// 四条进度脉搏都带同一段强制指令，避免只改阈值提醒而遗漏静默/卡住/恢复路径
const noticeSamples = [
  progressNotice(['已进行 8 个模型步骤']),
  silenceNotice({ silentSeconds: 180 }),
  hardNotice({ hardSeconds: 480 }, true),
  hardNotice({ hardSeconds: 480 }, false),
  recoverNotice({ hardSeconds: 480 }),
];
for (const notice of noticeSamples) {
  const body = text(notice);
  assert.equal(notice.role, 'user');
  assert.match(notice.source.summary, /^进度脉搏（强制汇报）：/);
  assert.match(body, /【必须执行 · 硬性要求】这是系统强制指令，不是可选提醒/);
  assert.match(body, /汇报必须作为用户可见的正文输出，内容基于事实、不得编造/);
  assert.match(body, /不得省略、不得延后、不得只在思考中提及，也不得以“收到”“继续”等空话代替。先汇报，后行动。/);
}
assert.match(text(progressNotice(['已进行 8 个模型步骤'])), /确实没有新变化，就用一句说明当前状态，不得以此为由跳过汇报/);

// 工具调用：第 20 个顶层工具后生成附加上下文
store.updateSettings({ everySteps: 0, everyTools: 20, todoEvery: 0, minIntervalSeconds: 0 });
const toolAgent = makeAgent('progress-2');
const postExecute = hooks.get('tools/post-execute')[0];
let lastTool;
for (let index = 0; index < 20; index += 1) {
  lastTool = await postExecute(
    { agent: toolAgent, name: 'read', callId: `c${index}`, arguments: '{}' },
    { isError: false },
    nextFor({ kind: 'accept' }),
  );
}
assert.equal(lastTool.additionalContexts?.length, 1);
assert.match(text(lastTool.additionalContexts[0]), /已调用工具 20 次/);

// 等待用户输入期间不按卡住处理，也不插入进度提醒
const waitingAgent = makeAgent('progress-3');
const preExecute = hooks.get('tools/pre-execute')[0];
await preExecute({ agent: waitingAgent, name: 'ask_user_question', callId: 'q1' }, nextFor({ kind: 'ask' }));
for (let index = 0; index < 20; index += 1) {
  const result = await postExecute(
    { agent: waitingAgent, name: 'read', callId: `w${index}`, arguments: '{}' },
    { isError: false },
    nextFor({ kind: 'accept' }),
  );
  assert.equal(result.additionalContexts?.length ?? 0, 0);
}
assert.equal(await preExecute({ agent: waitingAgent, name: 'read', callId: 'w-after' }, nextFor({ kind: 'accept' })).then((v) => v.kind), 'accept');

// 静默提醒与一次自动恢复（时间通过 Date.now 注入，不实际等待）
const realNow = Date.now;
let fakeNow = realNow();
Date.now = () => fakeNow;
try {
  for (const [id, agent] of [['progress-1', progressAgent], ['progress-2', toolAgent], ['progress-3', waitingAgent]]) {
    agent.status = 'idle';
    const state = engine.getStateForTests(id);
    if (state) {
      state.running = false;
      state.pendingReport = null;
    }
  }
  store.updateSettings({
    everySteps: 0, everyTools: 0, everyTurns: 0, todoEvery: 0, goalEvery: 0, workflowOn: false,
    silentSeconds: 1, hardSeconds: 2, autoRecover: false, minIntervalSeconds: 0, guardReport: true,
  });
  const watchdogAgent = makeAgent('progress-4');
  const preStepForWatch = hooks.get('agent/pre-step')[0];
  fakeNow += 1000;
  await preStepForWatch({ agent: watchdogAgent, turn: 1, messages: [] }, nextFor({ kind: 'enter', messages: [] }));
  await engine.tick();
  assert.equal(watchdogAgent.steers.length, 0, '刚有活动时不提醒');
  fakeNow += 1100;
  await engine.tick();
  assert.equal(watchdogAgent.steers.length, 1, '静默时间到后发送软提醒');
  assert.match(text(watchdogAgent.steers[0]), /已经约 1 秒没有新的可见进展/);
  assert.match(text(watchdogAgent.steers[0]), /【必须执行 · 硬性要求】/);
  fakeNow += 1100;
  await engine.tick();
  assert.equal(watchdogAgent.steers.length, 2, '卡住时间到后发送硬提醒');
  assert.match(text(watchdogAgent.steers[1]), /任务可能卡住了/);
  assert.match(text(watchdogAgent.steers[1]), /如果仍然无法推进，必须说明阻塞原因/);
  assert.equal(watchdogAgent.cancels.length, 0, 'autoRecover 关闭时只提醒不中止');

  watchdogAgent.status = 'idle';
  const watchdogState = engine.getStateForTests('progress-4');
  if (watchdogState) {
    watchdogState.running = false;
    watchdogState.pendingReport = null;
  }
  store.updateSettings({ autoRecover: true });
  const autoAgent = makeAgent('progress-5');
  const autoStart = fakeNow + 1000;
  fakeNow = autoStart;
  await preStepForWatch({
    agent: autoAgent, turn: 1, messages: [{ role: 'user', source: { kind: 'user' } }],
  }, nextFor({ kind: 'enter', messages: [] }));
  fakeNow = autoStart + 1100;
  await engine.tick();
  assert.equal(autoAgent.steers.length, 1, '恢复前先发静默提醒');
  assert.match(text(autoAgent.steers[0]), /已经约 1 秒没有新的可见进展/);
  fakeNow = autoStart + 2300;
  await engine.tick();
  assert.equal(autoAgent.steers.length, 2, '超过硬阈值发送卡住提醒');
  assert.match(text(autoAgent.steers[1]), /系统将尝试中止当前卡住的步骤并唤醒你继续/);
  assert.equal(autoAgent.cancels.length, 0, '冷却时间未到不立即取消');
  fakeNow = autoStart + 4000;
  await engine.tick();
  assert.equal(autoAgent.cancels.length, 1, '冷却后可自动取消当前步骤');
  assert.equal(autoAgent.follows.length, 1, '取消后发送恢复通知');
  assert.match(text(autoAgent.follows[0]), /已被系统中止/);
  assert.match(text(autoAgent.follows[0]), /【必须执行 · 硬性要求】/);
  assert.equal(engine.getStateForTests('progress-5').recoveries, 1);
  fakeNow = autoStart + 6100;
  await engine.tick();
  fakeNow = autoStart + 7800;
  await engine.tick();
  assert.equal(autoAgent.cancels.length, 1, '每个用户轮次最多恢复一次');
} finally {
  Date.now = realNow;
}

// 汇报守门：通知后没有可见汇报就调用普通工具时，只拦截一次
store.updateSettings({
  everySteps: 1, everyTools: 0, todoEvery: 0, silentSeconds: 0, hardSeconds: 0,
  autoRecover: false, minIntervalSeconds: 0, guardReport: true,
});
const streamHooks = hooks.get('agent/assistant-stream') || [];
assert.equal(streamHooks.length, 1, 'assistant stream listener registered');
const stream = (agent, frame) => {
  for (const handler of streamHooks) handler({ agent, frame });
};
const startFrame = (attemptId) => ({ type: 'start', attemptId, revision: 0, turn: 1, step: 1 });
const textChunk = (attemptId, chunkText) => ({
  type: 'chunk', attemptId, revision: 0, index: 0, time: 0,
  chunk: { type: 'text-delta', index: 0, text: chunkText },
});
const reasoningChunk = (attemptId, chunkText) => ({
  type: 'chunk', attemptId, revision: 0, index: 0, time: 0,
  chunk: { type: 'reasoning-delta', index: 0, text: chunkText },
});
const endFrame = (attemptId) => ({
  type: 'end', attemptId, revision: 0, index: 0,
  outcome: { kind: 'committed', eventType: 'assistant/message', seq: 1 },
});
const allowNext = nextFor({ kind: 'allow' });
const enterNext = nextFor({ kind: 'enter', messages: [] });

let guardAgent = makeAgent('guard-1');
let guardPre = await preStep({ agent: guardAgent, turn: 1, messages: [] }, enterNext);
assert.equal(guardPre.messages.length, 1, '守门测试的通知已注入');
stream(guardAgent, startFrame('a1'));
let guardDecision = await preExecute({ agent: guardAgent, name: 'read', callId: 'g1', arguments: '{}' }, allowNext);
assert.equal(guardDecision.kind, 'deny');
assert.match(guardDecision.reason, /先汇报，后行动/);
guardDecision = await preExecute({ agent: guardAgent, name: 'read', callId: 'g2', arguments: '{}' }, allowNext);
assert.equal(guardDecision.kind, 'allow', '每次通知最多拦截一次');

guardAgent = makeAgent('guard-2');
guardPre = await preStep({ agent: guardAgent, turn: 1, messages: [] }, enterNext);
assert.equal(guardPre.messages.length, 1);
stream(guardAgent, startFrame('a2'));
stream(guardAgent, reasoningChunk('a2', '这是很长的推理内容，但只出现在思考里，不能算作对用户的可见汇报'));
guardDecision = await preExecute({ agent: guardAgent, name: 'read', callId: 'g3', arguments: '{}' }, allowNext);
assert.equal(guardDecision.kind, 'deny', '推理内容不算可见汇报');

guardAgent = makeAgent('guard-3');
guardPre = await preStep({ agent: guardAgent, turn: 1, messages: [] }, enterNext);
assert.equal(guardPre.messages.length, 1);
stream(guardAgent, startFrame('a3'));
stream(guardAgent, textChunk('a3', '正在检查两个插件的差异。'));
guardDecision = await preExecute({ agent: guardAgent, name: 'read', callId: 'g4', arguments: '{}' }, allowNext);
assert.equal(guardDecision.kind, 'allow', '先输出可见汇报后允许工具');

guardAgent = makeAgent('guard-4');
guardPre = await preStep({ agent: guardAgent, turn: 1, messages: [] }, enterNext);
assert.equal(guardPre.messages.length, 1);
stream(guardAgent, startFrame('a4'));
stream(guardAgent, textChunk('a4', '收到'));
stream(guardAgent, endFrame('a4'));
guardDecision = await preExecute({ agent: guardAgent, name: 'read', callId: 'g5', arguments: '{}' }, allowNext);
assert.equal(guardDecision.kind, 'deny', '“收到”这类空话不算汇报');

guardAgent = makeAgent('guard-5');
guardPre = await preStep({ agent: guardAgent, turn: 1, messages: [] }, enterNext);
assert.equal(guardPre.messages.length, 1);
stream(guardAgent, startFrame('a5'));
assert.equal((await preExecute({ agent: guardAgent, name: 'ask_user_question', callId: 'g6' }, allowNext)).kind, 'allow');
assert.equal((await preExecute({ agent: guardAgent, name: 'request_participation', callId: 'g6b' }, allowNext)).kind, 'allow');
assert.equal((await preExecute({ agent: guardAgent, name: 'read', callId: 'g6c', parent: { token: 'nested' }, arguments: '{}' }, allowNext)).kind, 'allow');
guardDecision = await preExecute({ agent: guardAgent, name: 'read', callId: 'g6d', arguments: '{}' }, allowNext);
assert.equal(guardDecision.kind, 'deny', '豁免工具与嵌套调用不消耗拦截机会');

store.updateSettings({ guardReport: false });
guardAgent = makeAgent('guard-6');
guardPre = await preStep({ agent: guardAgent, turn: 1, messages: [] }, enterNext);
assert.equal(guardPre.messages.length, 1);
stream(guardAgent, startFrame('a6'));
guardDecision = await preExecute({ agent: guardAgent, name: 'read', callId: 'g7', arguments: '{}' }, allowNext);
assert.equal(guardDecision.kind, 'allow', '关闭 guardReport 后不拦截');
store.updateSettings({ guardReport: true });

// 待参与协议：选择式、批改式和 API 提交
const paAgent = makeAgent('session-1', 'idle');
const tool = tools.find((entry) => entry.name === 'request_participation');
const created = await tool.execute({
  kind: 'choice',
  question: '先做哪条路线？',
  context: '两条路线各有取舍。',
  blocking: true,
  recommendation: '先做轻量版',
  options: [
    { id: 'a', label: 'A 轻量版', description: '更快交付', recommended: true },
    { id: 'b', label: 'B 完整版' },
  ],
}, { agent: paAgent });
assert.equal(created.status, 'pending');
const itemId = created.itemId;
assert.match(created.message, /阻塞项/);
assert.equal((await tool.execute({
  kind: 'choice', question: '先做哪条路线？', blocking: true,
  options: ['A', 'B'],
}, { agent: paAgent })).status, 'existing');

const reviewInput = {
  kind: 'review',
  question: '请批改这段方案',
  blocking: false,
  proposal: {
    format: 'markdown',
    blocks: [
      { id: 'p1', label: '目标', content: '第一版目标' },
      { id: 'p2', label: '范围', content: '包含批改与选择' },
    ],
  },
};
const reviewItem = normalizeCreate(reviewInput, store.getSettings());
const reviewAnswer = normalizeAnswer(reviewItem, {
  blocks: [
    { id: 'p1', op: 'replace', value: '修改后的目标', comment: '更聚焦' },
    { id: 'p2', op: 'accept' },
  ],
  overallComment: '按此推进',
});
assert.equal(reviewAnswer.decision, 'revised');
assert.equal(reviewAnswer.blocks[0].value, '修改后的目标');
assert.equal(reviewAnswer.blocks[1].op, 'accept');
assert.equal(normalizeAnswer(reviewItem, { blocks: [{ id: 'p1', op: 'accept' }, { id: 'p2', op: 'accept' }] }).decision, 'accepted');
assert.throws(() => normalizeAnswer(reviewItem, { blocks: [{ id: 'p1', op: 'replace', value: '' }] }), /需要文本内容/);

function makeReq(body) {
  const req = Readable.from([Buffer.from(JSON.stringify(body), 'utf8')]);
  req.method = 'POST';
  req.url = '/progress-assistant/api/test';
  req.headers = { host: '127.0.0.1:1234', origin: 'http://127.0.0.1:1234' };
  return req;
}
async function callApi(tail, body) {
  const req = makeReq(body);
  req.url = `/progress-assistant/api/${tail}`;
  const res = {
    statusCode: 200, headersSent: false, headers: {},
    setHeader(key, value) { this.headers[key] = value; },
    end(chunk) { this.body = JSON.parse(chunk); this.headersSent = true; },
  };
  await routes[0].handler(req, res);
  return res;
}

const stateResponse = await callApi('state', { sessionId: 'session-1' });
assert.equal(stateResponse.statusCode, 200);
assert.equal(stateResponse.body.ok, true);
assert.equal(stateResponse.body.value.items[0].id, itemId);
assert.equal(stateResponse.body.value.items[0].status, 'pending');

const answerResponse = await callApi('answer', { sessionId: 'session-1', itemId, answer: { kind: 'choice', selected: ['a'] } });
assert.equal(answerResponse.statusCode, 200);
assert.equal(answerResponse.body.value.items[0].status, 'answered');
assert.equal(paAgent.follows.length, 1);
assert.match(text(paAgent.follows[0]), new RegExp(`\\[待参与答复 #${itemId}\\]`));
assert.match(text(paAgent.follows[0]), /"selected": \[\s*"a"\s*\]/);

const duplicateResponse = await callApi('answer', { sessionId: 'session-1', itemId, answer: { kind: 'choice', selected: ['b'] } });
assert.equal(duplicateResponse.statusCode, 409);
assert.equal(duplicateResponse.body.error.code, 'item_not_pending');

// 运行时的 Agent 收到 steer，而不是新开 followup
paAgent.status = 'running';
const inputItem = normalizeCreate({ kind: 'input', question: '补充约束？', blocking: false }, store.getSettings());
store.addItem('session-1', inputItem);
const inputResponse = await callApi('answer', { sessionId: 'session-1', itemId: inputItem.id, answer: { kind: 'input', text: '不要引入新依赖' } });
assert.equal(inputResponse.statusCode, 200);
assert.equal(paAgent.steers.length, 1);
assert.equal(paAgent.follows.length, 1);

store.flush();
const persisted = JSON.parse(fs.readFileSync(store.file, 'utf8'));
assert.equal(persisted.sessions['session-1'].items[0].status, 'answered');

for (const dispose of disposers.reverse()) dispose();
console.log('HOST CHECK PASSED:', {
  items: persisted.sessions['session-1'].items.length,
  answered: persisted.sessions['session-1'].items.filter((item) => item.status === 'answered').length,
  warnings: warnings.length,
  stateFile: store.file,
});
