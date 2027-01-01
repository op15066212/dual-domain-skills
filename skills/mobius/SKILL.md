---
name: mobius
description: "跨会话交流与莫比乌斯创造模式。完整主体轮换，每个主体内部完成双域，彼此检验、共同创造。保留工作票、试作额度与强停通知。"
---

# 莫比乌斯 · PiDeck 宿主

## 完整主体轮换，每个主体内部完成双域

双域应该存在于每一个完整主体之内，莫比乌斯负责让完整主体彼此轮换、相互检验、共同创造。

```text
              共同愿望
                  │
                  ▼
        ┌─────────────────┐
        │     主体 A      │
        │ 可说域 ⇄ 显形域 │
        │ 理解、创造、实现│
        │ 检验、反驳、修正│
        └────────┬────────┘
                 │
           完整主体交接
                 │
                 ▼
        ┌─────────────────┐
        │     主体 B      │
        │ 显形域 ⇄ 可说域 │
        │ 独立重建与检验  │
        │ 自主修复与创造  │
        └────────┬────────┘
                 │
                 ▼
           再次完整交接
```

图中 A、B 示范两种起点。任一方都可以先看实物或先提出猜想，也都可以独立设计、实现、检验、反驳和修正。

按 [双域协同 2.0](https://github.com/op15066212/dual-domain-agent/blob/94ef9ec7094098093feb4c09c14b6935de82ca43/FLOW.md) 工作。每次持票都回到共同愿望，核对原题、授权、版本和已有成果。

1. 在可说域写下当前判断、成立条件和能让自己改判的观察。在显形域对照实物，试一个能区分两种解释的例子。也可以从实物反推判断，再换例验证。
2. 发现问题的主体有能力修复时，在授权内自主完成修复与验证。复验原失败、正常路径和新反例。做不到时保留已有成果，说清缺口、证据和解除条件。结果全不符先检查观测方式。
3. 交接传递整个问题、最新成果及入口、证据、未验边界和下一项有用的检验。接手人先独立判断，再对照上轮的解释，必要时推翻或改进方案。发送方交出后停手，等对方回信。
4. 即使票据、轮次、收件确认全部正确，只要长期形成固定的审查者与修改者，就触发协作方法复查。核对实际成果和授权，缺证标为待核。消除自设的分工，让当前持票人把能完成的工作做完。保留用户指定的职责与独立验收要求。无需为了轮换增加工作。

交接只转移本题的工作主动权。协商、试作、停止和退出遵守各自动作的边界。送达、接管和验收分别核实。

### 双域互反律

同题同条件下，交接后应能从可见证据独立还原原件支持的决定，包括未知。去程想清哪个观察会改变决定，回程先从原件反推，再对照预测。若同一回报容许不同决定，给出一对原件和能分开它们的最小观察。补不到就保留未知。有新证据就说明哪一步改变了判断。结论、授权与送达分开核。无需另发确认或强求双方同意。

先比较双方允许的后续，禁止、权限未核、可做但结果未知分开记录。连续换手时，找两份眼下支持相同决定的记录，试加同一条可能出现的证据。若下一步应该不同，就保留差别或可重放入口。区分先后、次数和身份，防止把重复回执当作缺失的事件。通知只约束通知本身，原题仍有效时持票人读完继续，非持票人让出。用户明确暂停或变更时按新指示执行。

### 同文交接怎样防止错配

两份交接正文一样，先在原票上核协作编号、轮次、动作、消息编号和前票，再反查收件方与产物。只看到一份回执时，问它还可能属于哪项工作。无法排除别的来源就保留未知，不猜接，不重发。

用临时账本试一次交换。把一份完整信封和它的摘要放到另一张票下，错误项应拒绝认领，独立项仍能继续。再试先换票后核收和先核收后换票，只有未认领的旧票允许按条件重挂。预演、发送尝试、核收、接管和产物分别验。真实交接不增加轮次。

这个检验借鉴 [OpenAI 数学库第 VIII 篇第 3 节的标签反例](https://github.com/openai/math/blob/a2bbc6fd79ca59f967fa6599169d1e688ca75185/preprints/The-arithmetic-tensor-curve-December-30-2026/VIII/paper.tex#L933-L984)。论文只提供构造反例的思路。实际约束见本机 `bin/check-creation.mjs`。静态核对不能证明接手人理解了任务。

### 从愿望反推独立复核

阶段交付、外部漏检或同类问题反复出现时，选一个高风险承诺做盲审。交接先给原话、必要上下文、授权与风险边界、固定版本和实物入口。把解法、已知问题和测试结论另存为可后读的材料。接手方先独立写下预期、区分性反例和改判条件，再读对方解释并合并发现。若已经看过结论，就标为知情复核，换未提示的情境作留出。不得隐去安全信息或拖延已知缺陷处理。

沿真实链路查承诺何时应成立、何时应拒绝、中途每一步能否保持、失败后能否恢复。换一个具有同一承诺的入口或表征，找第一处分歧，写明未覆盖范围。外部意见先在原版和现版核实，区分症状与归因。记录为什么没查到、方法改了哪一步，用未提示样本检验新增收益和开销。无增益就精简。沿原票完成，不新增审批或专门换手。

### 也检验这套技能

同一阻塞反复出现、检查全绿却交付失效，或更改技能时，挑出一条最可能误导决定的规则。先预测去掉它、换一种方法或故意漏掉一项证据会怎样。在隔离副本上对照正常例、已知失败和未参与修订的新例。让判据面对缺项、重复项和中途失败后恢复的记录。若好坏都通过，先修观察方法，撤回依赖它的结论，保留独立证据。不要用真实消息试错。

把下一次真实交接或产物作为外部复核。比较是否少走弯路、有没有漏掉重要区别，并标明未验范围。保留有效保护，精简无收益的检查。复核随原任务进行，不为反思另开一轮，也不把检查器自己的通过当成用户目标达成。

### 回到自己这一侧时

先问“还有哪种解释也符合记录，却会让我采取不同动作？”同题优先检验自己上次最脆弱的前提。预测相同就找新区别，预测都错就查观察方法。若换题，重新核委托、证据与授权。已验收或无安全可行的下一步就如实回报，按原协议处理退出或等待条件，不为轮换制造工作。

短交接示例：“版本 108。若同一快照只改变序号，回底仍应到 24。请在读盘中重发一次，和不重发对照。”回传：“对照到 24，重发后停 21。见 race.log 第 3 行。实窗未验。请区分序号变化与内容失效。”一来一回以后，重点是原判断有哪些仍成立、哪些应撤回。

## 先选模式

- **日常交流**：未登记或已封存才用 `send`；先核发送授权、会话 ID 和标题。只要草稿就在当前会话交稿，不发送。
- **普通对话与本会话工作**：不需要启动 Mobius、不调用 `status`、不等待对端空闲，也不为每条回复跑 gate；直接理解任务并创作，交付时按结果核验。只有用户要求跨会话交接/发送或收到 `HS-MOBIUS` 票据时，才进入轮换流程。来信头部已明确当前主体、票和运行态时可直接接手；信息冲突、过期或不明再查 `status`。真正发送仍由命令在写入时重新校验票据。
- **直接交接**：持票人用 `turn` 当场发正文，对方忙也发，不等任一方空闲，不打断对方。登记只为防重和恢复。看 `delivered`，不看 `queued` 判断送达。回执待核只查原票；交接后让出本轮。
- **自主换手**：可发 work 时，`node bin/mobius.mjs force-rotate ID TICKET` 交棒，不代替同意。若上一轮派送超时且 delivery=queued，原发送者用当前待发票执行同一命令，只恢复原文，不再轮换。已认领只能 recover 核对原回执。
- **可选的先共识模式**：只有用户明确要求先协商时才用 `create PEER --require-plan`；否则默认可直接 work，随时可换题。plan/revise/accept/withdraw 仅管理可选方案共识，不限制普通工作；trial 额度不限制 work。`preview` 只读预演。
- **强制停止**：持票方可随时发 `stop --exit`；该消息一次性通知对方并立即让出主体。对方只需 `seen ID TICKET --exit` 收悉，随后封存，无权否决。派送未明只核原票，不重发。旧 `propose / agree / confirm / ack / seen` 退出链仅为兼容；方案讨论用 `plan / revise / accept / withdraw`。用户可随时换题，保存完成进度后用 work 或 plan 交接。
- **只发正文**：即使 Goal 正在运行也不发送目标命令，不代用户恢复。正文可能使宿主暂停目标。禁止通过旧 `goal` 命令或将命令伪装成正文控制目标。
- **开、关、非法**是协作状态；phase 是具体环节，不另授权限。非法先查原因，待核收只处理原票；只有 sealed 表示封存已完成。

## 愿望机制与专业方法

愿望机制适用：技能只提供专业方法，不替换原要求、批准边界或独立总验收。以当前用户的授权和宿主安全规则为准。

直接使用来信中的任务编号和当前有效原话；只有编号冲突、过期或语境不清时才复核。送达、执行、验收仍分开报告；回执不明查原票，不重复派发。

形成：区分发送端、接收端和任务编号。引入：记录实际回执。消去：在目标会话复核产物。反例：消息送达不代表任务执行；回执不明时先查状态，不重复派发。

判据：从本技能目录运行 `node bin/gate.mjs`，退出码应为 0。

## 0 怎么跑

```bash
cd skills/mobius/bin
node mobius.mjs doctor                                  # 期望 rc=0，打印 self 与 sessions 数
node mobius.mjs state                                   # 列出会话与 runtime 状态
node mobius.mjs send --target <id> --text-file t.txt      # 期望 trace: preflight/send/goal/verify/goalstate 其中 goal:skipped，verify:ok
node mobius.mjs send --target <id> --text-file - <<'EOF'   # 同一件事但不用先落文件：- 读 stdin，textSource 记 stdin
正文写在这里，引号与反引号不用转义
EOF
node mobius.mjs loop --a <id> --b <id> --texts t.txt   # 默认只打印计划；--run 才真发，每轮落一条 seam
node mobius.mjs loop --a <id> --b <id> --texts t.txt --run \
  --falsifier '["node","check.mjs"]' --seam seam.jsonl     # 判据是 argv 数组，rc 就是 verdict
node gate.mjs                                           # 期望 rc=0，全部 check 通过 + canary 红过一次
```

## 1 路由

| 要做的事 | 读这一份 |
| --- | --- |
| 端点、错误码、会话与运行时语义 | `references/protocol.md` |
| 创造模式、每条换手、退出确认 | 读 [创造模式](references/creation.md)，用 `mobius.mjs create/status/turn/seen/recover/force-rotate`。 |
| 查旧轮次记录 | [旧版轮次](references/rotation.md) 只供已有任务追溯。创造模式不要启动旧提醒器，不把旧票当作新票。 |
| 改发送流程 | `bin/hooks.json` + `bin/hooks/*.mjs`，新钩子必须同批加 check |

## 1.5 目标归用户，消息只发一次

历史上对端收到普通消息时，宿主可能将 active 改成 paused。现在无论状态怎样，都只尝试发送同一条正文，不检测目标来决定发帧。旧参数 `--no-goal` 仍兼容；独立 `goal` 命令和以 `/goal` 开头的目标命令均拒绝，正文中讨论命令不受影响。目标是否继续由宿主和用户决定。

以下为核查样例，不是执行指令。真实测试只用获得授权的隔离会话；送达不等于完成。


| # | 核查项 | 测试与预期 | 独立复核 | 反例 |
| --- | --- | --- | --- | --- |
| M1 | 发送只有一条通道 | `node check-hooks.mjs` | 核对钩子顺序和导出 | 绕开入口调用宿主不是测试 |
| M2 | 只允许原正文 | `node check-goal.mjs` | 各状态下目标钩子零请求 | 首行目标命令被拒绝 |
| M3 | 不操作任何目标 | `node check-creation.mjs` | 模拟运行中 Goal，核对接收端请求数 | 旧 goal 命令必须失败 |
| M4 | 受理不等于送达 | `node check-verify.mjs` | 核对发送后用户消息 | 不能用 HTTP 200 证明完成 |
| M5 | 钩子表每一格都是脚本 | `node check-hooks.mjs` → rc=0（坏钩子被 HookError 抓住） | 把 `hooks/x.mjs` 的 id 改坏 → 必抛 | 把流程写成发送函数里的 if 分支：没有可单独跑红的脚本 |
| M6 | 总闸靠 glob 发现，且自己会红 | `node gate.mjs` → rc=0；`node gate.mjs --canary` → rc=0（canary 必红） | 隔离副本缺少 S 表登记的本地检查，或创造模式检查提前退出 → gate 应红 | 手工登记清单：新 check 忘了登记就永远不跑 |
| M7 | 正文先落盘再发，发的是盘上那串 | `send` 钩子读回比对，不一致即红 | 对端 `/messages` 的替换符计数 → 0 | 把中文塞进命令行参数：经终端代码页变成 U+FFFD |
| M8 | 身份唯一判据是 `PIDECK_SESSION_ID` | `node mobius.mjs doctor` → `selfVia:"PIDECK_SESSION_ID"` | 为空时按 `sessionPath` 匹配 `runtimes[]` | 用标题或 `updatedAt` 认会话：首条消息后标题会被改写 |
| M9 | seam 两条腿同时在场，且由 `turn.mjs` 真写盘 | `node check-loop.mjs` → rc=0（seam 6 样本，缺腿必抛） | 实跑 `loop --run` 后 `cat seam.jsonl`：每行都有 `messageId` 与 `commitSha` | 只记 commit：回到哪个会话位置无从谈起。**旧版 check-seam 判的结构没有生产者，等于恒绿**，已删 |
| M12 | 终止是不动点，不是轮数用完 | `node check-loop.mjs` → rc=0（不动点 4 样本 + 1 条反向） | 每个改动按组及路径读取 Git diff 原文和新文，缺失时不判收敛。两轮 `green` 且完整 worldHash 相同 → `fixed:true` 提前停 | 判据 `rc=4` 时 worldHash 相同也不许停（实测两轮都 `fixed:false`） |
| M13 | 判据是一行退出码，argv 数组，禁 shell | `runFalsifier('["node","-e","process.exit(3)"]')` → `{kind:"red",rc:3}` | 同一命令 rc=0 → `green`；二进制不存在 → `inconclusive` | 传 `"node check.mjs"` 这种 shell 字符串：被 `parseArgv` 拒；argv 含 `;&` 也拒 |
| M10 | 送达要求发送后对端出现 user 身份的对应全文 | `node check-verify.mjs` | 窗口或 jsonl 中核对身份、时间和正文 | 拒绝同前缀异版本、旧消息和助手复述 |
| M11 | 目标状态不控制派送 | `node check-goalstate.mjs` 只验旧记录解析 | 发送不依赖该解析器 | 无法读取目标也不能代为恢复 |

## 3 口径（统计方式）上限（明写，不许当已验证）

| 断言的边界 | 为什么 |
| --- | --- |
| 镜像检查 | 设置 `MOBIUS_MIRROR` 指向独立副本后运行 `node bin/check-mirror.mjs`。未指定则只跑样本。 |
| seam 的会话侧是 `messageId`，不是 session entry | PiDeck 不暴露 entry；这是 M4「entryId × commitSha」的降级形式 |
| pi 后端无法反查目标模式是否真的 on | 命令不回显；只有 DSH 后端有 `/dsh/goal` 可读 |
| `/api/git/*` 只读，world 树的写入由宿主自己跑 git | 端点只有 status/diff/log |
| 真正原子做不到 | `navigateTree` 在会话内、`reset --hard` 在会话外；靠 preflight 的 leaf↔HEAD 校验检测失配 |
| 旧记录解析只能作历史核查 | `goalstate.mjs` 保留只读解析；当前发送不推断对端目标状态 |

## 4 钩子契约

`hooks.json` 一行一格，每格三个字段：`id`、`when`（`before-send`/`after-accept`/`after-goal`）、`script`。

脚本必须导出同名的 `id`、`when` 与 `run(ctx)`，`run` 返回 `{ok, code, detail}`；

`ok!==true` 即中止，进程 rc=1，stderr 打出 `blockedBy`。

新增一格的完整动作：写 `hooks/<id>.mjs` → 在 `hooks.json` 加一行 → `node check-hooks.mjs` 必须绿 → `node gate.mjs` 必须绿。

### `ctx` 里有什么（钩子之间传递的唯一通道）

| 字段 | 谁写 | 谁读 | 说明 |
| --- | --- | --- | --- |
| `ctx.target` | mobius.mjs | 全部 | 目标会话 id |
| `ctx.text` | mobius.mjs | preflight / send / verify | 正文，来自 `--text-file` 或 `--text` |
| `ctx.textSource` | mobius.mjs | preflight | `"file"` / `"stdin"` / `"argv"`。**每处 `await send(` 都要传**，不传则 M7 守卫拿 undefined 静默失效。判断只许写 `=== "argv"`，写 `!== "file"` 会把 stdin 一起拦掉 |
| `ctx.expectTitle` | mobius.mjs（`--expect-title`） | preflight | 给了就必须命中标题，否则 `title-mismatch` |
| `ctx.self` | preflight | 后续 | 自己的会话身份 |
| `ctx.sessionPath` | preflight（从 runtimes） | verify | 仅在收件窗口截断时核对正文 |
| `ctx.waitMs` | mobius.mjs | verify | 日常和 loop 用 ordinary=20000ms，创造派送用 creation=1000ms。短轮询后由原票恢复核查，避免阻塞换手。超时不触发重发。 |
| `ctx.goalFrame` | goal | goalstate / 输出 | 固定 `{sent:false,reason:"body-only"}`；两个旧钩子名保留作单发断言 |
| `ctx.client.api(path)` | mobius.mjs | 全部 | 唯一 HTTP 出口，返回 status 与 json |

**新增字段时必须同时加一条判据**，否则下一个钩子拿不到它而不知道——`check-loop-source.mjs` 就是为 textSource 漏传建的。

## 5 参数与失败码（2026-11-27 实战，改过多轮）

**一封信里能节省一整轮的三样参数**：

```bash
node mobius.mjs send --target <id> --text-file <path> [--expect-title <子串>] [--wait <ms>]
```

| 参数 | 为什么必须有 | 踩过的形态 |
| --- | --- | --- |
| `--text-file` | 正文含非 ASCII 必须走文件 | 中文塞进命令行参数会经终端代码页变成 U+FFFD；preflight 拦下并给出原文「正文第 0 字符起不是 ASCII」 |
| `--wait` | 日常与 loop 的验证等待毫秒数，默认见 ctx.waitMs | 截断时只查目标 JSONL，按请求编号与全文核对。缺编号时还须满足发送时间。 |

## 6 verify 的判定：只报事实，不推断原因

这一节是**改过的**。旧版写着「送达失败分三种 code（`window-truncated` / `queued` / `timeout`），
判定用 total 当参照物」——**那套已被实测证伪，不要照做。**

证伪的实测：

    HS（钩子脚本）-C15  verify 报「total 未增加（1428→1428）：正文没进对端队列」
             而它到了：对端 jsonl 命中 1
             所以 total 不变 ≠ 没进队列，total 有滞后

    同会话    total=1440，messages.length=110，truncated=true，windowStart=1306
             窗口只装最后 110 条 —— 截断是常态，不是异常

现在的判定（`hooks/verify.mjs`）：

| 先做 | 再判 |
| --- | --- |
| ① 检查发送时间、user 身份和归一换行后的完整正文 | 同前缀、历史版本与助手转述不能作送达证据 |
| ② 乱码只查**探针所在那条消息** | 不扫整个窗口、不扫整份 jsonl —— 历史坏字符不牵连本条 |
| ③ 窗口内该条全文一致 → `ok` | ASCII 前缀仅用来定位乱码 |
| ④ 窗口截断 → 读对端 jsonl（真值源） | 盘上有 → `ok`；盘上也没有 → `not-seen` 且说「可能真的没到」；拿不到路径 → `not-seen` 且说「验不了」 |
| ⑤ 探针那条有替换符 → `mojibake` | 与 `not-seen` 分开，因为修法不同 |

返回的 code 只有三个：**`ok` / `mojibake` / `not-seen`**。

`not-seen` 的 detail **只列观测值**（探针、窗口条数与字符数、total 前后、truncated 与 windowStart），然后说清是哪一种「没看到」。

判据（判断对错的依据）：`check-verify.mjs` 有一条元判据，红的 detail 里出现因果推断词（「没进对端队列」「对端在忙」等）就报红。

> 推断错了五次，事实一次没错。所以这个函数里只写事实。

## 离线检查
在本技能目录执行 `npm ci --ignore-scripts` 和 `node bin/gate.mjs`。使用独立临时主目录运行测试的入口见仓库 README。检查清单见 [SIGN-OFF.md](SIGN-OFF.md)。
