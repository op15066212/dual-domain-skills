---
name: eigenform
description: "自指、悖论与迭代收敛：给出算子、定义域与初值，复算不动点或周期。普通线性流程不使用。"
---

## 愿望机制与专业方法

愿望机制适用：技能只提供专业方法，不替换原要求、批准边界或独立总验收。以当前用户的授权和宿主安全规则为准。

判周期要比较决定下一步的完整状态。例如轮流执行加一、加零、减一，前两步后数值相同，下一步却分别是加零和减一。保留相位再验。

换坐标后，用同一起点分别算“先走一步再换坐标”和“先换坐标再走对应的一步”。核对完整状态和相位。只比周期长度，起点错一拍也能通过。

步长变小不等于收敛。改变精度和初值，独立计算原算子的残差；若结论翻转，保留轨迹，暂不宣称收敛。

形成：给出算子、定义域和初值。引入：证明不动点或提供精确周期。消去：代回原算子验证，声称最小周期还要排除更早返回。反例：步长很小也可能持续漂移；达到迭代上限只能报告未决。

下面的五种判定仅适用于给定算子与定义域，不是其他任务的验收结论。

# eigenform · 形式卡

用途：把自指问题写成算子、域、候选不动点和可复算（自己再算一遍）判据；不是对任意程序都可判定的保证。

运行 node verify.js --verbose 核对样例。数值轨道的 undetermined 表示有限步精度不足，不作收敛结论。

## 1 类型

```text
Domain  := Set<Any>                 // 自反域：允许 F 作用于自身
Op<A>   := (A) -> A
Problem := { F: Op, D: Domain, X0?: Any, N?: Int, Σ?: Op[] }
Verdict := convergent | oscillating | divergent | out-of-domain | instruction-only   // 五值封闭，无 unknown
```

## 1.5 判定的复算依据（witness）

```text
Witness := { step: 1..5, cond: string, value: Any }
```

除 `instruction-only` 外，每个 `Verdict` 必须附 `witness`：走到 `decide` 的第几步、哪条条件成立、它的取值是什么；`instruction-only` 正是写不出 witness 时的兜底（§3 第 1、3 步）。

- 写得出的 witness，第三方能用同一份 `Problem` 复算出同一个 Verdict。
- 写不出的，只能算 `instruction-only`——不是错的结论，是没算过的结论。

`encodable(F)` 无自动判定式；witness 要说明自应用所需的编码约定。给不出约定或构造证明就返回 `instruction-only`。

## 2 构造（S1–S3）

```text
sup(F)     := 含 D 且对 F 封闭的最小域          // 扩域判据（S2）
defined(P) := J ∈ sup(F)                       // 序 1 存在性：无形式解则无不动点
J∞(F)      := lim n→∞ F^n(X0)                  // 无限拼接（§4：J = F(F(F(…)))）
                  // 轨迹有极限时它就是 F 的不动点。轨迹没有极限时（oscillating）这个极限不存在，
                  // 此时 J 指「该算子的不动点」而不是「这条轨迹的极限」——§5 #3 的 x↦1/x 就是这样：
                  // 不动点是 1，但 x₀∉{0,1,−1} 时轨道 2-周期、永不收敛到 1。两者都要写进 witness。
Jλ(F)      := let G = λx. F(x x) in G G  // Church–Curry（1930s）
encode(F)  := (F, X) ↦ (f̂, x̂)                  // 集合论中 x x 非法：编码规则外部约定
```

## 3 判定（按序，先到先判；论文 §3）

```text

decide(P):

1  if not defined(P)      -> extend(P.D) then re-decide; else instruction-only   // 无形式解：能扩域就扩域重算，扩不了才交人工

2  if F(J) != J           -> error(domain | construction)        // 证明义务：构造下恒等（Lean iterate_stable），无运行时分支

3  if encodable(P.F)      -> J := Jλ else J := J∞                // 只定构造口径，不产出 Verdict；人工判断，见下注

4  if observer ∈ P.D      -> witness.reflexive := true else false  // 观察者是否入环，不产出 Verdict

> `observer ∈ P.D` 须写明观察者与采样方式；无法核对就标未验证，不凭空填成已成立。
  5  return (orbit(P.X0, P.N), witness)                             // 见 §4 轨迹表；witness 见 §1.5
```

判不出时不猜走 Jλ 还是 J∞，返回 `instruction-only`，与第 1 步「无形式解」同格：只能靠人工指令推进。

## 4 迭代与轨迹（操作化层；论文只有 §4 的无限拼接）

```text
run(O, A, Σ, N):                 // O = 对象，A = 分析器，Σ = 允许操作，N = 预算
  for n in 0..N:
    h[n] = snapshot(O)           // 每步可回滚
    d[n] = A(O)                  // 缺陷集，每条带证据
    if d[n] = ∅ and verify(O, d[n]): return converged(O)   // 终点判据；中途命中只是省步数
    p[n] = plan(d[n], Σ)         // 顺序：先删（重复 / 过期 / 已并入正文的段落）→ 再就地改 → 最后新增；最小完整改动，风险分级
    O    = apply(O, p[n])
    v[n] = verify(O, d[n])       // 缺陷证伪，而非「改过」
  return out-of-budget(O, d[N]) // 终点 = d[N] = ∅ 且 verify 通过；|d| 的升降只用于区分 divergent / oscillating，不作收敛判据。报告剩余缺陷，不宣称完成
```

形式化：`Eigenform.Run`（`Step.rollback` / `runSteps` / `rollback_runSteps`）——回滚语义可证，轨迹（每一步留下的记录）判定仍走 Lean `Eigenform.Core.classify`（与 §4 轨迹表同一判定标准）；

该函数只覆盖 convergent / oscillating / divergent 三值，out-of-domain 与 instruction-only 由 §3 第 1 步与越界判据给出，本库未形式化。

| 轨迹 | 判据 | 处置 |
| --- | --- | --- |
| convergent | 终点：d[N] = ∅ 且 verify 通过（Lean 侧 `classify d N = convergent`，其 d 是缺陷计数 `Nat`：`d N = 0` 即这里的集合 d = ∅）；\|d\| 是否单调不作判据 | 完成，J = O |
| oscillating | 未到终点且不属于 divergent；这是三值分类的剩余项，不等于已证周期轨道 | 换域或换算子 |
| divergent | 未到终点，且 \|d\| 连续两轮上升、中间无下降 | 回退 h[0]，重定义域 |
| out-of-domain | x₀ 或落点越出 D，或改动 ∉ Σ。数值载体不读 D，仅用非有限值或绝对值 >1e6 作代理；它与数学越界可能不同 | 回退该步；明报代理与数学判定差异 |
| instruction-only | 走不到第 5 步：defined 失败且禁止扩域，或 encodable 判不出（§3 第 1、3 步） | 补人工指令，不算完成 |

## 5 原典用例

读这张表要记住三条：

- 表中 F、J 转述原典；verdict 是本技能的推导，不是原文断言（得出的结论）。

- 可数值化的用例由同目录 `eigenform.mjs` 复算：跑 `node eigenform.mjs`，看最后一行 `RESULT` 的 `fail` 是不是 0（条数以那一行为准，别抄这里）。

- 表的结构通过不证明内容；语义复算看 `eigenform.mjs`，上限见 §7。

| # | F | D | J | verdict | 原典节号 |
| --- | --- | --- | --- | --- | --- |
| 1 | X ↦ {X}（无限嵌套盒） | 非良基集合 | 无限嵌套盒 W = {W} | convergent | 4 |
| 2 | x ↦ 2 + 1/x | R | 1+√2（另一根 1−√2 排斥） | convergent | 4 |
| 3 | x ↦ 1/x | R∖{0} | 1 | oscillating（x₀∉{0,1,−1} 时 2-周期） | 4 |
| 4 | x ↦ x² − 2 | [−2,2] | 2、−1 | out-of-domain（x₀=3 落在 D 外；不动点 2、−1 仍在 D 内） | 4 |
| 5 | x ↦ x + 1 | R（禁止扩域） | ⊥ | instruction-only（无不动点且 Σ 不许扩域，只能交人工） | 3 |
| 6 | K ↦ K{KK}K | 分形 | 极限 K | convergent（一次展开 16 段） | 4 |
| 7 | X ↦ ¬(X X)（罗素的 R） | {T,F}（禁止扩域） | ⊥ | instruction-only（无形式解且不许扩域；扩域见 #8） | 7 |
| 8 | 同上，真值扩域 | {T,F,I}，¬I = I | I | oscillating（非经典解） | 15 |
| 9 | X ↦ {X} 的迭代极限 | 非良基集合 | W = {W} | convergent（须扩域） | 13 |
| 10 | G = λx. F(x x) | 无类型 λ | G G | convergent（有限构造） | 4 |
| 11 | Q(t) = J(G(t,t)) | {T,F} | J 必有不动点 | convergent（J 必有不动点，λ 项有限构造；与「¬ 无不动点」矛盾 ⇒ 无满射，Lean: Diagonal.no_surjective_prop） | 15 |
| 12 | x ↦ x + 1（计数） | N（允许扩域） | ⊥ | divergent（扩域后轨道严格增，抗拒不动点） | 10 |
| 13 | 听读序列 1, 11, 21, … | 符号串 | 三元组 | oscillating（极限中振荡） | 6.1 |
| 14 | x ↦ x ∪ {x}（冯·诺依曼后继） | 有限集（List，允许扩域） | ⊥（原地无解，扩域后得 V） | divergent（numerosity \|V n\| = n 严格增；Lean: V_succ_not_fixed） | 8 |
| 15 | D = 去一层（项降一阶 / 集合去外层括号） | 无限层叠 | exp（D(exp) = exp） | convergent（不动点 = 常值层叠；有限层叠唯一不动点是空表；Lean: exp_fixed / list_shell_fixed） | 11 |

## 6 断言

```text
ASSERT 六项齐全：F（生成，步骤 2 起）· D（域，步骤 1）· 存在性（步骤 1 defined）· 构造（步骤 2 F(J)=J、步骤 3 Jλ/J∞）· 观察者（步骤 4）· 轨迹（步骤 5 orbit）
ASSERT A 可能返回 ∅            // 恒真检查器不构成观察者（须先验负向用例）
ASSERT 每轮结论带证据          // 无证据的「已修复」按未修复计
ASSERT J 依赖 D                // 同一 F 换 D 可改变 J 或 verdict（§5 #5/#12 同 F 不同 D、verdict 不同）
ASSERT 符记非物                // J 是观察者参与的稳定形态（§3 第 4 步 / Observer 模块）
ASSERT 可见稳定 ≠ 真稳定       // 观察者看不到变化，不等于状态没变（Observer.visible_not_true）
ASSERT 安全与不可逆项不得被 Σ 覆盖
ASSERT 非平凡不动点需无限域    // 有限层叠 l.tail = l ⇒ l = []（平凡不动点）; S(x) = x ∪ {x} 在 V 上无不动点（原典 §8 / §11）
ASSERT 算子不得显含时间        // 不动点定理的前提；时变递归无保证
```

## 7 调用与形式化

```text
P -> decide(P)                        // 单次判定
P -> decide(P) == trajectory -> run(O, A, Σ, N)   // 多轮迭代
参考实现：`eigenform.mjs`（同目录；跑 `node eigenform.mjs`，rc=0、末行 `fail=0` 且 `pass>0` 才算复算通过）
自检：verify.js（同目录；node verify.js → 八节 / §1.5 witness 层 / 六件 / §3 步骤 / §5 用例表 / §6 断言 / 无本机路径 / eigenform.mjs 用例，rc=0 = 全过）
能力上限：表只核行列、去重和 verdict 值域；填入 zz0F / zz0D / zz0J 仍可通过，不能据此主张数学正确。
数值上限：`classify` 不接收 D，绝对值 >1e6 的 out-of-domain 是代理；在 R 中仍有限的发散轨道可能被它截断。
遇到代理与数学判定不一致须显式报告，不能称两者一致。
```

Lean 4 库在 `lean/`：无 Mathlib，无 `sorry`；定理与例的条数是会变的值，不抄进本卡——复算命令与期望只落 `REFERENCE.md` 的「规模」一节。

```bash
cd lean && lake build        # lake 不在 PATH 时用 elan 安装目录下的可执行文件
```

复核：`cd lean && lake build` 与 `node eigenform.mjs` 各跑一次；期望值见 `REFERENCE.md` 的「独立性自检」。

复用：lakefile 加 `[[require]] name = "eigenform" path = "此技能目录/lean"` → `import Eigenform`。原典出处与独立性自检见 `REFERENCE.md`。

分工（时间序）：推理阶段归技能 `second-order-cot`；需判「谁能否定谁」时归技能 `argumentation`；成立与不成立归本技能。

交付前复审分两级：各技能自己的 `verify.js` 判本文件，跨技能复审走闸门（一次跑完全部判据的入口脚本）——在本机 pi 的 agent 目录里跑 `npm run check`（即 `bin/gate.mjs`）。这两级是本机唯一的复审出口声明，其他技能卡只指到这里。

四段（second-order-cot → argumentation → eigenform → 复审）按此序执行，不并跑；跳过的段不算已验。

## 8 重写回路（改写既有资产时）

重写不是覆盖，是一次带判据的迭代：

```text
d[0]  := 现有硬缺陷集：路径失效 · 断言与实盘不符 · 两处矛盾 · 会变的值写死在文字里 · 判据恒真绿 / 恒假红 · 提到不存在的技能或文件
J     := 新文本成立的形态：六项齐全（见 §6）∧ 每条断言有来源
收敛  := d 归零（d = ∅；终点判据，降的方式不改变结论），且新文本不含旧缺陷
振荡  := 只换措辞、d 不变 → 停手，改动不产生信息
发散  := d 变大（重写引入新错）→ 回滚
```

判据：动笔前把 d[0] 列成可数的清单（每条带证据）；改完跑**同一批检查**。

真子集的判据就是本节的 d：改完重跑同一批检查，d 必须是 d[0] 的真子集且新文本不含 d[0] 里的条目——看条目集，不看 |d| 基数。没有 d[0] 的「重写」按振荡处理——它只是换了说法。

候选参考：`references/design-review-matrix.md` 只供人工枚举，不作判据；转成带证据的硬缺陷后才计入 d[0]。
