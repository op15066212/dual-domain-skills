# 莫比乌斯换手与救援形式化

协议模型：`Mobius.lean`。Lean 4 `leanprover/lean4:v4.35.0`、仅导入 `Std`；从本目录运行 `lake build`。当前通过，无 warning/sorry；证明仅依赖 Lean 标准公理（详见回执：hiddenInterruption 无公理）。

## 证明的性质

- `handoff`：在核验阶段，接受裁决要求异人、同版本、同票；下一轮求解人是本轮核验人，轮次加一。
- `freshOnly` 要求两端采样明确空闲、有效且允许救援。样本里的 armed 表示允许救援，来源是手动 arm 或满足条件的自动模式。
- `automatic_guard` 证明仅自动模式下，未启用、票不符合条件、已取消或登记未满 30 秒都不能累计空闲时间。
- `unattended_progress` 用两档采样的具体时间线证明，即使无人手动 arm 也可达到提醒条件。快速模式的超期样本不能接续旧计时。它不承诺宿主持续在线或消息一定送达。
- `cut`：坏样本或过期样本切断历史，任意后续轨迹不可能继承之前 credit。
- `once` / `noReplay`：每张票至多一次 claim/发送尝试；重启、uncertain、sent 不重试。崩溃可造成 0 次发送，但不能通过自动重放变成第二次。
- `witnesses`：快速模式 7999/8000 毫秒边界、长间断、成功换手、发送一次和未发送的具体样本。默认模式数值由 Node 测试覆盖。
- `hiddenInterruption`：若 busy 恰好发生于两次轮询之间，它与全 idle 的观测序列相同；有限轮询不可能排除此种不可观测事件。

## 逻辑范围与条件

这是对协议状态转移的独立数学模型，不是从 JavaScript 自动抽取的模型，也未证明实现与模型的 refinement。identity、freshness、active runtime、同源双端采样、锁串行化、原子重命名和哈希票唯一性被抽象为 `Sample.valid/key` 或原子事件。运行时/持久化仍依赖隔离 Node 测试和两人部署核验。哈希碰撞、文件系统异常、宿主 API 同时呈现一致但陈旧数据不在定理范围内。

角色模型用 `Bool` 表示数学 Z/P。`issue` 是准许调用发送，不保证对方收件。只对同一份持久账本证明不重放。不能保证永不漏发、识别人工 ACK 或在最后一次检查之后状态不再改变。

复验：

`lake build`

`lake env lean -DwarningAsError=true Mobius.lean`

`node ../bin/check-relay.mjs`

`node ../bin/check-relay-recovery.mjs`
