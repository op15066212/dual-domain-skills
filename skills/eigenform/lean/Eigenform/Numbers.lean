/-!
# Eigenform.Numbers — §8 数与多重性、§11 微分创造数

原典：Kauffman, "EigenForm", Kybernetes 34(1/2), 2005, §8 与 §11。

两处构造共用一个形状：后继 `S x = x ∪ {x}`（§11 写作 `N + 1 = {DN, N}`）与
「去一层」算子 `D`（§11：`D[X]` = 把 X 外面的箱子去掉）。

- §8：冯·诺依曼堆叠的多重性 = 层数；后继不是不动点（计数抗拒不动点）。
- §11：无限层叠在去一层下不变（`exp` 是不动点）；有限层叠的唯一不动点是空表。
  特征形式只在无限域出现——即 §8 末尾「我们必须走向无限才能找到特征形式吗？」的答案。
-/

namespace Eigenform.Numbers

/-! ## §8 数与多重性 -/

/-- 冯·诺依曼表示 `0 = {}`、`n+1 = {0,…,n}`，用 `List Nat` 承载（元素是标签，不是集合本身）。
shortcut: 只证多重性 `|V n| = n`，不是真集合编码；要真编码（集合嵌套）改用 Mathlib 的 `Nat` / `Ordinal` 表示。 -/
def V : Nat → List Nat
  | 0 => []
  | n + 1 => V n ++ [n]

/-- 多重性（numerosity）：每个对象自带元素个数，`|V n| = n`。 -/
theorem V_numerosity (n : Nat) : (V n).length = n := by
  induction n with
  | zero => rfl
  | succ n ih => simp [V, ih]

/-- 后继 `S x = x ∪ {x}` 没有不动点：计数过程抗拒不动点（原典 §11）。 -/
theorem V_succ_not_fixed (n : Nat) : V (n + 1) ≠ V n := by
  intro h
  have hl : (V (n + 1)).length = (V n).length := congrArg List.length h
  rw [V_numerosity, V_numerosity] at hl
  omega

/-! ## §11 微分创造数：去一层算子 -/

/-- 层叠：`A n` 表示第 n 层有项（`exp t = a[0] + a[1] + …`，`a[n] = t^n/n!`）。 -/
abbrev Stack := Nat → Bool

/-- `D`：去掉最外一层（§11 的两处呈现：项降一阶 / 集合去外层括号）。 -/
def shell (A : Stack) : Stack := fun n => A (n + 1)

/-- `exp` 的层叠：每层都有项，去一层仍是同一级数。 -/
def expStack : Stack := fun _ => true

/-- `D(exp) = exp`（§11 基本方程，无限层叠版）。 -/
theorem exp_fixed : shell expStack = expStack := rfl

/-- `D` 的不动点恰是常量层叠（全有 = `exp`，全无 = 零级数）。 -/
theorem shell_fixed_iff (A : Stack) : shell A = A ↔ ∀ n, A n = A 0 := by
  constructor
  · intro h n
    induction n with
    | zero => rfl
    | succ n ih =>
      have hs : A (n + 1) = A n := congrFun h n
      exact hs.trans ih
  · intro h
    funext n
    show A (n + 1) = A n
    exact (h (n + 1)).trans (h n).symm

/-- 有限层叠的唯一不动点是空表：有限域内没有非空的「去一层不变」。 -/
theorem list_shell_fixed {α : Type} (l : List α) : l.tail = l ↔ l = [] := by
  constructor
  · intro h
    cases l with
    | nil => rfl
    | cons a t =>
      exfalso
      have hl : t.length = (a :: t).length := congrArg List.length h
      simp at hl
  · intro h
    subst h
    rfl

end Eigenform.Numbers
