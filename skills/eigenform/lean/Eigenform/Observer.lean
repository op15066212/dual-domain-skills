import Eigenform.Core

/-!
# Eigenform.Observer —— 观察者入局的最小形式化

文本依据：
- §1：感知者与被感知者在观察的条件下共同升起；世界显得客观来自行动产生的稳定性。
- §16：观察者并不站在世界之外「看」它。

形式化主张：稳定是相对于观察方式的。可见的稳定不等于真正的稳定；
两个观察者可以对同一点各自看到稳定，却读出不同的值。
-/

namespace Eigenform

/-- 观察者：把状态投影成它能看到的样子。 -/
structure Observer (α β : Type) where
  view : α → β

/-- 可见不动点：观察者看不出这一轮有变化。 -/
def VisibleFixed {α β : Type} (o : Observer α β) (F : α → α) (J : α) : Prop :=
  o.view (F J) = o.view J

/-- 迭代：`Iter F n J` 表示把 F 施加 n 次。 -/
def Iter {α : Type} (F : α → α) : Nat → α → α
  | 0, x => x
  | n + 1, x => F (Iter F n x)

/-- 真不动点必然被任何观察者看成稳定的。 -/
theorem fixed_implies_visible {α β : Type} (o : Observer α β) (F : α → α) (J : α)
    (h : F J = J) : VisibleFixed o F J := by
  unfold VisibleFixed
  rw [h]

/-- 反过来不成立：存在观察者看不出变化的点，而它在状态上确实变了。 -/
theorem visible_not_true :
    ∃ (o : Observer Bool Bool) (F : Bool → Bool) (J : Bool),
      VisibleFixed o F J ∧ F J ≠ J := by
  refine ⟨⟨fun _ => true⟩, fun b => !b, true, ?_, ?_⟩
  · rfl
  · decide

/-- 两个观察者可以对同一点都看到稳定，却读出不同的值。 -/
theorem two_observers_disagree :
    ∃ (F : Bool → Bool) (J : Bool) (o₁ o₂ : Observer Bool Bool),
      VisibleFixed o₁ F J ∧ VisibleFixed o₂ F J ∧ o₁.view J ≠ o₂.view J := by
  refine ⟨fun b => !b, true, ⟨fun _ => true⟩, ⟨fun _ => false⟩, ?_, ?_, ?_⟩
  · rfl
  · rfl
  · decide

/-- 真不动点在迭代下不动。 -/
theorem iterate_fixed {α : Type} (F : α → α) (J : α) (h : F J = J) :
    ∀ n : Nat, Iter F n J = J
  | 0 => rfl
  | n + 1 => by
      show F (Iter F n J) = J
      rw [iterate_fixed F J h n, h]

/-- 在真不动点上，任何次数的迭代读数都不再改变。 -/
theorem visible_stable_under_iterate {α β : Type} (o : Observer α β) (F : α → α)
    (J : α) (hJ : F J = J) : ∀ n : Nat, o.view (Iter F n J) = o.view J := by
  intro n
  rw [iterate_fixed F J hJ n]

end Eigenform
