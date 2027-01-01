// eigenform.mjs —— 形式卡的参考实现（可执行）：按 §3 的 decide 思路跑 §5 的可数值化用例
const EPS = 1e-10, EXPLODE = 1e6, N = 60;

function orbit(F, x0, n = N) {
  const seq = [x0];
  for (let i = 0; i < n; i++) {
    const next = F(seq[seq.length - 1]);
    if (typeof next === "number" && !Number.isFinite(next)) { seq.push(Infinity); break; }
    seq.push(next);
  }
  return seq;
}

function classify(seq) {
  const tail = seq.slice(-12);
  if (tail.some((v) => !Number.isFinite(v) || Math.abs(v) > EXPLODE)) return "out-of-domain";
  const last = seq.at(-1), prev = seq.at(-2);
  // 有限精度下只把稳定的数值定点标为收敛，持续微小漂移保持未决。
  if (tail.length < 12) return 'undetermined';
  if (tail.every(v => v === last)) return 'convergent';
  if (tail.slice(1).every((v, i) => Math.abs(v - tail[i]) < EPS)) return 'undetermined';
  for (let p = 1; p <= 4; p++) {
    let periodic = true;
    for (let i = 0; i < 8; i++) {
      if (Math.abs(seq[seq.length - 1 - i] - seq[seq.length - 1 - i - p]) > 1e-9) { periodic = false; break; }
    }
    if (periodic && Math.abs(seq[seq.length - 1] - seq[seq.length - 2]) > 1e-9) return "oscillating";
  }
  // §1 的 Verdict 五值封闭，没有 unknown：有界、非周期、非收敛的轨道一律按 divergent 计
  return "divergent";
}

// 采样判据：只对连续且单调穿零的 g 可靠；切触零点、零点落在采样点之间都会漏，
// 非单调 g 必须人工判（不许把本函数当「无不动点」的证明）。
function hasFixedPoint(F, lo, hi, steps = 2000) {
  let prevG = null;
  for (let i = 0; i <= steps; i++) {
    const x = lo + ((hi - lo) * i) / steps;
    const g = F(x) - x;
    if (Math.abs(g) < 1e-9) return true;
    if (prevG !== null && Math.sign(g) !== Math.sign(prevG)) return true;
    prevG = g;
  }
  return false;
}

const CONT = (x) => 2 + 1 / x; // 连分数：下面的 J 核对直接用它，不靠 cases[0]（在数组头插用例不该改变核对对象）
const cases = [
  { id: 2, name: "连分数 2+1/x（J=1+√2 吸引）", F: CONT, x0: 1, want: "convergent", J: 1 + Math.sqrt(2) },
  { id: 3, name: "1/x（J=1，2-周期）", F: (x) => 1 / x, x0: 2, want: "oscillating" },
  { id: 4, name: "x²−2 从 3 出发", F: (x) => x * x - 2, x0: 3, want: "out-of-domain" },
  { id: 5, name: "x+1 在 R（禁止扩域，无不动点）", F: (x) => x + 1, x0: 0, want: "instruction-only" },
  { id: 12, name: "计数 x+1 在 N", F: (x) => x + 1, x0: 0, want: "divergent" },
  { id: 14, name: "§8 冯·诺依曼后继 S(x)=x∪{x}（|V n|=n）", F: (s) => [...s, s.length], x0: [], enc: (s) => s.length, want: "divergent" },
];

let pass = 0, fail = 0;
for (const c of cases) {
  let got;
  if (c.want === "instruction-only") got = hasFixedPoint(c.F, -1e6, 1e6) ? "has-fixed-point" : "instruction-only";
  else got = classify(orbit(c.F, c.x0).map(c.enc ?? ((v) => v)));
  const ok = got === c.want;
  console.log((ok ? "PASS " : "FAIL ") + c.id + " " + c.name + " -> " + got + (ok ? "" : " (want " + c.want + ")"));
  ok ? pass++ : fail++;
}
// 连分数不动点数值核对
const J = 1 + Math.sqrt(2);
const xFinal = orbit(CONT, 1, 80).pop();
const jOk = Math.abs(xFinal - J) < 1e-12;
console.log((jOk ? "PASS " : "FAIL ") + "J 数值 = " + xFinal.toFixed(12) + " (1+√2 = " + J.toFixed(12) + ")");
jOk ? pass++ : fail++;
// \u00a711 D(exp t) = exp t\uff1aD \u964d\u4e00\u9636\u540e\u4e0e\u539f\u7ea7\u6570\u4e4b\u5dee = \u672b\u9879 a[N] \u2192 0
const fact = (n) => { let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; };
const expN = (t, N) => { let s = 0; for (let n = 0; n <= N; n++) s += t ** n / fact(n); return s; };
const dExp = (t, N) => Math.abs(expN(t, N - 1) - expN(t, N));   // D(exp_N) = exp_{N-1}
const shrink = dExp(1, 10) > dExp(1, 15) && dExp(1, 15) > 0;
const eOk = Math.abs(expN(1, 20) - Math.E) < 1e-15;
console.log((shrink && eOk ? "PASS " : "FAIL ") + "\u00a711 D(exp_N)\u2212exp_N = \u672b\u9879 \u2192 0 (N=10:" + dExp(1, 10).toExponential(2) + " \u2192 N=15:" + dExp(1, 15).toExponential(2) + ")");
shrink && eOk ? pass++ : fail++;
console.log("RESULT pass=" + pass + " fail=" + fail);
process.exit(fail ? 1 : 0);
