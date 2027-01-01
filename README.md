# 双域协同技能集

七个可以分别使用的中文 Agent Skills，配合[双域协同 2.0](https://github.com/op15066212/dual-domain-agent/blob/2f7c0b55388d3f28824cb6c013a6e54e9a12f494/PROMPT.md)。从一个能区分两种解释的问题开始，保留可以复查的证据。

七个技能共用上方链接选定的提示词版本。更新时核对原件，同步独立技能和交接说明中的链接，再运行 `npm test` 检查版本是否一致。

| 想完成的事 | 技能 | 可以核对什么 |
|---|---|---|
| 梳理论点之间的反驳 | [argumentation](skills/argumentation/SKILL.md) | 在有向图中计算接受、拒绝和未决集合 |
| 检查组合证明 | [combo-protocol](skills/combo-protocol/SKILL.md) | 区分可达到的例子和适用于所有构造的界 |
| 分析自指、循环和收敛 | [eigenform](skills/eigenform/SKILL.md) | 逐步复算状态、相位和周期 |
| 管理两人轮换 | [mobius](skills/mobius/SKILL.md) | 核对工作票、交接顺序、收件和接管 |
| 把技术说明改写成易读中文 | [plain-chinese](skills/plain-chinese/SKILL.md) | 保留限定词、数据、条件和下一步 |
| 多任务分工和去重 | [reactive-dispatch](skills/reactive-dispatch/SKILL.md) | 接管前核对任务、权限、可写范围和已完成工作 |
| 复核不同判断 | [second-order-cot](skills/second-order-cot/SKILL.md) | 对照证据、反例和改变结论的条件 |

## 两分钟试用

安装 Node.js，进入仓库根目录。不需要模型密钥。以下命令只运行组合计数和论证图示例。

```sh
node skills/combo-protocol/verify.mjs
echo '{"nodes":["a","b"],"attacks":[["a","b"]]}' | node skills/argumentation/argumentation.mjs
```

第一条穷举长度为 0 到 12 的二进制串，对照递推。第二条只有 a 反驳 b，结果中 `grounded` 应只含 a。给别人使用时，请补充每条反驳的依据。

## 选择技能

使用支持 `SKILL.md` 的宿主时，把所需技能的整个子目录复制到该宿主的技能目录，保留脚本和参考文件。按宿主说明重新加载。已有同名技能时先比较内容并备份。每个技能开头的 `description` 说明适用条件。

只需要写作、分析或数学方法时，可以直接阅读对应文档。多任务分工提供协作约定，需要使用者自行指定任务及记录目录。文中的目录只是示例。

## 离线检查

需要 Node.js 和 npm。首次安装会从 npm 获取莫比乌斯使用的 XState。测试入口为子进程创建临时主目录，通信测试使用本地回环和模拟数据。

```sh
npm ci --prefix skills/mobius --ignore-scripts --no-audit --no-fund
npm test
```

七项均运行示例或测试。使用 `node skills/reactive-dispatch/verify.mjs dispatch.jsonl` 检查自己的派单记录。Lean 模型另用 [elan](https://github.com/leanprover/elan) 和各自的 `lean-toolchain` 检查。

```sh
(cd skills/eigenform/lean && lake build)
(cd skills/mobius/formal && lake build)
```

## 使用莫比乌斯之前

真实派送需要已授权的 PiDeck 本机服务、兼容的 API 和可辨认的会话。设置 `PIDECK_TOKEN` 与可选的 `PIDECK_PORT`（默认 8765），也可用 `PIDECK_SETTINGS_PATH` 指向设置文件。令牌优先，其次是指定文件，最后尝试 Windows 的 `APPDATA`。服务只连本机。先看[协议](skills/mobius/references/creation.md)，再决定是否启用实际派送。不要在公开问题或日志里贴令牌、私有消息、运行账本或原始会话。运行命令前请检查作用范围，尤其是会发消息或执行外部命令的例子。

预演、尝试发送、接收方核收、开始处理和工作完成各需各自的证据。测试通过只覆盖给定样本，不能保证接手方理解任务，有限枚举也不能替代一般数学证明。

## 许可

本仓原创内容使用 [MIT 许可证](LICENSE)。外部链接、引用资料及依赖分别适用其原有许可。
