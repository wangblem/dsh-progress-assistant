import { isTopLevelAgent, logWarn, makeNotice } from './util.js';

const OWN_TOOL = 'request_participation';
const MAX_RECOVERIES_PER_USER_TURN = 1;
const MIN_REPORT_CHARS = 8;
const GUARD_EXEMPT_TOOLS = new Set([OWN_TOOL, 'ask_user_question']);
const GUARD_DENY_REASON = [
  '[进度脉搏] 先汇报，后行动：收到进度汇报要求后，你必须在调用任何工具之前，',
  '先向用户输出可见的进度正文（2–3 句中文、基于事实）。',
  '本次普通工具调用已被拦截一次；请先输出汇报，再重试原工具调用。',
].join('');

function freshState(id) {
  return {
    id,
    running: false,
    turns: 0,
    steps: 0,
    tools: 0,
    todoCompleted: 0,
    goalUpdates: 0,
    bases: { turns: 0, steps: 0, tools: 0, todo: 0, goal: 0 },
    lastTurn: undefined,
    lastTodoCompleted: 0,
    due: new Set(),
    lastReportAt: 0,
    lastProgressAt: Date.now(),
    lastRecoverAt: 0,
    silenceNotified: false,
    hardNotified: false,
    waitingHuman: false,
    waitingCalls: new Set(),
    recoveries: 0,
    pendingReport: null,
  };
}

function parseArguments(value) {
  if (value && typeof value === 'object') return value;
  if (typeof value !== 'string') return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function isRealUserMessage(message) {
  return message?.role === 'user'
    && message?.source?.kind === 'user'
    && !message?.source?.form;
}

function reasonsText(reasons) {
  return reasons.join('；');
}

// 汇报守门：只统计 assistant 在通知之后开始的尝试里、用户可见的 text 增量。
// 推理（reasoning）与工具参数（tool-call）不算；达到阈值即视为已汇报并撤下待汇报状态。
function armReportGuard(state, kind) {
  state.pendingReport = {
    kind,
    at: Date.now(),
    attemptId: null,
    sawAttempt: false,
    chars: 0,
    blocked: false,
  };
}

function visibleTextLength(text) {
  return typeof text === 'string' ? text.replace(/\s+/g, '').length : 0;
}

function noteAssistantStream(state, frame) {
  const pending = state?.pendingReport;
  if (!pending || !frame || typeof frame !== 'object') return;
  if (frame.type === 'start') {
    if (pending.attemptId === null && frame.attemptId !== undefined && frame.attemptId !== null) {
      pending.attemptId = frame.attemptId;
      pending.sawAttempt = true;
      pending.chars = 0;
    }
    return;
  }
  if (frame.type === 'chunk') {
    if (pending.attemptId === null || frame.attemptId !== pending.attemptId) return;
    const chunk = frame.chunk;
    if (!chunk || chunk.type !== 'text-delta') return;
    pending.chars += visibleTextLength(chunk.text);
    if (pending.chars >= MIN_REPORT_CHARS) state.pendingReport = null;
    return;
  }
  if (frame.type === 'end' && pending.attemptId !== null && frame.attemptId === pending.attemptId) {
    pending.attemptId = null;
  }
}

// 汇报是硬性要求，不是可选提醒：四条脉冲共用的强制指令，避免措辞强度不一致。
const REPORT_ORDER = '【必须执行 · 硬性要求】这是系统强制指令，不是可选提醒：收到本通知后，你必须在下一次回复的开头、调用任何工具之前，先用 2–3 句中文向用户做一次进度汇报。汇报必须作为用户可见的正文输出，内容基于事实、不得编造；不得省略、不得延后、不得只在思考中提及，也不得以“收到”“继续”等空话代替。先汇报，后行动。';

export function progressNotice(reasons) {
  const text = [
    `[进度脉搏] 触发：${reasonsText(reasons)}。`,
    REPORT_ORDER,
    '汇报现在正在做什么、自上次汇报以来刚完成了什么、接下来打算做什么；汇报后立即继续原任务，不要等待用户回复。',
    '聚焦新变化，不要重复罗列已经汇报过的内容；确实没有新变化，就用一句说明当前状态，不得以此为由跳过汇报。',
    '如果其中有必须由用户决定的事项，请调用 request_participation 登记到右侧“待参与”清单，不要只在正文里发问。',
  ].join('\n');
  return makeNotice(text, `进度脉搏（强制汇报）：${reasonsText(reasons)}`);
}

export function silenceNotice(settings) {
  const text = [
    `[进度脉搏] 已经约 ${settings.silentSeconds} 秒没有新的可见进展，但你仍在运行。`,
    REPORT_ORDER,
    '汇报当前正在等待或处理什么、已经完成了什么、接下来打算做什么；汇报后继续原任务。',
    '如果是在等用户、等审批或等外部工具，必须直接说明；如果其中有必须由用户决定的事项，请调用 request_participation 登记到右侧“待参与”清单，不要只在正文里发问。',
  ].join('\n');
  return makeNotice(text, '进度脉搏（强制汇报）：长时间没有新的进展');
}

export function hardNotice(settings, canRecover) {
  const tail = canRecover
    ? '系统将尝试中止当前卡住的步骤并唤醒你继续。'
    : '如果仍然无法推进，必须说明阻塞原因，并把需要用户处理的问题登记到待参与清单。';
  const text = [
    `[进度脉搏] 已经约 ${settings.hardSeconds} 秒没有新的进展，任务可能卡住了。`,
    REPORT_ORDER,
    '汇报卡在哪里、已经完成了什么、准备怎么继续。',
    tail,
  ].join('\n');
  return makeNotice(text, '进度脉搏（强制汇报）：长时间未推进，可能卡住');
}

export function recoverNotice(settings) {
  const text = [
    `[进度脉搏] 上一个步骤约 ${settings.hardSeconds} 秒没有进展，已被系统中止。`,
    REPORT_ORDER,
    '汇报刚才卡在哪里、已经完成了什么、接下来准备怎么继续；汇报后立即继续原任务，不要等待用户回复。',
    '不要从头重做已经完成的工作；如果必须由用户决定，请调用 request_participation 登记到右侧“待参与”清单。',
  ].join('\n');
  return makeNotice(text, '进度脉搏（强制汇报）：卡住后已恢复，请继续原任务');
}

export function createEngine(ctx, store) {
  const sessions = new Map();
  let ticking = false;

  function getState(agent) {
    if (!agent || !isTopLevelAgent(agent)) return null;
    const id = String(agent.id);
    let state = sessions.get(id);
    if (!state) {
      state = freshState(id);
      sessions.set(id, state);
    }
    return state;
  }

  function resetBases(state) {
    state.bases = {
      turns: state.turns,
      steps: state.steps,
      tools: state.tools,
      todo: state.todoCompleted,
      goal: state.goalUpdates,
    };
  }

  function dueFromThresholds(state, settings) {
    if (settings.everyTurns > 0 && state.turns - state.bases.turns >= settings.everyTurns) {
      state.due.add('turns');
    }
    if (settings.everySteps > 0 && state.steps - state.bases.steps >= settings.everySteps) {
      state.due.add('steps');
    }
    if (settings.everyTools > 0 && state.tools - state.bases.tools >= settings.everyTools) {
      state.due.add('tools');
    }
    if (settings.todoEvery > 0 && state.todoCompleted - state.bases.todo >= settings.todoEvery) {
      state.due.add('todo');
    }
    if (settings.goalEvery > 0 && state.goalUpdates - state.bases.goal >= settings.goalEvery) {
      state.due.add('goal');
    }
  }

  function reasonsFor(state, settings) {
    const labels = {
      turns: `已达到 ${settings.everyTurns} 个对话轮次`,
      steps: `已进行 ${settings.everySteps} 个模型步骤`,
      tools: `已调用工具 ${settings.everyTools} 次`,
      todo: `已完成 ${settings.todoEvery} 项待办`,
      goal: `任务目标已推进 ${settings.goalEvery} 次`,
      workflow: '工作流阶段已经推进',
    };
    return [...state.due].map((key) => labels[key] || key);
  }

  function claimThresholdReport(state, now) {
    if (state.due.size === 0) return null;
    const settings = store.getSettings();
    if (now - state.lastReportAt < settings.minIntervalSeconds * 1000) return null;
    const reasons = reasonsFor(state, settings);
    state.lastReportAt = now;
    resetBases(state);
    state.due.clear();
    return progressNotice(reasons);
  }

  async function onPreStep(payload, next) {
    const agent = payload?.agent;
    const now = Date.now();
    let state = null;
    try {
      state = getState(agent);
      if (state) {
        state.running = true;
        if (!state.lastProgressAt) state.lastProgressAt = now;
        if (Array.isArray(payload.messages) && payload.messages.some(isRealUserMessage)) {
          state.lastProgressAt = now;
          state.silenceNotified = false;
          state.hardNotified = false;
          state.recoveries = 0;
          state.pendingReport = null;
        }
        if (typeof payload.turn === 'number' && payload.turn !== state.lastTurn) {
          state.turns = state.lastTurn === undefined ? 1 : state.turns + 1;
          state.lastTurn = payload.turn;
        }
        state.steps += 1;
        const settings = store.getSettings();
        dueFromThresholds(state, settings);
      }
    } catch (error) {
      logWarn(ctx, 'dsh-progress-assistant: pre-step bookkeeping failed', error);
    }

    const downstream = await next();

    try {
      if (!state || downstream?.kind !== 'enter') return downstream;
      const notice = claimThresholdReport(state, Date.now());
      if (!notice) return downstream;
      armReportGuard(state, 'threshold');
      return {
        ...downstream,
        messages: [...(Array.isArray(downstream.messages) ? downstream.messages : []), notice],
      };
    } catch (error) {
      logWarn(ctx, 'dsh-progress-assistant: pre-step reminder failed', error);
      return downstream;
    }
  }

  async function onPreExecute(exec, next) {
    const decision = await next();
    try {
      if (!exec?.agent || !isTopLevelAgent(exec.agent)) return decision;
      const state = getState(exec.agent);
      const waiting = decision?.kind === 'ask'
        || (exec.name === 'ask_user_question' && decision?.kind !== 'deny');
      if (waiting) {
        if (state && exec.callId) {
          state.waitingCalls.add(String(exec.callId));
          state.waitingHuman = true;
        }
        return decision;
      }
      const allowed = decision?.kind === 'allow' || decision?.kind === 'accept';
      if (!allowed || !state || exec.parent) return decision;
      const pending = state.pendingReport;
      if (store.getSettings().guardReport !== false
        && pending && pending.sawAttempt && !pending.blocked
        && !GUARD_EXEMPT_TOOLS.has(exec.name)) {
        pending.blocked = true;
        return { kind: 'deny', reason: GUARD_DENY_REASON };
      }
    } catch (error) {
      logWarn(ctx, 'dsh-progress-assistant: pre-execute wait tracking failed', error);
    }
    return decision;
  }

  async function onPostExecute(exec, result, next) {
    const downstream = await next();
    try {
      const agent = exec?.agent;
      if (!agent || !isTopLevelAgent(agent)) return downstream;
      const state = getState(agent);
      if (!state) return downstream;
      const now = Date.now();
      state.running = true;
      if (exec.callId && state.waitingCalls.delete(String(exec.callId))) {
        state.waitingHuman = state.waitingCalls.size > 0;
      }

      // Nested calls inside run_code count as part of their root call.
      const topLevelCall = !exec.parent;
      if (topLevelCall && exec.name !== OWN_TOOL) {
        const before = state.tools;
        state.tools += 1;
        const args = parseArguments(exec.arguments);
        const ok = !result?.isError;
        if (ok && exec.name === 'todo_write' && Array.isArray(args.todos)) {
          const completed = args.todos.filter((todo) => todo?.status === 'completed' || todo?.completed === true).length;
          const delta = completed - state.lastTodoCompleted;
          if (delta > 0) state.todoCompleted += delta;
          state.lastTodoCompleted = completed;
        }
        if (ok && exec.name === 'update_goal') state.goalUpdates += 1;
        if (ok && exec.name === 'workflow' && store.getSettings().workflowOn) state.due.add('workflow');
        if (state.tools > before) {
          state.lastProgressAt = now;
          state.silenceNotified = false;
          state.hardNotified = false;
        }
        dueFromThresholds(state, store.getSettings());
      }

      if (!topLevelCall) return downstream;
      await Promise.resolve();
      const notice = state.waitingHuman ? null : claimThresholdReport(state, Date.now());
      if (!notice) return downstream;
      armReportGuard(state, 'threshold');
      return {
        ...(downstream && typeof downstream === 'object' ? downstream : {}),
        additionalContexts: [...(downstream?.additionalContexts ?? []), notice],
      };
    } catch (error) {
      logWarn(ctx, 'dsh-progress-assistant: post-execute bookkeeping failed', error);
      return downstream;
    }
  }

  function onStatus(payload) {
    try {
      const agent = payload?.agent;
      const status = payload?.status;
      const state = getState(agent);
      if (!state) return;
      if (status === 'running') {
        state.running = true;
        state.lastProgressAt = Date.now();
        state.silenceNotified = false;
        state.hardNotified = false;
      } else if (status === 'idle') {
        state.running = false;
        state.waitingCalls.clear();
        state.waitingHuman = false;
        state.silenceNotified = false;
        state.hardNotified = false;
        state.pendingReport = null;
      }
    } catch (error) {
      logWarn(ctx, 'dsh-progress-assistant: status tracking failed', error);
    }
  }

  function onCreated(payload) {
    try {
      const agent = payload?.agent;
      if (!agent || !isTopLevelAgent(agent)) return;
      sessions.set(String(agent.id), freshState(String(agent.id)));
    } catch (error) {
      logWarn(ctx, 'dsh-progress-assistant: agent init failed', error);
    }
  }

  function onAssistantStream(payload) {
    try {
      const agent = payload?.agent;
      if (!agent || !isTopLevelAgent(agent)) return;
      const state = getState(agent);
      if (state) noteAssistantStream(state, payload.frame);
    } catch (error) {
      logWarn(ctx, 'dsh-progress-assistant: assistant stream tracking failed', error);
    }
  }

  async function tick() {
    if (ticking) return;
    ticking = true;
    try {
      const settings = store.getSettings();
      const now = Date.now();
      for (const state of [...sessions.values()]) {
        try {
          if (!state.running || state.waitingHuman) continue;
          const agent = ctx.agents?.get?.(state.id);
          if (!agent || agent.status !== 'running') {
            state.running = false;
            continue;
          }
          const minInterval = settings.minIntervalSeconds * 1000;
          const silenceMs = settings.silentSeconds * 1000;
          const hardMs = settings.hardSeconds * 1000;
          const elapsed = now - state.lastProgressAt;

          if (silenceMs > 0 && !state.silenceNotified && elapsed >= silenceMs
            && now - state.lastReportAt >= minInterval) {
            try {
              const pending = await Promise.resolve(agent.steer(silenceNotice(settings)));
              void pending;
              state.silenceNotified = true;
              state.lastReportAt = now;
              armReportGuard(state, 'silence');
            } catch (error) {
              logWarn(ctx, 'dsh-progress-assistant: silence steer failed', error);
            }
          }

          if (hardMs > 0 && !state.hardNotified && now - state.lastProgressAt >= hardMs
            && now - state.lastReportAt >= minInterval) {
            const canRecover = settings.autoRecover && state.recoveries < MAX_RECOVERIES_PER_USER_TURN;
            try {
              await Promise.resolve(agent.steer(hardNotice(settings, canRecover)));
              state.hardNotified = true;
              state.lastReportAt = now;
              armReportGuard(state, 'hard');
            } catch (error) {
              logWarn(ctx, 'dsh-progress-assistant: hard stall notice failed', error);
            }
          }

          if (settings.autoRecover && state.hardNotified
            && state.recoveries < MAX_RECOVERIES_PER_USER_TURN
            && now - state.lastProgressAt >= hardMs
            && now - state.lastReportAt >= Math.max(minInterval, 1500)) {
            try {
              await Promise.resolve(agent.cancel({
                kind: 'hook',
                reason: 'progress-assistant: no progress for a long time',
              }));
            } catch (error) {
              logWarn(ctx, 'dsh-progress-assistant: cancel during recovery failed', error);
              // 取消没有成功时不能唤醒新回合，也不能消耗这一轮的恢复额度。
              continue;
            }
            state.recoveries += 1;
            state.lastRecoverAt = now;
            state.lastProgressAt = now;
            state.hardNotified = false;
            state.silenceNotified = false;
            try {
              await Promise.resolve(agent.followup(recoverNotice(settings)));
              armReportGuard(state, 'recover');
            } catch (error) {
              logWarn(ctx, 'dsh-progress-assistant: followup during recovery failed', error);
            }
          }
        } catch (error) {
          logWarn(ctx, 'dsh-progress-assistant: watchdog session failed', error);
        }
      }
    } catch (error) {
      logWarn(ctx, 'dsh-progress-assistant: watchdog tick failed', error);
    } finally {
      ticking = false;
    }
  }

  ctx.on('agent/created', onCreated);
  ctx.on('agent/status', onStatus);
  ctx.on('agent/pre-step', onPreStep);
  ctx.on('agent/assistant-stream', onAssistantStream);
  ctx.on('tools/pre-execute', onPreExecute);
  ctx.on('tools/post-execute', onPostExecute);
  ctx.effect(() => {
    const timer = setInterval(() => { void tick(); }, 5000);
    timer.unref?.();
    return () => clearInterval(timer);
  }, 'progress-assistant watchdog');

  return { tick, getStateForTests: (id) => sessions.get(id) };
}
