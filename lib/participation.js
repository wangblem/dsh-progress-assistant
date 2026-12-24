import { randomUUID } from 'node:crypto';
import { API_PREFIX, isTopLevelAgent, logWarn, makeNotice, rawText, shortText } from './util.js';

const CREATE_TOOL = 'request_participation';

function optionText(value, max) {
  return shortText(value, max);
}

function blockLabel(value, fallback) {
  return shortText(value, 120) || fallback;
}

function normalizeProposal(input) {
  const raw = input && typeof input === 'object' ? input : {};
  const format = ['markdown', 'text', 'diff'].includes(raw.format) ? raw.format : 'markdown';
  let rawBlocks = Array.isArray(raw.blocks) ? raw.blocks : [];
  if (rawBlocks.length === 0) {
    const content = raw.content;
    if (typeof content !== 'string' || !content.trim()) {
      throw new Error('批改式需要 proposal.content 或 proposal.blocks（非空文本）。');
    }
    rawBlocks = [{ id: 'main', label: '提案', content }];
  }
  rawBlocks = rawBlocks.slice(0, 12);
  const blocks = [];
  const usedIds = new Set();
  let total = 0;
  for (let index = 0; index < rawBlocks.length; index += 1) {
    const rawBlock = rawBlocks[index] && typeof rawBlocks[index] === 'object' ? rawBlocks[index] : {};
    let content = rawText(rawBlock.content, 12000).replace(/\s+$/, '');
    if (!content.trim()) continue;
    const remaining = 40000 - total;
    if (remaining <= 0) break;
    if (content.length > remaining) content = content.slice(0, remaining);
    total += content.length;
    let id = shortText(rawBlock.id, 40).replace(/[^a-zA-Z0-9_-]/g, '') || `block-${index + 1}`;
    if (usedIds.has(id)) id = `${id}-${index + 1}`;
    usedIds.add(id);
    blocks.push({ id, label: blockLabel(rawBlock.label, `第 ${blocks.length + 1} 段`), content });
  }
  if (blocks.length === 0) throw new Error('批改式至少需要一段非空内容。');
  return { format, blocks };
}

export function normalizeCreate(args, settings) {
  const raw = args && typeof args === 'object' ? args : {};
  const kind = raw.kind;
  if (!['choice', 'review', 'input'].includes(kind)) {
    throw new Error('kind 必须是 choice、review 或 input。');
  }
  const question = shortText(raw.question, 500);
  if (!question) throw new Error('question 不能为空。');
  const context = shortText(raw.context, 2000);
  const blocking = raw.blocking === true;
  const recommendation = shortText(raw.recommendation, 500);
  const item = {
    id: `pa-${randomUUID().slice(0, 8)}`,
    kind,
    question,
    context,
    blocking,
    recommendation,
    status: 'pending',
    createdAt: Date.now(),
  };

  if (kind === 'choice') {
    if (!Array.isArray(raw.options) || raw.options.length < 2) {
      throw new Error('选择式至少需要 2 个 options。');
    }
    const options = [];
    const ids = new Set();
    for (let index = 0; index < Math.min(raw.options.length, 8); index += 1) {
      const entry = raw.options[index];
      const source = typeof entry === 'string' ? { label: entry } : (entry && typeof entry === 'object' ? entry : {});
      const label = optionText(source.label, 200);
      if (!label) continue;
      let id = shortText(source.id, 40).replace(/[^a-zA-Z0-9_-]/g, '') || `opt-${index + 1}`;
      if (ids.has(id)) id = `opt-${index + 1}`;
      while (ids.has(id)) id = `${id}-x`;
      ids.add(id);
      options.push({
        id,
        label,
        description: shortText(source.description, 500),
        recommended: source.recommended === true,
      });
    }
    if (options.length < 2) throw new Error('选择式需要至少 2 个带 label 的选项。');
    item.options = options;
    item.multi = raw.multi === true;
  } else if (kind === 'review') {
    item.proposal = normalizeProposal(raw.proposal);
  } else {
    item.placeholder = shortText(raw.placeholder, 200) || '请写下你的补充、约束或决定…';
  }
  return item;
}

function createTool(store) {
  return {
    name: CREATE_TOOL,
    host: 'independent',
    description: [
      '把一个“需要用户参与”的事项登记到右侧“待参与”清单。适合：必须由用户决定的方向取舍、只有用户知道的信息、让用户批改具体提案/文本，或会阻塞任务的重要确认。',
      '不要在普通进度汇报或日常小选择时调用；能从上下文或工具查到的事实不要问；临时简单选择可用原生 ask_user_question。',
      '本工具立即返回，不会等待用户。blocking=true 表示没有这个答复就不能继续依赖它的步骤：完成不依赖它的安全收尾后，用 2–3 句告诉用户“这件事已放在右侧待参与清单”，然后结束本轮等待；不要轮询，不要反复登记同一问题。blocking=false 表示 DeepSeek 继续做其他部分，用户答复会以“[待参与答复 #id]”通知出现。',
      'kind: choice = 单选/多选；review = 让用户按块接受、改写、删除或批注你的提案；input = 自由输入。',
      '同一条待参与项只登记一次；用户答复后不要要求重复回答。',
    ].join(' '),
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['kind', 'question', 'blocking'],
      properties: {
        kind: { type: 'string', enum: ['choice', 'review', 'input'], description: '参与方式。' },
        question: { type: 'string', description: '要用户决定或补充的核心问题，尽量一句话说清，最多 500 字。' },
        context: { type: 'string', description: '为什么需要用户参与、背景和影响，最多 2000 字。' },
        blocking: { type: 'boolean', description: 'true 表示这是继续推进所必需的答复；false 表示 DeepSeek 可以先继续别的部分。' },
        recommendation: { type: 'string', description: '你建议的做法及简短理由（可选）。' },
        multi: { type: 'boolean', description: 'choice 时是否允许多选。' },
        options: {
          type: 'array',
          description: 'choice 时提供 2–8 个选项。',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              id: { type: 'string', description: '稳定且唯一的选项 id，例如 opt-1。' },
              label: { type: 'string' },
              description: { type: 'string' },
              recommended: { type: 'boolean' },
            },
          },
        },
        proposal: {
          type: 'object',
          description: 'review 时提供要批改的提案。可以直接给 content，也可以给 blocks。',
          additionalProperties: false,
          properties: {
            format: { type: 'string', enum: ['markdown', 'text', 'diff'] },
            content: { type: 'string' },
            blocks: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                properties: {
                  id: { type: 'string' },
                  label: { type: 'string' },
                  content: { type: 'string' },
                },
              },
            },
          },
        },
        placeholder: { type: 'string', description: 'input 时输入框的提示文字。' },
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['itemId', 'status', 'message'],
        properties: {
          itemId: { type: 'string' },
          status: { type: 'string', enum: ['pending', 'existing', 'rejected'] },
          message: { type: 'string' },
        },
      },
      render(_args, value) {
        return [{ type: 'text', text: JSON.stringify(value) }];
      },
    },
    async execute(args, exec) {
      const agent = exec?.agent;
      if (!agent || !exec?.agent?.id) {
        throw new Error(`${CREATE_TOOL} 只能在 Agent 的工具执行中调用。`);
      }
      if (!isTopLevelAgent(agent)) {
        throw new Error('子 Agent 不能直接登记待参与项，请交给主 Agent 汇总。');
      }
      const sessionId = String(agent.id);
      const settings = store.getSettings();
      const item = normalizeCreate(args, settings);
      const items = store.getItems(sessionId);

      const existing = items.find((entry) => entry.status === 'pending'
        && entry.kind === item.kind && entry.question === item.question);
      if (existing) {
        return {
          itemId: existing.id,
          status: 'existing',
          message: existing.blocking
            ? `已存在相同的待参与项 #${existing.id}（阻塞）。不要重复登记；完成安全收尾后简短告知用户它在右侧待参与清单，然后结束本轮等待。`
            : `已存在相同的待参与项 #${existing.id}（不阻塞）。不要重复登记；继续当前任务，用户答复会以通知出现。`,
        };
      }

      const pendingCount = items.filter((entry) => entry.status === 'pending' || entry.status === 'submitting').length;
      if (pendingCount >= settings.maxPending) {
        return {
          itemId: '',
          status: 'rejected',
          message: `右侧待参与清单已有 ${pendingCount} 项待处理，达到上限。请合并问题，或按推荐默认继续，不要再次登记。`,
        };
      }

      item.sessionId = sessionId;
      store.addItem(sessionId, item);
      return {
        itemId: item.id,
        status: 'pending',
        message: item.blocking
          ? `已登记为阻塞项 #${item.id}，位于右侧“待参与”清单。请完成不依赖该答复的安全收尾，用 2–3 句简短告诉用户需要决定什么并说明它在右侧清单，然后结束本轮等待；不要轮询或重复登记。用户提交后你会收到“[待参与答复 #${item.id}]”。`
          : `已登记为非阻塞项 #${item.id}，位于右侧“待参与”清单。请继续做不依赖该答复的部分，不要等待；用户提交后你会收到“[待参与答复 #${item.id}]”。`,
      };
    },
  };
}

export function normalizeAnswer(item, raw) {
  const input = raw && typeof raw === 'object' ? raw : {};
  if (input.kind === 'cancelled') {
    const comment = shortText(input.comment, 2000);
    return comment ? { kind: 'cancelled', comment } : { kind: 'cancelled' };
  }

  if (item.kind === 'choice') {
    const selectedRaw = Array.isArray(input.selected) ? input.selected : [];
    const validIds = new Set((item.options || []).map((option) => option.id));
    const selected = [];
    for (const candidate of selectedRaw) {
      if (typeof candidate !== 'string' || !validIds.has(candidate)) {
        throw new Error('选中的选项不存在。');
      }
      if (!selected.includes(candidate)) selected.push(candidate);
    }
    if (!item.multi && selected.length > 1) throw new Error('这项只允许单选。');
    const custom = shortText(input.custom, 4000);
    if (selected.length === 0 && !custom) throw new Error('请至少选择一个选项或填写补充内容。');
    return { kind: 'choice', selected, ...(custom ? { custom } : {}) };
  }

  if (item.kind === 'review') {
    const proposalBlocks = item.proposal?.blocks || [];
    const byId = new Map(proposalBlocks.map((block) => [block.id, block]));
    const overrides = new Map();
    const rawBlocks = Array.isArray(input.blocks) ? input.blocks : [];
    for (const entry of rawBlocks) {
      if (!entry || typeof entry !== 'object') continue;
      const id = typeof entry.id === 'string' ? entry.id : '';
      if (!byId.has(id)) throw new Error(`批改块不存在：${id || '(空)'}`);
      const op = entry.op;
      if (!['accept', 'replace', 'remove'].includes(op)) throw new Error(`不支持的批改操作：${op}`);
      const comment = shortText(entry.comment, 1000);
      let value;
      if (op === 'replace') {
        if (typeof entry.value !== 'string' || !entry.value.trim()) throw new Error('改写块需要文本内容且不能为空。');
        value = rawText(entry.value, 12000);
      }
      overrides.set(id, { id, op, ...(value !== undefined ? { value } : {}), ...(comment ? { comment } : {}) });
    }
    const blocks = proposalBlocks.map((block) => overrides.get(block.id) || { id: block.id, op: 'accept' });
    const overallComment = shortText(input.overallComment, 4000);
    const allAccept = blocks.every((block) => block.op === 'accept');
    const hasComments = Boolean(overallComment) || blocks.some((block) => block.comment);
    const allRemove = blocks.every((block) => block.op === 'remove');
    const decision = allRemove ? 'rejected' : (allAccept && !hasComments ? 'accepted' : 'revised');
    return {
      kind: 'review',
      decision,
      blocks,
      ...(overallComment ? { overallComment } : {}),
    };
  }

  const text = shortText(input.text, 12000);
  if (!text) throw new Error('请填写你的补充内容。');
  return { kind: 'input', text };
}

function formatAnswerNotice(item, answer) {
  const summary = answer.kind === 'cancelled'
    ? '用户取消了这项待参与项。请按你判断的合理默认继续原任务；如果确实无法继续，请说明原因并把新的必要问题重新登记。'
    : '请吸收用户的答复并继续原任务；如果仍有新的必要决策，请重新登记待参与项，不要要求用户重复回答已答复的内容。';
  const text = [
    `[待参与答复 #${item.id}]`,
    `用户回复了之前登记的待参与项「${item.question}」。`,
    '答复（JSON）：',
    JSON.stringify(answer, null, 2),
    summary,
  ].join('\n');
  const summaryText = answer.kind === 'cancelled'
    ? `待参与 #${item.id} 已取消`
    : `待参与答复 #${item.id}：${item.question.slice(0, 40)}`;
  return makeNotice(text, summaryText);
}

function validateSessionId(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 200;
}

function createApiHandler(ctx, store) {
  return async function handler(req, res) {
    const send = (status, payload) => {
      if (res.headersSent) return;
      res.statusCode = status;
      res.setHeader('content-type', 'application/json; charset=utf-8');
      res.setHeader('cache-control', 'no-store');
      res.end(JSON.stringify(payload));
    };
    const fail = (status, code, message) => send(status, { ok: false, error: { code, message } });

    try {
      if ((req.method ?? 'GET').toUpperCase() !== 'POST') return fail(405, 'method_not_allowed', '只支持 POST。');
      const origin = req.headers?.origin;
      const host = req.headers?.host;
      if (origin && host) {
        let originHost = '';
        try { originHost = new URL(origin).host; } catch { originHost = ''; }
        if (originHost !== host) return fail(403, 'forbidden_origin', '拒绝跨源请求。');
      }

      const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
      const marker = '/progress-assistant/api';
      const markerIndex = pathname.indexOf(marker);
      const tail = (markerIndex >= 0 ? pathname.slice(markerIndex + marker.length) : pathname)
        .replace(/^\/+|\/+$/g, '');
      if (!['state', 'answer', 'settings'].includes(tail)) return fail(404, 'not_found', '接口不存在。');

      const chunks = [];
      let total = 0;
      for await (const chunk of req) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        total += buffer.length;
        if (total > 400 * 1024) return fail(413, 'payload_too_large', '请求内容过大。');
        chunks.push(buffer);
      }
      const raw = Buffer.concat(chunks).toString('utf8');
      let body;
      try { body = JSON.parse(raw || '{}'); } catch { return fail(400, 'invalid_json', '请求不是合法 JSON。'); }
      if (!body || typeof body !== 'object' || Array.isArray(body)) return fail(400, 'invalid_json', '请求必须是 JSON 对象。');

      if (tail === 'state') {
        const sessionId = body.sessionId;
        if (!validateSessionId(sessionId)) return fail(400, 'invalid_session', '无效的会话 id。');
        return send(200, {
          ok: true,
          value: {
            sessionId,
            items: store.getItems(sessionId).map((item) => ({ ...item })),
            settings: store.getSettings(),
            agentStatus: ctx.agents?.get?.(sessionId)?.status ?? 'offline',
            now: Date.now(),
          },
        });
      }

      if (tail === 'settings') {
        const settings = store.updateSettings(body.settings);
        return send(200, { ok: true, value: { settings } });
      }

      // tail === 'answer'
      const sessionId = body.sessionId;
      if (!validateSessionId(sessionId)) return fail(400, 'invalid_session', '无效的会话 id。');
      const itemId = typeof body.itemId === 'string' ? body.itemId : '';
      const item = store.getItems(sessionId).find((entry) => entry.id === itemId);
      if (!item) return fail(404, 'item_not_found', '待参与项不存在。');
      if (item.status !== 'pending') {
        return fail(409, 'item_not_pending', item.status === 'submitting' ? '正在提交，请稍候。' : '这一项已经处理过了。');
      }

      let answer;
      try {
        answer = normalizeAnswer(item, body.answer);
      } catch (error) {
        return fail(400, 'invalid_answer', error.message);
      }

      const agent = ctx.agents?.get?.(sessionId);
      if (!agent) {
        return fail(409, 'agent_offline', '该会话当前未激活，答案尚未提交；请先打开原会话后再提交。');
      }

      store.markItem(sessionId, itemId, 'submitting');
      const notice = formatAnswerNotice(item, answer);
      try {
        if (agent.status === 'running') {
          await Promise.resolve(agent.steer(notice));
        } else {
          await Promise.resolve(agent.followup(notice));
        }
      } catch (error) {
        store.markItem(sessionId, itemId, 'pending');
        logWarn(ctx, 'dsh-progress-assistant: failed to deliver answer', error);
        return fail(500, 'delivery_failed', `提交失败：${error?.message || '无法投递给 DeepSeek'}。答案仍在待处理中，可以重试。`);
      }

      const finalStatus = answer.kind === 'cancelled' ? 'cancelled' : 'answered';
      store.markItem(sessionId, itemId, finalStatus, { answer, answeredAt: Date.now() });
      return send(200, {
        ok: true,
        value: {
          sessionId,
          items: store.getItems(sessionId).map((entry) => ({ ...entry })),
          settings: store.getSettings(),
          agentStatus: ctx.agents?.get?.(sessionId)?.status ?? 'offline',
          now: Date.now(),
        },
      });
    } catch (error) {
      logWarn(ctx, 'dsh-progress-assistant: API failed', error);
      return fail(500, 'internal_error', '插件内部错误，请稍后重试。');
    }
  };
}

export function createParticipation(ctx, store) {
  ctx.tools.register(createTool(store));
  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: API_PREFIX,
    handler: createApiHandler(ctx, store),
  }), 'progress-assistant API');
  return { handler: createApiHandler(ctx, store) };
}
