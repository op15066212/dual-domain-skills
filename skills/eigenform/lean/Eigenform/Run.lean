/-! A checkpoint keeps the pre-edit state in a separate representation.
Only the codec must round-trip. Edits may destroy information. -/
namespace Eigenform.Run

structure Step (σ ρ : Type) where
  snapshot : σ → ρ
  restore : ρ → σ
  apply : σ → σ
  roundTrip : ∀ x, restore (snapshot x) = x

variable {σ ρ : Type}

def runSteps (s : Step σ ρ) : Nat → σ → σ
  | 0, x => x
  | n + 1, x => runSteps s n (s.apply x)

def Step.fire (s : Step σ ρ) (x : σ) (n : Nat := 1) : σ × ρ :=
  (runSteps s n x, s.snapshot x)

def Step.rollback (s : Step σ ρ) (state : σ × ρ) : σ := s.restore state.2

theorem runSteps_zero (s : Step σ ρ) (x : σ) : runSteps s 0 x = x := rfl

theorem runSteps_succ (s : Step σ ρ) (n : Nat) (x : σ) :
    runSteps s (n + 1) x = runSteps s n (s.apply x) := rfl

theorem rollback_after_fire (s : Step σ ρ) (x : σ) :
    s.rollback (s.fire x 1) = x := s.roundTrip x

theorem rollback_runSteps (s : Step σ ρ) (n : Nat) (x : σ) :
    s.rollback (s.fire x n) = x := s.roundTrip x

end Eigenform.Run
