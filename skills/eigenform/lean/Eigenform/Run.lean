/-!
# Eigenform.Run — 卡 §3 的 run 循环（操作化层，原作无编号）

卡 §3 把多轮修复写成伪代码：每步先 `snapshot` 再 `apply`，失败则回退该步；
预算耗尽时报告剩余缺陷而不宣称完成。本模块把可证部分（回滚语义）形式化。
对应的形式判定仍由 `Eigenform.classify` 给出（缺陷序列 → 轨迹）。

模型局限：`snapshot` 是纯函数，`rollback_runSteps` 另需「快照不受 `apply` 影响」的假设——
只在快照返回不可变引用时成立。需要真实撤销语义时把 `snapshot : σ → ρ` /
`restore : σ → ρ → σ` 引入模型。
-/

namespace Eigenform.Run

/-- 一步可回滚的改动：`snapshot` 拍状态，`apply` 施加最小完整改动。 -/
structure Step (σ : Type) where
  snapshot : σ → σ
  apply : σ → σ

variable {σ : Type}

/-- 回滚到该步快照。 -/
def Step.rollback (s : Step σ) (x : σ) : σ := s.snapshot x

/-- 单步：先拍快照，再施加改动（卡 §3：`h[n] = snapshot(O); O = apply(O, p[n])`）。 -/
def Step.fire (s : Step σ) (x : σ) : σ := s.apply (s.snapshot x)

/-- 预算内迭代（卡 §3：`for n in 0..N`）。 -/
def runSteps (s : Step σ) : Nat → σ → σ
  | 0, x => x
  | n + 1, x => runSteps s n (s.fire x)

/-- 空预算不动：预算耗尽不改变状态（§5 断言「不宣称完成」的状态面）。 -/
theorem runSteps_zero (s : Step σ) (x : σ) : runSteps s 0 x = x := rfl

/-- 单步展开：第 n+1 轮 = 第 n 轮的结果再走一步。 -/
theorem runSteps_succ (s : Step σ) (n : Nat) (x : σ) :
    runSteps s (n + 1) x = runSteps s n (s.fire x) := rfl

/-- 快照幂等 ⇒ 连续回滚与一次回滚相同。 -/
theorem rollback_idempotent (s : Step σ)
    (hs : ∀ y, s.snapshot (s.snapshot y) = s.snapshot y) (x : σ) :
    s.rollback (s.rollback x) = s.rollback x := by
  simpa [Step.rollback] using hs x

/-- 回滚恢复：若快照不受改动影响，回滚仍回到该步起点。 -/
theorem rollback_after_fire (s : Step σ)
    (hs : ∀ y, s.snapshot (s.snapshot y) = s.snapshot y)
    (h : ∀ y, s.snapshot (s.apply y) = s.snapshot y) (x : σ) :
    s.rollback (s.fire x) = s.rollback x := by
  simpa [Step.rollback, Step.fire] using (h (s.snapshot x)).trans (hs x)

/-- 预算内完整回滚：任意轮后取快照都等于起点快照（需快照幂等 + 与 apply 交换）。 -/
theorem rollback_runSteps (s : Step σ)
    (hs : ∀ y, s.snapshot (s.snapshot y) = s.snapshot y)
    (h : ∀ y, s.snapshot (s.apply y) = s.snapshot y) :
    ∀ n x, s.snapshot (runSteps s n x) = s.snapshot x := by
  intro n
  induction n with
  | zero => intro x; rfl
  | succ n ih =>
    intro x
    rw [runSteps_succ]
    exact (ih (s.fire x)).trans ((h (s.snapshot x)).trans (hs x))

end Eigenform.Run
