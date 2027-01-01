# eigenform（Lean 4 库）

用途：《EigenForm》（Kauffman, Kybernetes 34(1/2), 2005）的可执行形式核心，配合分析卡 `../SKILL.md` 使用。

无外部依赖（不依赖 Mathlib），Lean 4 版本见 `lean-toolchain`，`lake build` 通过，`sorry` 0 / `axiom` 0，整个目录可复制到任意位置。

## 模块

| 模块 | 内容 |
| --- | --- |
| `Eigenform` | 聚合：import 下列各模块（模块数现算，`ls Eigenform/*.lean \| wc -l`） |
| `Eigenform.Core` | `Verdict` / `iterate` / `iterate_stable` / `iterate_tail_stable` / `church_curry_shadow` / `Converges` / `classify` / `classify_convergent_iff` / `classify_not_both` / `classify_of_converges` |
| `Eigenform.Run` | 卡 §4 的 run 循环：`Step` / `runSteps` / `rollback_runSteps`（Step σ ρ 分开保存原快照和新状态，仅要求 restore (snapshot x) = x） |
| `Eigenform.Diagonal` | §15 Lawvere 对角线：`lawvere_fixed_point` / `diagonal_not_in_image` / `no_surjective_prop` / `no_surjective_bool`，纯类型论、零公理 |
| `Eigenform.Observer` | `Observer` / `VisibleFixed` / `Iter`；`fixed_implies_visible` / `visible_not_true`（可见稳定 ≠ 真稳定）/ `two_observers_disagree` / `iterate_fixed` / `visible_stable_under_iterate` |
| `Eigenform.Examples` | 可执行断言的条数现算（`grep -c '^example' Eigenform/Examples.lean`），本文件不写死；分组口径见 `REFERENCE.md` |
| `Eigenform.Numbers` | §8：`V n` 是冯·诺依曼堆叠（`0 = []`、`n+1 = V n ++ [n]`），`V_numerosity` 给 \|V n\| = n，`V_succ_not_fixed` 给「计数抗拒不动点」。§11：「去一层」`shell A n = A (n+1)`，`exp_fixed` 是 `D(exp) = exp`，`shell_fixed_iff` 说明不动点恰为常值层叠，`list_shell_fixed` 说明有限层叠的唯一不动点是空表——特征形式只在无限域出现 |

Numbers 里这些定理只依赖标准公理（propext / Quot.sound / Classical.choice），无 `sorry`、无自定义 `axiom`；条数现算，别写进文字。

## 在别的项目里用

`lakefile.toml` 加：

```toml
[[require]]
name = "eigenform"
path = "此技能目录/lean"   # 指向本目录即可，无其他路径假设
```

代码里 `import Eigenform`，再用 `#check classify_convergent_iff` 查看接口。

## 验证

```bash
cd lean
lake build                     # 期望 rc=0，末行 Build completed successfully；job 数随 Eigenform/*.lean 文件数变，不写死

# 公理复核（临时文件）：应只出现 propext / Quot.sound / Classical.choice
printf 'import Eigenform\n#print axioms Eigenform.classify_of_converges\n' > ax.lean
lake env lean ax.lean && rm ax.lean
```

## 不在库内

- §7 罗素 `R = ¬(X X)`、§13 单元素集 `W = {W}`（非良基）、§4 Koch（分形极限）：依赖类型不允许 `x x`，这正是卡内 `encode` 边界；Church–Curry 只留影子 `church_curry_shadow`。
- `classify` 只产出 `convergent` / `divergent` / `oscillating` / `undetermined`；`Verdict` 的 `outOfDomain` / `instructionOnly` 由决定层判（`decide` 第 1 步 / 改动 ∉ Σ）。
- `Converges` 与 `classify` 的接口是 `classify_of_converges`：最终归零 ⇒ 某点判 convergent；反向不成立，终点为 0 不保证其后仍为 0。
