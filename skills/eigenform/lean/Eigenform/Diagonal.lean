/-!
# Eigenform.Diagonal — §15 Lawvere 对角线（原作核心论证的可证形式）

原作 `Q(t) = J(G(t,t))`：对角化把 `g` 套在 `f x x` 上，得到的函数不可能是 `f` 的任何一行。
于是「`J` 无不动点」与「`f` 满射」不能同时成立——Cantor / Russell / Lawvere 共用这一机制。

无需 Mathlib：整段是纯类型论对角线。
-/

namespace Eigenform.Diagonal

variable {α β : Type}

/-- Lawvere 不动点引理：若 `f : α → (α → β)` 满射，则每个 `g : β → β` 都有不动点。 -/
theorem lawvere_fixed_point (f : α → α → β) (hf : Function.Surjective f) (g : β → β) :
    ∃ b, g b = b := by
  obtain ⟨a, ha⟩ := hf (fun x => g (f x x))
  exact ⟨f a a, (congrFun ha a).symm⟩

/-- 对角线本身：函数 `x ↦ g (f x x)` 不在 `f` 的像中（`g` 无不动点时）。 -/
theorem diagonal_not_in_image (g : β → β) (hg : ∀ b, g b ≠ b) (f : α → α → β) :
    ∀ a, f a ≠ (fun x => g (f x x)) := by
  intro a ha
  exact hg (f a a) (congrFun ha a).symm

/-- 「无不动点 ⇒ 无满射」：`g` 无不动点则 `α → (α → β)` 上无满射。 -/
theorem no_surjective_of_no_fixed (g : β → β) (hg : ∀ b, g b ≠ b) (f : α → α → β) :
    ¬ Function.Surjective f := by
  intro hf
  obtain ⟨b, hb⟩ := lawvere_fixed_point f hf g
  exact hg b hb

/-- 命题层：`¬p ≠ p`（直觉主义，无需排中）。 -/
theorem not_ne_self (p : Prop) : Not p ≠ p := by
  intro h
  have hnp : ¬p := fun hp => (Eq.mpr h hp) hp
  exact hnp (Eq.mp h hnp)

/-- 罗素（Lawvere 形式）：不存在 `α → (α → Prop)` 的满射。 -/
theorem no_surjective_prop (f : α → α → Prop) : ¬ Function.Surjective f :=
  no_surjective_of_no_fixed Not not_ne_self f

/-- Bool 层：`!b ≠ b`（可判定，`decide` 直接关闭）。 -/
theorem not_ne_self_bool (b : Bool) : Bool.not b ≠ b := by
  cases b <;> decide

/-- 可判定推论：不存在 `α → (α → Bool)` 的满射（卡 CASE 11 的 Bool 版）。 -/
theorem no_surjective_bool (f : α → α → Bool) : ¬ Function.Surjective f :=
  no_surjective_of_no_fixed (fun b => Bool.not b) not_ne_self_bool f

end Eigenform.Diagonal
