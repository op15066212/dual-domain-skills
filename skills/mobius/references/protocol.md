# protocol · PiDeck 端点（只留莫比乌斯用到的）

## 0 类型

核对 HTTP 状态与响应内容。即使返回 200，仍要区分业务错误、空结果和实际成功。**「不可用」常被设计成 200 加空值**——空数组不等于端点坏了。

| 用途 | 端点 | 方法 | 关键字段 |
| --- | --- | --- | --- |
| 探活（唯一不要令牌） | `/api/health` | GET | 200 |
| 一切清单 | `/api/state` | GET | `sessions[]` `runtimes[]` `projects[]` `pendingUiRequests[]` |
| 进程活着没有 | `/api/sessions/runtimes` | GET | `sessionId` `agentId` `runtimeGeneration` `status` `isStreaming` |
| 建项目（一个 worktree） | `/api/projects` | POST | `{path}` → `{project}` |
| 建会话 | `/api/sessions` | POST | `{projectId}` → `{session}` |
| 派单（同步 accepted） | `/api/sessions/<id>/prompt` | POST | `{requestId, message}` → `result.accepted` |
| 读记录（有界窗口） | `/api/sessions/<id>/messages` | GET | `messages[]` `total` `truncated` |
| 运行时状态 | `/api/sessions/<id>/runtime/state` | POST | `isStreaming` `isTurnActive` `isCompacting` `contextTokens` |
| 命令表（判有没有 goal） | `/api/sessions/<id>/runtime/commands` | POST | `result.value.value[]` 里 `name` |
| 中止当前回合 | `/api/sessions/<id>/runtime/abort` | POST | 进程留着 |
| 手动压缩（I3） | `/api/sessions/<id>/runtime/compact` | POST | `prompt?` |
| 重启 | `.../runtime/stop` + `.../runtime/activate` | POST | 新 `runtimeGeneration` = N+1 |
| 删记录 | `/api/sessions/<id>/delete` | POST | `{deleted}`（`false` 也是 200） |
| 应答扩展的确认请求 | `/api/ui-response` | POST | `{sessionId, requestId, agentId, runtimeGeneration, response}` |
| 读世界树（只读） | `/api/git/status` `/diff` `/log` | GET | `?projectId=` |

运行时动作除 `activate` 外都要 `body.target.sessionId` 与路径 id 相同，不一致返回 400 `runtimeTargetRequired`；`agentId` 是真闸，`runtimeGeneration` 除 `stop` 外也是。


以上接口需要兼容的 PiDeck 版本。发送结果不明时先查原消息，不重发。
