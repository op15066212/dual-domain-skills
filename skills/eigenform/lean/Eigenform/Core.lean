/-!
# Eigenform.Core — 《EigenForm》原典的可执行形式核心

来源：Kauffman, "EigenForm", Kybernetes 34(1/2), 2005.
本库形式化可判定部分；Lawvere 对角线在 `Eigenform.Diagonal`，其余符号域（罗素 `x x` / 单元素集 `W = {W}` / Koch 极限）留在 `../SKILL.md` 的用例表里。
公开 API 见 `Eigenform`（聚合模块）与 `Eigenform.Examples`（用法示例）。
-/

namespace Eigenform

/-- 判定类型（卡 §0）。 -/
inductive Verdict where
  | convergent
  | oscillating
  | divergent
  | outOfDomain
  | undetermined
  | instructionOnly
  deriving Repr, DecidableEq

/-- 迭代序列 J∞ 的载体：第 n 步 = F^n(x)。 -/
def iterate {α : Type} (F : α → α) : Nat → α → α
  | 0, x => x
  | n + 1, x => F (iterate F n x)

/-- 稳定性判据：相邻两步相等 ⇒ 第 n 步是 F 的不动点。 -/
theorem iterate_stable {α : Type} (F : α → α) (x : α) (n : Nat)
    (h : iterate F (n + 1) x = iterate F n x) :
    F (iterate F n x) = iterate F n x := by
  simpa [iterate] using h

/-- 稳定后永久稳定：其后任意步都等于该不动点。 -/
theorem iterate_tail_stable {α : Type} (F : α → α) (x : α) (n : Nat)
    (h : iterate F (n + 1) x = iterate F n x) :
    ∀ m, n ≤ m → iterate F m x = iterate F n x := by
  have tail : ∀ k, iterate F (n + k) x = iterate F n x := by
    intro k
    induction k with
    | zero => simp
    | succ k ih =>
      show F (iterate F (n + k) x) = iterate F n x
      rw [ih]
      simpa [iterate] using h
  intro m hm
  obtain ⟨k, rfl⟩ := Nat.le.dest hm
  exact tail k

/-- Church–Curry 的有类型影子（依赖类型中 `x x` 不合法，故只能陈述 G 已是不动点）。 -/
theorem church_curry_shadow {α : Type} (F : α → α) (G : α) (h : G = F G) : F G = G :=
  h.symm

/-- 收敛 = 缺陷序列最终归零（分析器返回 ∅ 的多轮版）。 -/
def Converges (d : Nat → Nat) : Prop := ∃ N, ∀ n, N ≤ n → d n = 0

/-- 轨迹分类（有限窗口；无限量词不可判定，故用 N 点判据）。
只认四点交替，其他非增长的非零窗口保留未决。 -/
def classify (d : Nat → Nat) (N : Nat) : Verdict :=
  if d N = 0 then Verdict.convergent
  else if d (N + 1) > d N ∧ d (N + 2) > d (N + 1) then Verdict.divergent
  else if d N ≠ d (N+1) ∧ d N = d (N+2) ∧ d (N+1) = d (N+3) then Verdict.oscillating
  else Verdict.undetermined

/-- 分类与判据一致：convergent 当且仅当缺陷为零。 -/
theorem classify_convergent_iff (d : Nat → Nat) (N : Nat) :
    classify d N = Verdict.convergent ↔ d N = 0 := by
  by_cases h : d N = 0
  · simp [classify, h]
  · have hne : classify d N ≠ Verdict.convergent := by
      unfold classify
      simp only [h, ite_false]
      split <;> simp <;> split <;> simp
    constructor
    · intro hc; exact absurd hc hne
    · intro h0; exact absurd h0 h

/-- 轨迹互斥：同一轮不可能既收敛又发散。 -/
theorem classify_not_both (d : Nat → Nat) (N : Nat) :
    ¬ (classify d N = Verdict.convergent ∧ classify d N = Verdict.divergent) := by
  intro ⟨h1, h2⟩
  rw [h1] at h2
  exact Verdict.noConfusion h2
/-- `Converges` 与 `classify` 的接口：最终归零的序列在某点被判 `convergent`。 -/
theorem classify_of_converges {d : Nat → Nat} (h : Converges d) :
    ∃ N, classify d N = Verdict.convergent := by
  obtain ⟨N, hN⟩ := h
  exact ⟨N, by simp [classify, hN N (Nat.le_refl N)]⟩


end Eigenform
