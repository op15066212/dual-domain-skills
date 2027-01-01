import Std

/- Protocol model with strict poll deadlines. Times are milliseconds. A ticket
   denotes the full collaboration/round/phase/version identity, assuming no
   collisions. Each ledger event is one serialized durable transition. -/
namespace Mobius

/-- The phase is review. Both verdicts advance the round. P and Z are distinct bits. -/
def review (author actor : Bool) (expected supplied ticket current round : Nat) : Option (Bool × Nat) :=
  if actor = !author ∧ supplied = expected ∧ ticket = current then
    some (actor, round+1) else none

theorem handoff (a b : Bool) (v w t u n : Nat) (out : Bool × Nat)
    (h : review a b v w t u n = some out) :
    b ≠ a ∧ w = v ∧ t = u ∧ out = (!a,n+1) := by
  unfold review at h; split at h <;> grind

structure Sample where
  armed : Bool
  selfIdle : Bool
  peerIdle : Bool
  valid : Bool -- identities, active, fresh, unpaused, no prior attempt
  key : Nat -- ticket, observer run, epochs, build, arm generation and timing mode
  time : Nat
  deriving DecidableEq

def good (s : Sample) : Bool := s.armed && s.selfIdle && s.peerIdle && s.valid
structure Clock where
  key : Nat
  first : Nat
  last : Nat
  deriving DecidableEq

def contiguous (c : Clock) (s : Sample) (limit : Nat) : Prop :=
  c.key = s.key ∧ c.first ≤ c.last ∧ c.last ≤ s.time ∧ s.time ≤ c.last + limit
instance (c : Clock) (s : Sample) (l : Nat) : Decidable (contiguous c s l) :=
  inferInstanceAs (Decidable (_ = _ ∧ _ ≤ _ ∧ _ ≤ _ ∧ _ ≤ _))

def tick (old : Option Clock) (s : Sample) (limit : Nat) : Option Clock :=
  if good s then
    let fresh : Clock := ⟨s.key,s.time,s.time⟩
    match old with
    | none => some fresh
    | some c => if contiguous c s limit then some {c with last := s.time} else some fresh
  else none

def ready (o : Option Clock) (grace : Nat) : Bool :=
  match o with
  | none => false
  | some c => decide (c.first + grace ≤ c.last)

theorem freshOnly (s : Sample) (o : Option Clock) (l g : Nat) (hg : 0 < g)
    (h : ready (tick o s l) g = true) :
    s.armed = true ∧ s.selfIdle = true ∧ s.peerIdle = true ∧ s.valid = true ∧
    ∃ c, o = some c ∧ contiguous c s l ∧ c.first + g ≤ s.time := by
  cases o <;> grind [tick, ready, good]

/-- One ticket projected out of the ledger. Other tickets are stuttering steps. -/
inductive Event where
  | claim | issue | confirm | cancel | restart | other
  deriving DecidableEq
inductive Mark where
  | free | reserved | uncertain | sent | cancelled
  deriving DecidableEq

def advance : Mark → Event → Mark
  | .free, .claim => .reserved
  | .reserved, .issue => .uncertain
  | .reserved, .cancel => .cancelled
  | .uncertain, .confirm => .sent
  | m, _ => m

def cost : Mark → Nat
  | .free => 2
  | .reserved => 1
  | _ => 0

def count (wanted : Event) : Mark → List Event → Nat
  | _, [] => 0
  | m, e :: es => (if e = wanted ∧ advance m e ≠ m then 1 else 0) + count wanted (advance m e) es

def quota (m : Mark) (e : Event) : Nat :=
  if e = .claim then (if m = .free then 1 else 0) else (if cost m > 0 then 1 else 0)

theorem once (es : List Event) (m : Mark) (e : Event) (he : e = .claim ∨ e = .issue) :
    count e m es ≤ quota m e := by
  induction es generalizing m <;> grind [count, quota, cost, advance, cases Mark, cases Event]

/-- Witnesses rule out vacuous safety. A lapse between polls can go unobserved. -/
def idle (t : Nat) : Sample := ⟨true,true,true,true,1,t⟩
def fast (ts : List Nat) : Bool :=
  ready (ts.foldl (fun c t => tick c (idle t) 4000) none) 8000

theorem witnesses :
    review false true 7 7 2 2 1 = some (true,2) ∧
    fast [0,4000,8000] = true ∧ fast [0,4000,7999] = false ∧ fast [0,60000] = false ∧
    count .issue .free [.claim,.issue,.restart,.claim,.issue] = 1 ∧
    count .issue .free [.claim,.restart] = 0 := by
  decide

/-- An interruption erases the entire past, even with an arbitrary future trace. -/
def run (l : Nat) (o : Option Clock) (xs : List Sample) : Option Clock :=
  xs.foldl (fun c s => tick c s l) o

theorem cut (l : Nat) (o : Option Clock) (s : Sample) (xs : List Sample)
    (h : good s = false ∨ ∀ c, o = some c → ¬ contiguous c s l) :
    run l o (s :: xs) = run l none (s :: xs) := by
  cases o <;> simp only [run, List.foldl_cons] <;> grind [tick]

/-- Directly bound completed claims and permissions issued over an unbounded log. -/
theorem noReplay (es : List Event) :
    count .claim .free es ≤ 1 ∧ count .issue .free es ≤ 1 ∧
    count .issue .uncertain es = 0 ∧ count .issue .sent es = 0 ∧
    count .claim .reserved es = 0 := by
  grind [once, quota, cost]

/-- Finite polling cannot recover a busy interval missing from the samples. -/
def trace (busy : Bool) (t : Nat) : Sample :=
  {idle t with selfIdle := !(busy && t == 2000)}

theorem hiddenInterruption :
    [0,4000,8000].map (trace true) = [0,4000,8000].map (trace false) ∧
    ready (run 4000 none ([0,4000,8000].map (trace true))) 8000 = true ∧
    good (trace true 2000) = false ∧
    ready (run 4000 none ([0,2000,4000,8000].map (trace true))) 8000 = false := by
  decide

/-- Age in ms since an eligible submit/review. The matched-ticket and role
    checks are represented by eligible. No manual arm is assumed here. -/
def automaticSample (enabled eligible cancelled : Bool) (age : Nat) : Sample :=
  {idle age with armed := enabled && eligible && !cancelled && decide (30000 ≤ age)}

theorem automatic_guard (onTicket eligible cancelled : Bool) (age : Nat)
    (c : Option Clock) (limit : Nat)
    (h : onTicket = false ∨ eligible = false ∨ cancelled = true ∨ age < 30000) :
    tick c (automaticSample onTicket eligible cancelled age) limit = none := by
  grind [tick, automaticSample, good]

/-- Reachability, conditional on polling: actual 3500/4500 ms schedules, with
    an initial sample just before eligibility. No send or delivery is assumed. -/
theorem unattended_progress :
    let observe := fun l g (ages : List Nat) => ready (run l none (ages.map (automaticSample true true false))) g
    observe 4000 8000 [29999,30000,33500,37000] = false ∧
    observe 4000 8000 [29999,30000,33500,37000,40500] = true ∧
    observe 5000 20000 [30000,34500,39000,43500,48000,52500] = true ∧
    observe 4000 8000 [30000,33500,38000,40500] = false := by
  decide
end Mobius
