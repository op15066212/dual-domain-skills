# 离线检查清单

这里只列可复现的检查，真实会话另行验收。

## 一、检查命令

|编号|脚本|
|---|---|
| S1 | `node bin/check-creation.mjs` |
| S2 | `node bin/check-doc-codes.mjs` |
| S3 | `node bin/check-encoding.mjs` |
| S4 | `node bin/check-goal.mjs` |
| S5 | `node bin/check-goalstate.mjs` |
| S6 | `node bin/check-guards.mjs` |
| S7 | `node bin/check-hooks.mjs` |
| S8 | `node bin/check-loop-source.mjs` |
| S9 | `node bin/check-loop.mjs` |
| S10 | `node bin/check-mirror.mjs` |
| S11 | `node bin/check-preflight.mjs` |
| S12 | `node bin/check-relay-recovery.mjs` |
| S13 | `node bin/check-relay.mjs` |
| S14 | `node bin/check-rotation.mjs` |
| S15 | `node bin/check-sample-path.mjs` |
| S16 | `node bin/check-signoff-coverage.mjs` |
| S17 | `node bin/check-stdin.mjs` |
| S18 | `node bin/check-verify.mjs` |

## 二、修过的缺陷

|编号|场景|
|---|---|
| D1 | 换行表示不一致 |
| D2 | 混用来源 |
| D3 | 乱码与未观察到混淆 |
| D4 | 用计数猜测是否入队 |
| D5 | 消息窗口被截断 |
| D6 | 旧消息干扰新记录 |
| D7 | 跨行误判 |
| D8 | 循环发送缺少正文来源 |
| D9 | 收件方标题不符 |

## 二之补、检查对应关系

|编号|检查|位置|
|---|---|---|
| D1 | `check-verify` | mobius |
| D2 | `check-verify` | mobius |
| D3 | `check-verify` | mobius |
| D4 | `check-verify` | mobius |
| D5 | `check-verify` | mobius |
| D6 | `check-verify` | mobius |
| D7 | `check-verify` | mobius |
| D8 | `check-loop-source` | mobius |
| D9 | `check-preflight` | mobius |

## 三、范围

仅含本仓检查。脚本与声明能互相核对，仍需实际运行。
