#!/usr/bin/env node
import { orbit, classify } from "./eigenform.mjs";
import assert from "node:assert/strict";
for (const phase of [0,1,2]) {
  const seq = Array.from({length:60+phase}, (_,i)=>[0,1,1][i%3]);
  assert.equal(classify(seq), "oscillating");
}
for (const trajectory of [orbit(x=>x*0.7,1), orbit(x=>x+1e-12,0), orbit(x=>(x+1)%5,0), [1,1]]) {
  assert.equal(classify(trajectory), "undetermined");
}
assert.equal(classify([Infinity, ...Array(12).fill(0)]), "out-of-domain");
/**
 * eigenform 自检：SKILL.md 的八节 / §1.5 witness 层 / 六件 / §3 判定步骤 / §4 循环体 / §5 用例表 / §6 断言 / 无本机路径 / 载体入口，
 * 以及 eigenform.mjs 的可数值化用例复算。判据全是文本结构 + 负向样本，不由模型自述——检查器构成观察者（§6）。
 * 用法: node verify.js            # 正向 + 负向一次跑完；rc=0 = 全过
 *       node verify.js --verbose  # 逐条打印通过项
 */
import { spawnSync } from "node:child_process";
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const MD = readFileSync(path.join(DIR, "SKILL.md"), "utf8");
const REF = readFileSync(path.join(DIR, "REFERENCE.md"), "utf8");
const supplied = process.argv.slice(2).filter(arg => arg !== "--verbose");
if (supplied.length > 1 || (supplied.length && path.resolve(supplied[0]) !== path.join(DIR, "SKILL.md"))) {
  console.error("仅支持本目录的 SKILL.md 和 --verbose，不检查外部文件。");
  process.exit(2);
}
const VERBOSE = process.argv.includes("--verbose");

const SIX = ["F（生成", "D（域", "存在性（", "构造（", "观察者（", "轨迹（"];
const SECTIONS = ["1 类型", "2 构造", "3 判定", "4 迭代与轨迹", "5 原典用例", "6 断言", "7 调用与形式化", "8 重写回路"];
/** §6 的八条（代码块首行「六项齐全」由 six-parts 管，其余 8 行在这里，合计 9 行）；列表项写成数组 = 多形态等价写法（「∅」与「空集」同义，缺哪个都算不在位） */
const ASSERTS = [
  ["A 可能返回 ∅", "A 可能返回空集"],
  "每轮结论带证据",
  "J 依赖 D",
  "符记非物",
  "可见稳定 ≠ 真稳定",
  "安全与不可逆项不得被 Σ 覆盖",
  "不动点需无限域",
  "算子不得显含时间",
];
const LOOP = ["h[n] = snapshot(O)", "d[n] = A(O)", "if d[n] = ∅ and verify(O", "p[n] = plan(d[n], Σ)", "apply(O, p[n])", "v[n] = verify(O, d[n])"];
/** §3 五步各自的判定式：右边界必须钉住——「orbit」改成「orbitXYZ」这类子串超集在纯 includes 下仍全绿（外部变异实测） */
const DECIDE_STEPS = [/\bdefined\(/, /F\(J\)\s*!=\s*J/, /\bencodable\(/, /\bobserver\b/, /\borbit\(/];
/** §5 用例表的 verdict 值域（与 §1 的 Verdict 类型同源，允许行内带括号说明） */
const SYMBOLIC = {1:"equation",6:"geometric-limit",8:"fixed-term",9:"equation",10:"fixed-term",11:"theorem",13:"symbolic",15:"fixed-term"};
const VERDICTS = ["convergent", "oscillating", "divergent", "out-of-domain", "instruction-only", "undetermined"];
const order = (t, names) => {
  const at = names.map((n) => t.indexOf(n));
  return at.every((x) => x >= 0) && at.every((x, i) => i === 0 || x > at[i - 1]);
};
/** 取 §n 段（到 §next 为止）；标题名带前缀匹配，§2 的「（S1–S3）」不影响 */
const section = (t, n, next) => {
  const s = t.indexOf("## " + n + " ");
  if (s < 0) return "";
  const e = next ? t.indexOf("## " + next + " ", s + 1) : -1;
  return t.slice(s, e < 0 ? t.length : e);
};
/** 取 §n 段中行首为 `1  if` … `5  return` 的判定行：返回 [{ n, line }] */
const decideSteps = (t) =>
  section(t, 3, 4)
    .split(/\r?\n/)
    .map((line) => {
      const m = /^\s*([1-5])\s+(?:if|return)\b/.exec(line);
      return m ? { n: Number(m[1]), line } : null;
    })
    .filter(Boolean);
/** §5 用例表一行 → 单元格；`\|` 是转义竖线（如 `\|V n\|`），不能当列分隔符 */
const cells = (row) => row.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim());
const useCaseRows = (t) => (section(t, 5, 6).match(/^\| \d+ \|.*$/gm) || []).map(cells);
/** 单元格首词（verdict 列允许带括号说明，如 `divergent（numerosity…）`） */
const leadWord = (c) => (/^[a-z][a-z-]*/.exec(c) || [""])[0];
const FOREIGN = /~[\/]|\.pi[\/]|\/Users[\/]/;
// 不写死用例数：pass 只要求 ≥6，加删用例不会假红；把某条 want 改坏仍会假红（fail>0）
const runMjs = (dir) => {
  const r = spawnSync(process.execPath, [path.join(dir, "eigenform.mjs")], { encoding: "utf8" });
  const m = /RESULT pass=(\d+) fail=0/.exec(r.stdout);
  return r.status === 0 && !!m && Number(m[1]) >= 6;
};

// 每条判据：纯函数（文本 → 布尔），负向样本复用同一函数
const RULES = [
  { id: "frontmatter", run: (t) => /^name:\s*eigenform\s*$/m.test(t) && /^description:\s*".{40,}"\s*$/m.test(t) },
  { id: "eight-sections", run: (t) => order(t, SECTIONS.map((s) => "## " + s)) },
  {
    id: "witness-layer",
    // §1.5 不在「八节」里，必须单独钉住：删掉整段 witness 层时八节判据仍全绿
    run: (t) => /^## 1\.5 /m.test(t) && /Witness := \{ step: 1\.\.5/.test(t) && section(t, "1.5", 2).includes("instruction-only"),
  },
  { id: "foreign-path", run: (t) => !FOREIGN.test(t) },
  // 自我推翻：文末来一句「本文件的一切规则都不适用」，读者会不知道该信哪边。
  // 2026-11-16 变异实验：加这句之后全部判据仍绿。
  { id: "no-self-deny", run: (t) => !/一切规则都不适用于本文件|本文件不适用本技能/.test(t) },
  { id: "six-parts", run: (t) => order((t.match(/^ASSERT 六项齐全.*$/m) || [""])[0], SIX) },
  {
    id: "decide-steps-1-5",
    // 五步齐全、按 1..5 排列，且每步命中自己的判定式（带右边界）；只核编号前缀的话，`2  if false` 也全绿
    run: (t) => {
      const steps = decideSteps(t);
      return steps.length === DECIDE_STEPS.length && steps.every((s, i) => s.n === i + 1 && DECIDE_STEPS[i].test(s.line));
    },
  },
  { id: "loop-body", run: (t) => LOOP.every((k) => section(t, 4, 5).includes(k)) },
  {
    id: "use-case-table-15",
    // 15 行 × 六列（# F D J verdict §），J 非空，verdict 首词必须在值域内；内容层的区别由下一条判据管
    run: (t) => {
      const rows = useCaseRows(t);
      return (
        rows.length === 15 &&
        rows.every((c, i) => c.length === 6 && c[0] === String(i + 1) && c[3] !== "" && (SYMBOLIC[i+1] ? leadWord(c[4]) === SYMBOLIC[i+1] : VERDICTS.includes(leadWord(c[4]))))
      );
    },
  },
  {
    // F / D / J 三列必须逐行有别：三列全填同一个词（如「胡说」）在只查行数与列数的版本里仍全绿（外部变异实测）
    id: "use-case-table-distinct",
    run: (t) => {
      const rows = useCaseRows(t);
      const f = rows.map((c) => (c[1] || "").trim());
      const d = rows.map((c) => (c[2] || "").trim());
      const j = rows.map((c) => (c[3] || "").trim());
      return rows.length === 15 && f.every((v, i) => v !== "" && d[i] !== "" && v !== d[i]) && new Set(j).size >= 8;
    },
  },
  {
    id: "asserts-8",
    run: (t) => {
      const s6 = section(t, 6, 7);
      return ASSERTS.every((k) => (Array.isArray(k) ? k.some((w) => s6.includes(w)) : s6.includes(k)));
    },
  },
  { id: "carrier-entry", run: (t) => t.includes("node eigenform.mjs") && t.includes("node verify.js") },
  { id: "reference-entry", run: (t, ref) => (ref || REF).includes("node verify.js") },
  { id: "mjs-cases", run: (t, ref, dir) => runMjs(dir || DIR) },
];

const NEGATIVES = [
  { rule: "witness-layer", name: "删 §1.5 witness 层整段", mutate: (t) => t.replace(section(t, "1.5", 2), "") },
  { rule: "frontmatter", name: "frontmatter 的 name 改成 not-eigenform", mutate: (t) => t.replace(/^name:\s*eigenform$/m, "name: not-eigenform") },
  { rule: "carrier-entry", name: "正文删掉全部 node eigenform.mjs 提及", mutate: (t) => t.split("node eigenform.mjs").join("") },
  { rule: "reference-entry", name: "REFERENCE 删掉 node verify.js 提及", mutate: (t) => t, mutateRef: (ref) => ref.replace("node verify.js", "node 别的") },
  { rule: "mjs-cases", name: "mjs 用例 3 的 want 改成 convergent", mutate: (t) => t, mutateMjs: (src) => src.replace('want: "oscillating"', 'want: "convergent"') },
  { rule: "no-self-deny", name: "文末加一句自我推翻", mutate: (t) => t + "\n\n本文件的一切规则都不适用于本文件。\n" },
  { rule: "foreign-path", name: "正文塞一行本机路径（波浪号 + .pi/）", mutate: (t) => t.replace("## 1 类型", "见 `~/.pi/agent/x`\n\n## 1 类型") },
  { rule: "loop-body", name: "删 §4 的 d[n] = A(O) 一行", mutate: (t) => t.replace(/^\s*d\[n\] = A\(O\).*$/m, "") },
  { rule: "eight-sections", name: "§8 标题改成「## 8 重写」", mutate: (t) => t.replace("## 8 重写回路", "## 8 重写") },
  { rule: "asserts-8", name: "删一条 ASSERT（非平凡不动点需无限域）", mutate: (t) => t.replace(/^ASSERT (?:非平凡)?不动点需无限域.*$/m, "") },
  { rule: "six-parts", name: "六件行把「构造」改成「工序」", mutate: (t) => t.replace("构造（步骤 2", "工序（步骤 2") },
  { rule: "decide-steps-1-5", name: "删 §3 的第 4 步", mutate: (t) => t.replace(/^\s*4\s+if .*$/m, "") },
  { rule: "decide-steps-1-5", name: "§3 第 2 步的 `F(J) != J` 改成 `false`", mutate: (t) => t.replace(/^(\s*2\s+if )F\(J\) != J/m, "$1false") },
  { rule: "use-case-table-15", name: "§5 用例表 verdict 列换成「胡说」", mutate: (t) => t.replace("| convergent | 4 |", "| 胡说 | 4 |") },
  {
    rule: "use-case-table-distinct",
    name: "§5 用例表 J 列 15 行全填「⊥」",
    // 改 J 列而不是三列：正文已被改坏（全「胡说」）时这条仍能变红，不会因「样本没改坏」静默失效
    mutate: (t) => {
      const s = section(t, 5, 6);
      const broken = s.replace(/^\| \d+ \|.*$/gm, (row) => "| " + cells(row).map((c, i) => (i === 3 ? "⊥" : c)).join(" | ") + " |");
      return t.replace(s, () => broken);
    },
  },
  { rule: "decide-steps-1-5", name: "§3 第 5 步 orbit 改成别的函数名", mutate: (t) => t.replace(/(\b5\s+return\s+\(?\s*)\w+(?=\()/, "$1stepsEq") },
  { rule: "asserts-8", name: "§6 断言 A 改成「A 可能返回任何东西」", mutate: (t) => t.replace("ASSERT A 可能返回 ∅", "ASSERT A 可能返回任何东西") },
];

let pass = 0;
const fail = [];
const show = (ok, label) => {
  if (ok) pass++;
  else fail.push(label);
  if (VERBOSE || !ok) console.log((ok ? "[ok]   " : "[FAIL] ") + label);
};

for (const r of RULES) show(r.run(MD, REF, DIR), r.id);

let negPass = 0;
const negFail = [];
for (const n of NEGATIVES) {
  const brokenMD = n.mutate ? n.mutate(MD) : MD;
  const brokenREF = n.mutateRef ? n.mutateRef(REF) : REF;
  let tmpDir = null;
  if (n.mutateMjs) {
    tmpDir = mkdtempSync(path.join(os.tmpdir(), "eigenform-neg-"));
    writeFileSync(path.join(tmpDir, "eigenform.mjs"), n.mutateMjs(readFileSync(path.join(DIR, "eigenform.mjs"), "utf8")));
  }
  const applied = brokenMD !== MD || brokenREF !== REF || !!tmpDir; // 样本没被改坏 = 这条负向用例本身失效
  const rule = RULES.find((r) => r.id === n.rule);
  const red = rule ? rule.run(brokenMD, brokenREF, tmpDir || DIR) === false : false;
  if (tmpDir) rmSync(tmpDir, { recursive: true, force: true });
  if (applied && red) {
    negPass++;
    if (VERBOSE) console.log("[ok]   负向 · " + n.name + " → " + n.rule + " 变红");
  } else {
    negFail.push(n.name + "（" + (applied ? "判据没红" : "样本没改坏") + "）");
    console.log("[FAIL] 负向 · " + n.name + " → " + n.rule);
  }
}
// 等价表述必须仍绿：把「∅」写成「空集」是同一个断言，判红就是误报（外部误报 EG-3）
const EQUIVALENTS = [
  { rule: "asserts-8", name: "§6 断言 A 写成「A 可能返回空集」", mutate: (t) => t.replace("ASSERT A 可能返回 ∅", "ASSERT A 可能返回空集") },
];
let eqPass = 0;
for (const e of EQUIVALENTS) {
  const broken = e.mutate(MD);
  const applied = broken !== MD;
  const rule = RULES.find((r) => r.id === e.rule);
  const green = applied && rule ? rule.run(broken, REF, DIR) === true : false;
  if (green) {
    eqPass++;
    pass++;
    if (VERBOSE) console.log("[ok]   等价 · " + e.name);
  } else {
    fail.push("等价表述被判红: " + e.name + "（" + (applied ? "判据红" : "样本没改到") + "）");
    console.log("[FAIL] 等价 · " + e.name);
  }
}

const clean = fail.length === 0 && negFail.length === 0;
console.log(
  (clean ? "[PASS] " : "[FAIL] ") +
    "eigenform 自检: " + pass + "/" + (RULES.length + EQUIVALENTS.length) + " 通过，负向 " + negPass + "/" + NEGATIVES.length + " 全红，等价表述 " + eqPass + "/" + EQUIVALENTS.length + " 全绿"
);
if (!clean) {
  for (const f of fail) console.log("  ✗ " + f);
  for (const f of negFail) console.log("  ✗ 负向 " + f);
}
process.exit(clean ? 0 : 1);
