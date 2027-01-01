import Eigenform.Core
import Eigenform.Numbers
import Eigenform.Run
import Eigenform.Diagonal

/-!
# Eigenform.Examples — 用法示例（每个 `example` 都是一条可执行断言）

对应 SKILL.md §3 轨迹表与 §4 用例表中可数值化的部分。
-/

namespace Eigenform.Examples

open Eigenform

/-- 恒 0 缺陷序列 → 收敛（检查器必须可能返回 ∅，见卡 §5 断言）。 -/
example : classify (fun _ => 0) 3 = Verdict.convergent := by decide

/-- 严格上升序列 → 发散。 -/
example : classify (fun n => n) 3 = Verdict.divergent := by decide

/-- 交替序列 → 振荡（原典 §4：振荡仍是特征形式，处置是换域而非加努力）。 -/
example : classify (fun n => if n % 2 == 0 then 0 else 1) 3 = Verdict.oscillating := by decide

/-- 分类与「缺陷为零」等价（`classify_convergent_iff` 的直接使用）。 -/
example (d : Nat → Nat) (N : Nat) : classify d N = Verdict.convergent ↔ d N = 0 :=
  classify_convergent_iff d N

/-- 迭代：常量算子在 5 步后仍是常量（`iterate` 的最小使用）。 -/
example : iterate (fun x : Nat => x) 5 7 = 7 := by decide

/-- 稳定即不动点：对 `Nat` 上的恒等算子给出具体实例。 -/
example : (fun x : Nat => x) (iterate (fun x : Nat => x) 2 0) = iterate (fun x : Nat => x) 2 0 :=
  iterate_stable (fun x : Nat => x) 0 2 rfl
/-- §8：`V 3 = [0,1,2]`，多重性 3（`V_numerosity` 的具体实例）。 -/
example : Eigenform.Numbers.V 3 = [0, 1, 2] := by decide

/-- §11：去掉 `exp` 的最后一层不改变它（`exp_fixed` 的具体实例）。 -/
example :
    Eigenform.Numbers.shell Eigenform.Numbers.expStack = Eigenform.Numbers.expStack :=
  Eigenform.Numbers.exp_fixed

/-- §3：恒等步骤跑 3 轮不改变状态（`runSteps` 的最小实例）。 -/
private def eraseState : Eigenform.Run.Step Nat (Option Nat) :=
  ⟨some, fun v => v.getD 0, fun _ => 0, fun _ => rfl⟩
example : eraseState.fire 5 3 = (0, some 5) := rfl
example : eraseState.rollback (eraseState.fire 5 3) = 5 := rfl
example : classify (fun _ => 3) 0 = Verdict.undetermined := by decide

/-- §15：Bool 上不存在满射 `α → α → Bool`（罗素的判定版）。 -/
example (f : Bool → Bool → Bool) : ¬ Function.Surjective f :=
  Eigenform.Diagonal.no_surjective_bool f


end Eigenform.Examples
