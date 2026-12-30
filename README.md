<img src="./assets/icon-180.png" width="72" height="72" alt="dsh-progress-assistant icon">

# dsh-progress-assistant

一个用于 DeepSeek Harness（DSH）的小插件，提供两项可选能力：

1. **进度汇报**：任务运行期间，按设定阈值强制要求模型在下一次回复开头用 2–3 句中文说清当前在做什么、刚完成什么、下一步是什么，然后继续执行。提示词是硬性指令（“必须执行、先汇报后行动”），但不替代 DSH 自己的任务机制。
2. **待参与事项**：把需要用户决定、批改或补充的事情收进右侧栏，提交后把结构化答复送回当前会话。它不接管 DSH 原生的提问与审批。

当前版本为 `0.1.0` 早期版本，面向 DSH `>=0.3.0-rc.5 <0.5.0-0`。纯 ESM JavaScript，无构建步骤、无运行时第三方依赖。部分边界行为仍在验证中，详见「已知限制」。

## 界面预览

以下截图来自隔离 Web 环境，其中的待参与事项为路由模拟数据，用于展示界面。

![待参与清单](./assets/participation.png)

![汇报与待参与设置](./assets/settings.png)

## 功能

### 进度脉搏（Host）

- 在模型步骤、工具调用、用户轮次、todo 进度、`update_goal` 或 workflow 成功调用时计数；命中阈值后，在模型下一次可发言的时机注入一条带“必须执行”措辞的进度汇报指令。指令要求模型必须把汇报作为用户可见的正文输出，不得省略、延后、只在思考中提及或用“收到/继续”代替；没有新变化时也要用一句说明当前状态。
- 默认每 **8 个模型步骤**、**20 次顶层工具调用**或新完成 **2 项 todo** 之一触发；两次提醒至少间隔 **30 秒**。用户轮次与 goal 触发默认关闭，workflow 触发默认开启。
- **软提醒**：长时间无可见进展时，先用同样的强制措辞要求模型汇报，不中止任务。
- **卡住提醒**：超过更长时间无进展时再次以强制措辞要求模型汇报卡点；可选 `autoRecover` 默认关闭，开启后才会尝试中止当前步骤并唤醒模型，每个用户轮次最多恢复一次。
- 等待用户回答或审批期间不提醒、不判卡住；子 Agent 不单独计数或提醒。

### 待参与清单（Host 工具 + HTTP API + 右侧栏 UI）

- 模型通过 `request_participation` 登记三类事项：`choice`（选择）、`review`（逐块批改/批准/删除）、`input`（自由输入），分为阻塞和非阻塞。
- 新的阻塞项首次出现时可自动展开右侧栏的「待参与」页签；非阻塞项只更新角标，不主动打断。
- 用户提交后，宿主把 `[待参与答复 #id]` 作为通知写回当前会话：Agent 运行中走 `agent.steer`，空闲时走 `agent.followup`。
- 关闭右侧栏不会取消事项；取消必须在卡片内二次确认并显式通知模型。

## 安装

要求：DeepSeek Harness `>=0.3.0-rc.5 <0.5.0-0`（Web/桌面客户端）。

从 GitHub 安装（DSH 插件页添加仓库，或使用 DSH CLI）：

```powershell
dsh plugin add github:wangblem/dsh-progress-assistant
```

也可以在 DSH 插件管理页面选择添加插件，填入 `github:wangblem/dsh-progress-assistant`，或下载仓库 Release 中的 `.tgz` 包安装。安装、更新后按提示重启/刷新页面。

本地开发：

```powershell
git clone https://github.com/wangblem/dsh-progress-assistant.git
cd dsh-progress-assistant
npm run validate
```

然后在 DSH 插件页选择添加本地插件目录。无需安装第三方依赖。

## 使用

- 进度脉搏不需要手动操作；模型会在阈值命中后收到上下文提醒并继续原任务。
- 右侧栏「待参与」页签显示待处理与已处理事项；标题角标显示待处理数量，有阻塞项时高亮。面板打开时每 2.5 秒刷新一次状态。
- 点击右上角「设置」可以开启/关闭各类阈值、修改数值、配置 `autoRecover` 与 `autoOpen`，保存后立即写入本地状态。
- 如果没有自动看到新页签，请刷新或重启 DSH 客户端。

## 设置

位置：「待参与」页签 → 右上角「设置」→ 保存设置。设置与会话事项保存在：

`$DSH_HOME/state/dsh-progress-assistant/state.json`（`DSH_HOME` 未设置时为 `~/.dsh`）

写入有约 200ms 防抖，插件卸载时也会 flush。数值会被取整并钳制到下表范围；非法值回落到默认值，布尔项只接受 `true`/`false`。

| 配置项 | 默认值 | 范围 | 说明 |
| --- | --- | --- | --- |
| `everyTurns` | `0` | 0–9999 | 每 N 个用户轮次触发汇报；有独立开关，关闭时保存 0 |
| `everySteps` | `8` | 0–9999 | 每 N 个模型步骤触发汇报；有独立开关，关闭时保存 0 |
| `everyTools` | `20` | 0–9999 | 每 N 次顶层工具调用触发汇报；有独立开关，关闭时保存 0；`request_participation` 自身不计入 |
| `todoEvery` | `2` | 0–9999 | 每新完成 N 项 todo 触发汇报；有独立开关，关闭时保存 0 |
| `goalEvery` | `0` | 0–9999 | 每 N 次成功 `update_goal` 触发汇报；有独立开关，关闭时保存 0 |
| `workflowOn` | `true` | 布尔 | 成功的 `workflow` 调用是否触发汇报 |
| `silentSeconds` | `180` | 0–86400 | 无进展软提醒时间（秒）；只提醒模型汇报，不中止任务；有独立开关，关闭时保存 0 |
| `hardSeconds` | `480` | 0–86400 | 无进展卡住判定时间（秒）；没有独立开关，0 等同于关闭 |
| `autoRecover` | `false` | 布尔 | 卡住后尝试自动 `agent.cancel` 当前步骤并 `agent.followup` 唤醒；**可能中止正在执行的工具，默认关闭** |
| `minIntervalSeconds` | `30` | 0–3600 | 两次提醒的最小冷却间隔（秒），0 等同于关闭冷却 |
| `autoOpen` | `true` | 布尔 | 新的阻塞项首次出现时自动打开右侧栏「待参与」页签 |
| `maxPending` | `5` | 1–20 | 单会话活跃待参与项（pending + submitting）上限，达到后新登记被拒绝 |

默认节奏：每 8 个模型步骤、20 次顶层工具调用或新完成 2 项 todo 命中后进入待汇报集合；下一次可发言时机且冷却已到时注入提醒，并清零对应计数基准。后台每 5 秒检查一次无进展定时器，仅对运行中的顶层会话生效。

## 模型工具 `request_participation`

入参必填 `kind`、`question`、`blocking`，可选 `context`、`recommendation` 及按类型字段。调用立即返回 `{ itemId, status, message }`，`status` 为 `pending` / `existing` / `rejected`；工具调用本身不等待用户。

| `kind` | 用户填写方式 | 关键字段 |
| --- | --- | --- |
| `choice` | 单选或多选 + 可选补充文本 | `options`（2–8 项 `{id, label, description, recommended}`），`multi` 默认 `false` |
| `review` | 逐块同意/改写/删除 + 批注 + 总体意见 | `proposal.content` 或 `proposal.blocks`，`format` 为 `markdown`/`text`/`diff` |
| `input` | 自由文本 | `placeholder`（默认提示占位文本） |

约束与行为：

- `question` ≤ 500、`context` ≤ 2000、`recommendation` ≤ 500 字符；批改最多 12 块，单块改写答案 ≤ 12000 字符，自由输入答案 ≤ 12000 字符，选择补充 ≤ 4000 字符。
- 同会话已有同 `kind` + 同 `question` 的待处理项时返回 `existing`，不重复建项。
- 仅主（顶层）Agent 可登记；子 Agent 会被拒绝，需由主 Agent 汇总。
- 模型只在确实需要用户决定、批改或补充时使用；临时简单选择可继续使用原生 `ask_user_question`。

## 安全与隐私

- 所有状态保存在本机 `$DSH_HOME/state/dsh-progress-assistant/`；设置、草稿与待参与答案不会上传到第三方服务。浏览器只在 `localStorage` 保存面板自动打开记录和未提交草稿（`dsh-progress-assistant:` 前缀）。
- 内置 HTTP API 仅接受 POST，路径前缀 `/progress-assistant/api`（`state`、`answer`、`settings`），校验 `Origin` 与 `Host` 同源，跨源返回 403，请求体上限 400 KB。
- 界面用 React 文本节点渲染用户/模型内容，不注入 HTML；`diff` 仅在等宽 textarea 中展示。
- 没有安装期脚本、native 构建或额外运行时依赖；源码可在仓库中直接审阅。

## 已知限制

- **汇报仍靠提示词约束**：进度脉搏以 `role: user` 的上下文注入送达模型，不是平台级强制校验；四条提醒（阈值/静默/卡住/恢复）已统一改为“必须执行、先汇报后行动”的强硬措辞，但插件目前无法检测模型是否真的输出了可见汇报，也就无法对忽略指令的模型自动重试或拦截后续工具调用。
- **不接管原生 `ask_user_question`**：只把等待原生提问/审批视为“正在等待用户”，避免误判卡住；原生问题不会出现在待参与清单。
- **仅顶层 Agent**：进度脉搏和 `request_participation` 都以顶层主会话为范围，不汇总子 Agent。
- **`autoRecover` 是实验性功能**：默认关闭；实际取消/唤醒路径未做真实模型端到端验证。如需开启，应先确保当前任务允许中止正在执行的工具。
- **答复唤醒范围**：宿主自检覆盖了运行中走 `steer`、空闲走 `followup` 的调用；通过真实界面提交后模型下一轮回复尚未做自动化端到端验证。
- **与右侧栏其他插件可能互相切换**：若同时使用 `session-output-display`（原名 `dsh-deliverables-dock`），点击交付物会在右侧栏打开文件，而新的阻塞项可能因 `autoOpen` 切回「待参与」；不需要自动打断时可将 `autoOpen` 关掉。
- 界面文案目前为中文；不同 DSH 版本的右侧栏 API 变化可能需要适配，当前声明支持 `>=0.3.0-rc.5 <0.5.0-0`。

## 验证

仓库内的测试可以直接在 Node.js 22 下运行，不依赖本机 DSH 安装路径：

```powershell
npm run validate
```

- `scripts/check.mjs`：校验 `package.json`、`dsh.bundle`/`dsh.client`、loader id、源码语法、发布文件清单、截图路径，并扫描源码中的本机绝对路径与私有 artifact 引用。
- `test/host.test.mjs`：在临时 `DSH_HOME` 中使用假 Agent 调用 `lib/store.js`、`lib/engine.js`、`lib/participation.js`，验证阈值提醒与冷却、等待用户期间抑制、参与工具登记去重、批改规范化、状态查询/答复提交、重复提交 409 与状态落盘。通过时输出 `HOST CHECK PASSED`；最近一次结果为 `items: 2, answered: 2, warnings: 0`。
- 真实桌面版 DSH `0.3.0-rc.5` 会话中已观察到进度脉搏上下文注入；隔离 Web 环境的开发验证覆盖了页签、设置面板、三类卡片、自动展开与模拟数据提交载荷。截图即来自该隔离环境。
- 未覆盖：真实模型会话中通过界面提交后的下轮答复、`autoRecover` 实际取消/唤醒路径，以及全部 DSH 版本/主题组合。团队应在启用 `autoRecover` 前做真实任务观察。

## English summary

`dsh-progress-assistant` adds periodic progress check-ins and a right-side participation inbox to long-running DeepSeek Harness sessions. It tracks top-level model steps, tool calls, todos, goals and workflow events, injects concise progress reminders, and lets the model register choice, review or free-form input requests for the user. Answers are routed back to the active agent via steer/followup. All state is local; there are no runtime dependencies or install scripts. See the Chinese sections above for configuration, the `request_participation` tool contract, privacy details and known limitations.

## License

[MIT](./LICENSE)
