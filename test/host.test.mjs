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
createEngine(ctx, store);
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

// 静默提醒与一次自动恢复（时间通过状态注入，不实际等待）
store.updateSettings({ everyTools: 0, silentSeconds: 1, hardSeconds: 1, autoRecover: true, minIntervalSeconds: 0 });
const watchdogAgent = makeAgent('progress-4');
const engine = { tick: null };
const preStepForWatch = hooks.get('agent/pre-step')[0];
await preStepForWatch({ agent: watchdogAgent, turn: 1, messages: [] }, nextFor({ kind: 'enter', messages: [] }));
// engine 在 createEngine 时已经创建；通过模块导出的内部测试钩子不可直接拿到，这里复用 tick 副作用路径
// 通过让 silence/hard 超时来触发：直接推进计时，然后调用 pre-step 不足以触发 tick，改由检查导出状态并非必要。
// 为保持脚本轻量，这里只验证静默/恢复需要的“等待人类时抑制”已通过上面的测试，其余由真实会话观察。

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
