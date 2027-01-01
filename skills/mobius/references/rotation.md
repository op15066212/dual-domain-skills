# 旧版轮次记录与待办提醒

以下是已有旧任务的兼容说明。新创造模式请读 [每条消息轮换](creation.md)。两套记录不互相授权。旧提醒、交接和目标帧不能绕过创造模式。不要自动迁移旧票或把旧版暂停当作双方退出。

两个已同意协作的 PiDeck 会话使用同一个本机状态文件。版本、证据和轮次保存在文件内。不要写入密钥、租约号、未公开证明。命令从本技能目录执行。STATE 表示同一个可信绝对路径，PEER 是对方会话 ID。已有协作直接读 status，禁止重新初始化。

## 两人各自启动一次

	node bin/rotation.mjs init STATE PEER "共同任务"
	node bin/rotation.mjs status STATE
	node bin/relay.mjs start STATE
	node bin/relay.mjs status STATE

只有首位求解人执行 init。两个会话分别启动自己的观察进程并核对两个 alive；每个进程核对双方身份和运行时，只有非待办方可申请按票救援。观察进程不执行数学研究，不续租，不调用目标命令。可随时执行 node bin/relay.mjs stop STATE 停掉本方观察。双方停用时各自执行一次；这与记录研究暂停分开。断电或重启后先核查 status 再按需启动。

## 用户原话优先

双方每轮先读 status 中的 userRequest.source，核对原话及更新，不得用通知或对端回执替换用户意图。文件只在本机保留，版本修订另存，不覆盖历史；已同意的任务状态不因新回执改写。若有更新，由收到用户消息的会话核对其真实来源和适用范围，再执行：

	node bin/rotation.mjs pin STATE TICKET MESSAGE_ID ABSOLUTE_TEXT_PATH SHA256

脚本查本人消息窗口，按消息 ID、角色、原文全文和 SHA-256 核对；拒绝 HS- 协作回执和已知自动上下文。角色字段本身不足以证明是真人。窗口缺失时不得凭摘要伪造绑定。状态票随原文更新而失效，轮次和角色保持不变。更改代码后双方分别 stop、start 本方观察器，查看 currentBuild 和 alive 是否均为 true。
## 每次只处理当前票号

从 status 读取 round、solver、reviewer、due、next、ticket。使用收到请求时的 TICKET，过期应拒绝并重查任务、版本和分工，禁止拿新票照抄旧请求。审核后无论 pass 还是 revise，核验人接下一轮求解，上一轮作者改为核验人。原子写入时重查票号，脚本不代人判定证据真伪。

	node bin/rotation.mjs submit STATE TICKET VERSION "产物入口"
	node bin/rotation.mjs review STATE TICKET VERSION pass "独立证据和未覆盖范围"

若下一位核验人已经登记暂停，改用 queue 代替 submit。此时产物已登记，对方本人先执行 resume 再核验，角色不会跳过。发送交接正文一律走 mobius.mjs send --no-goal，附版本、下一步、实际进程和接手人。对方的明确 ACK 或对应版本的 review 才算回执。

## 暂停

	node bin/rotation.mjs request-stop STATE TICKET "剩余工作、实际状态及责任人"
	node bin/rotation.mjs ack-stop STATE TICKET ID
	node bin/rotation.mjs decline-stop STATE TICKET ID
	node bin/rotation.mjs cancel-stop STATE TICKET ID
	node bin/rotation.mjs resume STATE TICKET

停前双方读对端实时状态；当前待办人不能申请暂停。发起人发送交接编号 ID 后，仅对方可确认或拒绝，仅发起人可撤回。每步使用该步对应的票。尚未确认就不得登记暂停。已暂停的协作者只能本人恢复协作标记。用户明确停止工作时优先服从并关闭提醒。

发起人收到本人回执后，停前必须再运行下列命令。只有退出码 0 且 permitted 为 true 才能按本轮交接暂停。若票号改变、对方空闲、缺少任一观察进程或检查失败，先重查 status 与工作进展，按需由本人 resume 后继续，不得互等。

	node bin/stop-check.mjs STATE ID

检查逐轮核对提交者、裁决者和交接 ID。不要原样交换旧产物后让作者自审。版本优先使用内容 SHA-256，非哈希版本同时比对入口。票号约束当前状态，不能防止手工绕过、进程崩溃或伪报产物来源。

## 待办无人推进时

安装依赖用 `npm ci --ignore-scripts --no-fund --no-audit`。采用 [XState 5.33.5](https://github.com/statelyai/xstate)（MIT）的纯状态转换。只有新样本能触发转换，后台无独立定时发送。沿用 rotation 的 wx 独占锁和同目录原子替换，不按锁龄抢占。Windows 路径先取真实路径，拒绝硬链接。

正常 submit/review 和本人 ACK 仍走原交接流程，不由提交动作发救援。持续研究的两人分别用 `node bin/relay.mjs start STATE --fast --auto-rescue` 启用无人推进提醒。未给 --auto-rescue 仍只接受人工 arm。切换时先核对 status；若旧进程仍在，先 stop 本人并确认退出。两端须分别检查 alive、currentBuild、autoRescue。status 的 alive 包含版本判断，不能单凭 false 断言 PID 已退出。

自动模式仅处理最后动作为同轮 submit 或上一轮 review、角色匹配的待办。自登记起先留 30 秒正常交接时间；同票未变且无暂停/停工请求，才从新样本起算双端空闲。旧票不会继承计时。计时达到下述门槛后经两次复核最多向待办方发一条普通提醒。即使双方此前有过对话或 ACK，也只看实际轮次是否推进，不读取聊天推断完成。初始状态、pin、排队和停工协商不自动救援。

非待办方可用 `node bin/relay.mjs cancel STATE TICKET` 禁止同票自动提醒（重启仍有效）；明确恢复该票救援才执行 `node bin/relay.mjs arm STATE TICKET`。已进入发送的消息无法撤回。手工 arm 不必等 30 秒，仍须完整双端空闲。明确停止时按用户要求关闭观察器，不得当成无人推进。已尝试同票不重复提醒；观察器不能代替接手人推进、也不能确保其一定响应。

默认采样间隔上限为 5 秒，须连续观测到双方空闲 20 秒。快速模式 `node bin/relay.mjs start STATE --fast` 间隔上限为 4 秒，须连续观测到双方空闲 8 秒。每轮提前 500 毫秒唤起，超过上限 1 毫秒即清零。两端状态源须一致，缺行、运行中、未知、采样失败、运行代次或标题变化、票号变化及进程重启均不能继承计时。轮询无法证实采样之间的瞬时变化。连续三次异常停用本端。版本变化须两人各自重启并复核 alive、currentBuild 与 build。形式化见 [Lean 模型及边界](../formal/README.md)。

认领和发前复核时均在锁内重新采样。reserved 表示已预留，发送前先记 uncertain，只有发送命令正常退出、目标与正文 UTF-8 字节数相符、确认只发正文，且五步记录依次为 preflight:ok、send:ok、goal:skipped、verify:ok、goalstate:ok，才记 sent。缺项、乱序、重复、矛盾或无法解析都保留 uncertain。未决先核实，旧版 delivered/unconfirmed 和新版尝试记录一律不自动重发。送达不代表本人 ACK 或完成。崩溃残锁必须核查进程及文件，禁止擅自清除。

使用 node bin/check-rotation.mjs 和 node bin/gate.mjs 复核。测试包含重放、角色对调、自审、双停、拒绝暂停、暂停排队、重复提醒和发送结果未知。

端到端复算用 node bin/relay-loopback.mjs。它在临时目录启动本地模拟宿主，跑实际观察进程与发送钩子，验证重启后不重发、旧票不能改动状态。测试已接入 check-rotation.mjs，不向真实会话投递。
