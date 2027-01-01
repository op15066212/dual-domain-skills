---
name: argumentation
description: "反驳关系可列成图时，计算 grounded、stable、preferred 语义并报告未决项。不用于单一事实；不替代 second-order-cot 的多视角比较。"
---

# argumentation · 抽象论辩框架

## 愿望机制与专业方法

愿望机制适用：技能只提供专业方法，不替换原要求、批准边界或独立总验收。以当前用户的授权和宿主安全规则为准。

按[双域协同 2.0](https://github.com/op15066212/dual-domain-agent/blob/2f7c0b55388d3f28824cb6c013a6e54e9a12f494/PROMPT.md)核验。先预测撤去一条反驳边会改变哪些结论，再从原话核实边的方向和依据，重算后用未参与建图的例子复查。两项互相反驳时，grounded 未决，不能把任一 preferred 解当成授权。

两图都接受甲时也要保留反驳边。例如第一图只有甲反驳乙，第二图甲乙互不反驳。同加乙反驳甲后，按 grounded 语义，第一图甲乙未决，第二图接受乙、拒绝甲。

重命名论点时，连同出处和反驳边一起映射。用原图独立查一条有方向的边，再把结论译回。只比接受数量会漏掉甲、乙对调。

把证据连到具体主张，标明必要前提和独立支持。先核共用来源。撤掉一条证据时，逐条检查哪些反驳边仍成立，再重算扩展。

形成：区分原话、主张和反驳边。引入：列出支持与反对证据。消去：撤掉争议前提后重算，保留独立结论。反例：两项同级互斥时不得按编号选胜者。


```text
输入 := { nodes: string[], attacks: Edge[] }
Edge  := ["a","b"] | { from: "a", to: "b", why: "引用的原句片段" }
输出 := { grounded, stable, preferred, undecided, verdict, witness }
```

**每条边都要填得出 `why`。** 填不出，它只是「我觉得 a 反对 b」，不是反驳关系。对象写法缺 `why`（缺失或全空白）的边不进 `R`，键 `"a->b"` 记进 `witness.missing`，`verdict` 报 `instruction-only`——补上出处的原句后重跑。

数组简写 `["a","b"]` 不在输入里留出处，只在复算（用代码重跑一遍得到同一个数）和自检时用；结论要给别人看时用对象写法留痕。

顶层只认 `nodes`、`attacks`；未知字段（如 `edges`）或指向不存在节点的边 rc=2，不能静默退成无冲突图。

**看结果先看 `verdict`，再看 `witness.missing`。** 缺 `why` 的边是被**丢掉**不是报错：实测删掉一条后 `grounded`、`stable`、`undecided` 和完整图一模一样，只看这些字段会以为图是完整的。

节点 id 必须为非空字符串，不能含空字符或 ->。后者是 witness.missing 的分隔符。

本文件的 `verdict` 与 `eigenform` 的 `Verdict` 不同域；同名 `instruction-only` 按各自定义报告，互不代入。

## 1 F 生成（谁做的、怎么做）

F := 立场集合 → 论证图 G = (A, R)

```text
A := 论点集合              // 每个元素是一条能被单独否定的主张
R ⊆ A×A := 攻击关系        // (a,b) ∈ R 读作「a 反驳 b」
输入 := {"nodes":["a","b"],"attacks":[["a","b"]]}
```

- 谁做：主张的持有者（人或模型）**手写** `attacks`；本技能不自动抽取攻击关系——抽取不可复算。
- 怎么做：`node argumentation.mjs graph.json`（`graph.json` 是照 §0 自己写的输入，样例见 §8），或从 stdin 传。
- 输出：单份 JSON，字段 `grounded`、`stable`、`preferred`、`undecided`、`verdict`、`witness`；无时间戳、无进程号（PID）、无绝对路径，同一输入 stdout 逐字相同。

## 2 D 域

D := 有 ≥2 个互相冲突的主张，且能说出「谁反驳谁」前两条同时成立才进本技能，第三条是分工：

1. 主张数 ≥2，且至少一对在同一争点上不能同真。
2. 每条边都能指名道姓：「`a` 的哪句话否掉了 `b` 的哪句话」。
3. **互斥**：需要先出视角表（谁在看、看到什么）→ 归 `second-order-cot`；需要判「自指是否成立 / 是不是不动点（反复作用后不再变化的值）」→ 归 `eigenform`。本技能只接它们交过来的边集，不重复跑。

只满足 1 不满足 2 = 观点不同，不是论辩图；见 §7。

## 3 存在性

- **grounded 恒存在**：特征函数 `F(S) = { a | a 的每个攻击者都被 S 攻击 }` 在有限幂集上单调（S ⊆ T ⇒ F(S) ⊆ F(T)），由 Knaster–Tarski，从 ∅ 迭代必得最小不动点，代价多项式。
- **preferred 恒存在至少一个**（任一极大 admissible 集），按位掩码从大到小枚举，向子集传播覆盖标志。筛选时间 O(n·2^n)，辅助空间 O(2^n)，不含输出排序。
- **stable 不一定存在**：自攻击单点、三点环、`a↔b` 且两点各自带自攻击，都无稳定解；这时 `stable` 是 `[]`，落 no-consensus。自攻击只加在一点时不算：`a↔b` 加 `a→a` 仍有稳定解 `[[b]]`，落 contested。
  **多解不是无解**：`a↔b` 有两个稳定解，落 contested。
- **undecided 恒有定义**（可以为空集）。

## 4 构造

```text
admissible(S) := S 内无互相攻击 ∧ ∀a∈S: a 的每个攻击者 b 都被某个 s∈S 攻击
grounded      := lfp(F, ∅)                       // 迭代到不动点
stable(S)     := S 内无互相攻击 ∧ ∀b∉S: 某个 s∈S 攻击 b
preferred     := { S | admissible(S) ∧ 不存在 admissible(T) 使 S ⊊ T }
undecided     := A \ (grounded ∪ { b | 某个 s∈grounded 攻击 b })
```

`stable` 与 `preferred` 是**解的列表**（每个解是升序数组），不是交集：`a↔b` 报 `[[a],[b]]`。空列表 = 一个解都没有。

**解与解的顺序**：先比元素个数（少的在前），同个数逐元素比字符串。同一张图跑两次 stdout 逐字相同，靠的就是它。

`grounded` 只给一个集合，三者构成 Dung 的 IN / OUT（反对态） / UNDEC 三分：`grounded` = IN，被 grounded 攻击的节点 = OUT（已被推翻），`undecided` = UNDEC。

被推翻的节点不重复出现在 `undecided` 里——`A \ grounded \ undecided` 就是 OUT 集，信息不丢。

枚举上限：`|A| ≤ 12` 枚举全部 `2^|A|` 个子集求 stable 与 preferred；超过 12 只算 grounded，两者报 `"skipped"`、verdict 报 `undetermined`，有边被丢弃时改报 `instruction-only`。算不了就说不猜，不报错退出。

字段与 verdict（按下表取首个成立的条件）。旧版将部分共识也标为 agreed，调用方请同时处理新增的 partial-consensus。

| verdict | 条件 |
| --- | --- |
| `empty` | 无节点 |
| `instruction-only` | `witness.missing` 非空：有边因缺 `why` 被丢弃，这张图不是作者画的那张 |
| `undetermined` | `\|A\| > 12`，stable 未枚举（`"skipped"` 不是空列表，别按 agreed 读） |
| `agreed` | `\|A\| ≤ 12`，grounded 非空、stable 唯一且 undecided 为空 |
| `partial-consensus` | grounded 和 stable 非空，但仍有未决点或多个稳定解 |
| `contested` | grounded 空、stable 非空 |
| `no-consensus` | stable 为空列表（一个稳定解都没有） |

## 5 观察者（也就是谁在看、看到什么）

- 本技能是计算器，不判现实真假。攻击边由人建立；换边集可以反转结果，那是输入差异。
- 图上「被推翻」≠ 现实中「是错的」：一条边只代表某个观察者，也就是谁在看、看到什么，认为 `b` 被 `a` 否掉。
- `second-order-cot` 给视角表，本技能给反驳图；建边还须从依据或原话取 `why`。
  取不到原句的对象边按缺证据处理；只有观点不同、不能指名反驳者时留在视角分析。
- **不替代**：分阶段执行、不并跑。四段的顺序与交付前复审的两级出口见 `eigenform` §7，那边是真值，本文件不重述。

## 6 轨迹

- 生成轨迹（过程记录）：grounded 从 ∅ 单调上升，最多 `|A|` 次严格增长到不动点；缩小或摆动是实现错误。
- 复算：同一输入两次 stdout 逐字相同；`verify.js` 任一用例失败即 rc=1。扰动方向不固定：单调性只管同一张图内，跨图比较没有方向。
- 承重边只能「删除后重算」逐条实测；与删前比较，grounded 任一方向变化才算参与该结论。

## 7 边界

- 只处理「能说出谁反驳谁」的分歧。仅「观点不同但说不出反驳关系」不是本技能的输入；硬凑边会把噪声当结构。 不判真假、不判权重（加权论辩 AF、偏好 AF 不在内），也不自动从自然语言抽边。
- 循环论证不报错：`a→b→a` 是互否 → contested（两个稳定解）；三点环 `a→b→c→a` → no-consensus（唯一 admissible 集是 ∅）。

## 8 载体与自检

```bash
echo '{"nodes":["a","b"],"attacks":[["a","b"]]}' > graph.json && node argumentation.mjs graph.json   # stdin: node argumentation.mjs < graph.json
node verify.js                          # rc=0 = 语义钉住
```
