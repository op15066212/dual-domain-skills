#!/usr/bin/env node
/**
 * argumentation 自检：SKILL.md 结构 + argumentation.mjs 的四组解语义。
 * 判据全是可复算的定值断言与负向样本，不由模型自述——检查器构成观察者（手册 §1.5）。
 * 用法: node verify.js   （rc=0 = 全过；任一 FAIL 即 rc=1）
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { solve as solveLib, parseGraph } from "./argumentation.mjs";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const CARRIER = path.join(DIR, "argumentation.mjs");
// 传了就真读。2026-11-17 实测：传一个不存在的路径，本脚本忽略参数直接跑自检并 rc=0——
// 调用者以为在验文件，实际验的是自检，假绿比报错危险。本判据只验自己的 SKILL.md，
// 对外部文件没有射程，所以明确拒绝而不是装作验过。
if (process.argv.length > 2) {
  console.error("不接受外部文件参数或选项。本判据只验自己的 SKILL.md 和论证图样例。");
  process.exit(2);
}
const MD = readFileSync(path.join(DIR, "SKILL.md"), "utf8");
const TMP = mkdtempSync(path.join(os.tmpdir(), "argumentation-verify-"));
process.once("exit", () => rmSync(TMP, { recursive: true, force: true }));

let pass = 0, fail = 0;
const check = (name, okv, detail = "") => {
  if (okv) { pass++; console.log("PASS " + name); }
  else { fail++; console.log("FAIL " + name + (detail ? " — " + detail : "")); }
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const show = (v) => JSON.stringify(v);

/** 跑载体：临时文件固定名，不引入 PID/随机串 */
let seq = 0;
const runFile = (graph) => {
  const file = path.join(TMP, "graph-" + seq++ + ".json");
  writeFileSync(file, JSON.stringify(graph));
  return spawnSync(process.execPath, [CARRIER, file], { encoding: "utf8" });
};
/** 完整输出，含 witness——出处判据要读它 */
// 同进程调用而不是 spawn：9 次 spawn 各起一个 node 进程，实测 2.4 秒。
// 载体已导出 solve / parseGraph，import 时 die 抛错而不是 exit。
// CLI 契约（文件参数、stdin、坏输入 rc）仍由下面的 runFile 单独验，不省。
const solveRaw = (graph) => {
  try {
    return solveLib(parseGraph(JSON.stringify(graph)));
  } catch (e) {
    return { error: String(e.message) };
  }
};
/** 四组解 + verdict：witness 单独判，既有定值断言不因新增字段而全红 */
const strip = ({ witness, ...rest }) => rest;
const solve = (graph) => strip(solveRaw(graph));

// ---------- A. SKILL.md 结构 ----------
check("frontmatter: name = argumentation", /^name:\s*argumentation\s*$/m.test(MD));
const desc = (/^description:\s*"(.+)"\s*$/m.exec(MD) || [])[1] || "";
check("description 非空且 ≥80 字符", desc.length >= 80, "len=" + desc.length);
check("description 写清「不用于」", /不用于/.test(desc));
check("description 指向 second-order-cot", desc.includes("second-order-cot"));
check("description 声明不替代 second-order-cot", desc.includes("不替代"));

/** 取 §n 小节正文：从其标题行到下一个 `## ` 标题；公式判据限定作用域，避免命中别处的同名字样 */
const sectionText = (t, n) => {
  const s = t.search(new RegExp("^## " + n + " ", "m"));
  if (s < 0) return "";
  const rest = t.slice(s);
  const next = rest.slice(1).search(/^## /m);
  return next < 0 ? rest : rest.slice(0, next + 1);
};
const SECTIONS = ["F 生成", "D 域", "存在性", "构造", "观察者", "轨迹"];
/** 小节标题整词匹配：标题后面不得再跟词内字符（汉字/字母/数字）。缺这个边界时 `## 4 构造法` 也命中「构造」，判据只做前缀匹配 */
const sectionHeads = (t) => SECTIONS.map((s) => t.search(new RegExp("^## \\d+ " + s + "(?![\\u4e00-\\u9fffA-Za-z0-9])", "m")));
const heads = sectionHeads(MD);
check("六件小节齐全", heads.every((i) => i >= 0), show(heads));
check("六件按 F→D→存在性→构造→观察者→轨迹 顺序排列", heads.every((i, k) => k === 0 || i > heads[k - 1]));
// 负向：标题加尾巴（`## 4 构造` → `## 4 构造法`）必须判缺，否则判据拦不住改名
const renamed = MD.replace(/^## (\d+) 构造$/m, "## $1 构造法");
check("负向：`## 4 构造法` 不算「构造」小节", renamed !== MD && sectionHeads(renamed).some((i) => i < 0));
// §4 的解构造公式：只核「`## 4 构造` 标题存在」不构成判据——把 `grounded := lfp(F, ∅)` 改成 ∅ 也必须红。
// 空白差异允许：行首缩进（`^\s*`，列表/引用里的合法写法）与 `:=` 两侧空白；公式里的 `:=` 与 `∅` 是硬要求。
const FORMULAS = [
  { label: "admissible(S) :=", re: /^\s*admissible\(S\)\s*:=/m },
  { label: "grounded := lfp(F, ∅)", re: /^\s*grounded\s*:=\s*lfp\(F,\s*∅\)/m },
  { label: "stable(S) :=", re: /^\s*stable\(S\)\s*:=/m },
  { label: "preferred :=", re: /^\s*preferred\s*:=/m },
  { label: "undecided :=", re: /^\s*undecided\s*:=/m },
];
const sec4 = sectionText(MD, 4);
for (const f of FORMULAS) check("§4 公式 " + f.label, f.re.test(sec4));
// 正向：行首缩进两格（公式嵌在列表 / 引用里的合法写法）必须仍命中。
// 判据直接立在合成行上，不只依赖「当前 MD 恰好不缩进」——否则 SKILL.md 改成缩进写法时反倒误报
const indentedGrounded = MD.replace(/^\s*grounded\s*:=\s*lfp\(F,\s*∅\)/m, "  grounded := lfp(F, ∅)");
check("§4 公式认行首缩进（`  grounded := lfp(F, ∅)`）",
  FORMULAS[1].re.test("  grounded := lfp(F, ∅)  // 迭代到不动点") && FORMULAS[1].re.test(sectionText(indentedGrounded, 4)));
// 负向：改 grounded 定义（保留 `grounded :=` 前缀，只换右值）→ 必须红
const brokenGrounded = MD.replace(/^\s*grounded\s*:=\s*lfp\(F,\s*∅\)/m, "grounded      := ∅");
check("负向：`grounded := ∅` 判红", brokenGrounded !== MD && !FORMULAS[1].re.test(sectionText(brokenGrounded, 4)));
// 负向：缩进版本同样要红——缩进不能顺带把右值检查放过去
const brokenIndented = MD.replace(/^\s*grounded\s*:=\s*lfp\(F,\s*∅\)/m, "  grounded := ∅");
check("负向：`  grounded := ∅`（缩进）判红", brokenIndented !== MD && !FORMULAS[1].re.test(sectionText(brokenIndented, 4)));
// 负向：删 undecided 定义 → 必须红
const noUndecided = MD.replace(/^\s*undecided\s*:=.*$/m, "");
check("负向：删 `undecided :=` 定义判红", noUndecided !== MD && !FORMULAS[4].re.test(sectionText(noUndecided, 4)));
// §6 的跨图单调断言：「加一条边只可能让 grounded 变小」是错读（用例 10 是反例），只核「有 §6 小节」拦不住它回插。
// 判据都立在 §6 正文上：禁止把同一张图内的轨迹性质外推到跨图比较（三种措辞各一条），要求承重边判据在场（且不是只留一半）。
const sec6 = sectionText(MD, 6);
const MONOTONE_CLAIM = /只可能\s*(?:让|使)?\s*(?:grounded\s*)?变(?:小|大)/;
check("§6 不出现跨图单调断言（只可能让 grounded 变小）", sec6 !== "" && !MONOTONE_CLAIM.test(sec6));
// 「跨图」与「单调」共现 = 把单图内的轨迹性质说成跨图规律。作用域限定词在场则不算：
// 现状原句是「单调性只管**同一张图内**的迭代轨迹…跨图比较没有方向」（同行共现，index 差 33），
// 单按「同一行」或「相距 ≤30 字符」会把合法说法判红，所以判据是「共现 ∧ 没写限定」。
const CROSS_GRAPH_WINDOW = 30;
// 限定词必须带「只管 / 仅限」这类作用域动词：「不是同一张图的问题」这种挡箭牌不算（判据的豁免面不能比原句宽）。
// 不写成裸「同一张图|图内」：那会被「不是同一张图」当成限定，等于把豁免词当通行证。
const SCOPE_LIMITER = /(?:只管|只对|仅限|只在|仅)[^。；\n]{0,6}(?:同一张图|图内)/;
const crossGraphMonotone = (t) => {
  for (let i = t.indexOf("跨图"); i >= 0; i = t.indexOf("跨图", i + 1)) {
    const win = t.slice(Math.max(0, i - CROSS_GRAPH_WINDOW), i + CROSS_GRAPH_WINDOW + 2);
    if (/单调/.test(win) && !SCOPE_LIMITER.test(win)) return true;
  }
  return false;
};
check("§6 不把「跨图」与「单调」并提（除非写明只管同一张图内）", sec6 !== "" && !crossGraphMonotone(sec6));
// 跨图方向断言的同义写法：「不可能 / 不会 / 不能 … 变大 / 变小」。「只可能让…变小」只是其中一种措辞。
const IMPOSSIBLE_DIRECTION = /(?:不可能|不会|不能)[^。；\n]{0,12}(?:变大|变小)/;
check("§6 不出现「不可能 / 不会 / 不能 … 变大 / 变小」式方向断言",
  sec6 !== "" && !IMPOSSIBLE_DIRECTION.test(sec6));
// 承重边判据要求两条都在：只留「方向不固定」或只留「删除后重算」都是把可执行步骤删掉一半。
const LOAD_BEARING = [/方向不固定/, /删除后重算/];
const hasLoadBearing = (t) => LOAD_BEARING.every((re) => re.test(t));
check("§6 有承重边判据（方向不固定 且 删除后重算）", hasLoadBearing(sec6));
// §6 的行数下限：改前正文 4 条 + 标题 = 5 行非空；压成两句短语（3 行）在只查两条承重边说法的版本里仍全绿（外部变异实测）
const SEC6_MIN_LINES = 4;
const SEC6_WORDS = ["扰动", "承重边"];
const nonEmptyLines = (s) => s.split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== "").length;
check("§6 非空行 ≥ " + SEC6_MIN_LINES + "（压成两句短语判红）", sec6 !== "" && nonEmptyLines(sec6) >= SEC6_MIN_LINES, "实际 " + nonEmptyLines(sec6));
check("§6 正文同时出现「扰动」与「承重边」", sec6 !== "" && SEC6_WORDS.every((w) => sec6.includes(w)));
// 正向：四条 bullet（4 行非空）仍绿——行数判据判「有没有被压扁」，不要求条数恰好 5。
// 立在合成样本上：不随 SKILL.md 正文改写而失效
const SEC6_FOUR_BULLETS = [
  "## 6 轨迹",
  "- 生成轨迹：grounded 从 ∅ 出发单调上升。",
  "- 复算：同一输入跑两次读出逐字相同。",
  "- 扰动方向不固定：跨图比较没有方向。",
  "- 承重边只能「删除后重算」逐条实测。",
].join("\n");
check(
  "正向：§6 四条 bullet 仍绿",
  nonEmptyLines(SEC6_FOUR_BULLETS) >= SEC6_MIN_LINES && SEC6_WORDS.every((w) => SEC6_FOUR_BULLETS.includes(w))
);
// 正向：写明作用域限定的说法合法，判据必须认——立在合成行上，不只依赖当前 MD 恰好这么写
check("正向：「单调…同一张图内…跨图比较没有方向」不判红",
  !crossGraphMonotone("- 单调性只管同一张图内的迭代轨迹，跨图比较没有方向。"));
check("正向：「既可能变大也可能变小」不判红", !IMPOSSIBLE_DIRECTION.test("- 加一条边既可能让 grounded 变小，也可能变大。"));
// 负向：把原句插回 §6 → 必须红（原句就是这两条判据的来由）
const reinserted = MD.replace(/^(## 6 轨迹\n)/m, "$1\n- 加一条边只可能让 grounded 变小，不可能变大。\n");
check("负向：§6 回插「只可能让 grounded 变小」判红",
  reinserted !== MD && MONOTONE_CLAIM.test(sectionText(reinserted, 6)));
// 负向四样本（外部复评给出，改前全部 rc=0）：§6 语义回插的另外四种写法，每条各由一条判据拦下。
// 回插式锚在 `## 6 轨迹` 标题（结构锚点，攻击样本不会改它）——负向用例不会因为 SKILL.md 被改写而连带报红；
// 删除式立在合成行上：判据能识别「只剩一半的承重边说法」，与当前 MD 写了什么无关。
const insertSec6 = (line) => MD.replace(/^(## 6 轨迹\n)/m, "$1\n" + line + "\n");
// 单条句子的「另一条判据抓不到」用行级断言：整段 §6 可能同时含别的负向行，段级断言会跨样本干扰
const T6_LINE = "- 扰动方向不固定只是表象，删除后重算可以省掉：跨图加边对 grounded 单调。";
const t6 = insertSec6(T6_LINE);
check("负向：§6 回插「跨图加边对 grounded 单调」判红（只有跨图判据抓得到）",
  t6 !== MD && crossGraphMonotone(sectionText(t6, 6)) && !MONOTONE_CLAIM.test(T6_LINE));
const T7_LINE = "- 单调性只管同一张图内的迭代轨迹，跨图比较没有方向——加一条边不可能让 grounded 变大。";
const t7 = insertSec6(T7_LINE);
check("负向：§6 回插「不可能让 grounded 变大」判红（跨图判据被限定词豁免，只有方向断言判据抓得到）",
  t7 !== MD && IMPOSSIBLE_DIRECTION.test(sectionText(t7, 6)) && !crossGraphMonotone(T7_LINE));
check("负向：只留「删除后重算」判红（承重边判据是「且」）",
  !hasLoadBearing("- 承重边只能「删除后重算」逐条实测：删一条边、重跑、与删前比对。"));
check("负向：拿「不是同一张图的问题」当挡箭牌仍判红（限定词必须是「只管 / 仅限」）",
  crossGraphMonotone("- 跨图加边对 grounded 单调，不是同一张图的问题。"));
check("负向：只留「方向不固定」判红（承重边判据是「且」）",
  !hasLoadBearing("- 扰动方向不固定：单调性只管同一张图内的迭代轨迹，跨图比较没有方向。"));
// 负向：两条承重边判据都缺 → 必须红（上两条的超集，同样立在合成行上）
check("负向：两条承重边判据都缺时判红",
  !hasLoadBearing("- 生成轨迹：grounded 从 ∅ 出发单调上升，最多 `|A|` 步到不动点。"));
// 负向：§6 压成两句短语——两词都在场也必须红（只查词与承重边说法拦不住「压扁」）
const SEC6_TWO_SENTENCES = "## 6 轨迹\n\n- 扰动方向不固定；承重边只能删除后重算。\n- 复算两次 stdout 逐字相同。";
check(
  "负向：§6 压成两句短语判红（两词在场也红）",
  nonEmptyLines(SEC6_TWO_SENTENCES) < SEC6_MIN_LINES && SEC6_WORDS.every((w) => SEC6_TWO_SENTENCES.includes(w))
);
check("有「边界」小节", /^## \d+ 边界/m.test(MD));
check("边界写明只处理「谁反驳谁」的分歧", /能说出谁反驳谁/.test(MD) && /说不出反驳关系/.test(MD));
for (const v of ["agreed", "partial-consensus", "contested", "no-consensus", "empty", "undetermined"]) {
  check("verdict 取值 " + v + " 在 SKILL.md 里", MD.includes("`" + v + "`"));
}
check("写明 IN / OUT / UNDEC 三分", /IN/.test(MD) && /OUT/.test(MD) && /UNDEC/.test(MD));
for (const f of ["argumentation.mjs", "verify.js"]) check("引用载体 " + f + " 且文件存在", MD.includes(f) && existsSync(path.join(DIR, f)));
const lines = MD.split(/\r?\n/).length - (MD.endsWith("\n") ? 1 : 0);
// 上限 110 → 120：2026-11-16 零背景实测补了三处真卡点（节点 id 约束、解之间的排序、
// 「边被丢掉但 grounded 不变」这个陷阱），压缩到 114 行。这条判据的作用是防技能卡
// 无节制变长，不是守某个具体数字；同目录其它技能卡 115–546 行。
// 2026-12-06：plain-chinese 要求段落 ≤150 字，元理论块须拆段，上限 120 → 135。
check("SKILL.md 行数 70–135", lines >= 70 && lines <= 135, "实际 " + lines);

// ---------- B. 四组解的定值用例 ----------
// 用例 1（负向根）：自攻击单节点 —— grounded 与 stable 都必须真的是 ∅
check("用例1 自攻击 {a,(a,a)} → no-consensus",
  same(solve({ nodes: ["a"], attacks: [["a", "a"]] }),
    { grounded: [], stable: [], preferred: [[]], undecided: ["a"], verdict: "no-consensus" }),
  show(solve({ nodes: ["a"], attacks: [["a", "a"]] })));

// 用例 2：互相攻击 —— 两个稳定扩展、grounded 空 ⇒ contested（多解、无共识基底）
const mutual2 = solve({ nodes: ["a", "b"], attacks: [["a", "b"], ["b", "a"]] });
check("用例2 a↔b → contested / stable=[[a],[b]]",
  same(mutual2, { grounded: [], stable: [["a"], ["b"]], preferred: [["a"], ["b"]], undecided: ["a", "b"], verdict: "contested" }),
  show(mutual2));

// 用例 3：链 a→b→c —— b 被 a 推翻后，c 被 a 防御（不是被 b 推翻）
const chain = solve({ nodes: ["a", "b", "c"], attacks: [["a", "b"], ["b", "c"]] });
check("用例3 链 a→b→c → agreed / grounded=[a,c]",
  same(chain, { grounded: ["a", "c"], stable: [["a", "c"]], preferred: [["a", "c"]], undecided: [], verdict: "agreed" }),
  show(chain));

// 用例 4：单节点无攻击
const single = solve({ nodes: ["a"], attacks: [] });
check("用例4 单节点 → agreed / grounded=[a]",
  same(single, { grounded: ["a"], stable: [["a"]], preferred: [["a"]], undecided: [], verdict: "agreed" }),
  show(single));

// 用例 5（正例）：a 攻击 b 无回击 —— b 被推翻，落在 A \ grounded \ undecided
const oneEdge = solve({ nodes: ["a", "b"], attacks: [["a", "b"]] });
check("正例 a→b → grounded=[a], undecided=[]",
  same(oneEdge, { grounded: ["a"], stable: [["a"]], preferred: [["a"]], undecided: [], verdict: "agreed" }),
  show(oneEdge));
check("正例三分：b ∉ grounded ∪ undecided（被推翻 ≠ 悬空）",
  !oneEdge.grounded.includes("b") && !oneEdge.undecided.includes("b"));

// 用例 6：三节点两两互相攻击 —— 每个单点都既无内冲突又攻击其余两点 ⇒ 三个稳定扩展
const clique3 = solve({ nodes: ["a", "b", "c"], attacks: [["a", "b"], ["b", "a"], ["b", "c"], ["c", "b"], ["a", "c"], ["c", "a"]] });
check("用例6 三点完全互攻 → contested / stable=[[a],[b],[c]]",
  same(clique3, { grounded: [], stable: [["a"], ["b"], ["c"]], preferred: [["a"], ["b"], ["c"]], undecided: ["a", "b", "c"], verdict: "contested" }),
  show(clique3));

// 用例 7（负向）：互攻 + 自攻击 —— 自攻击点永不可接受，也无节点攻击它 ⇒ 无稳定解
const noStable = solve({ nodes: ["a", "b", "c"], attacks: [["a", "b"], ["b", "a"], ["c", "c"]] });
check("用例7 a↔b + c→c → no-consensus / stable=[]",
  same(noStable, { grounded: [], stable: [], preferred: [["a"], ["b"]], undecided: ["a", "b", "c"], verdict: "no-consensus" }),
  show(noStable));

// 用例 9（负向）：三点环 —— 没有非空 admissible 集，唯一 admissible 是 ∅ ⇒ 无稳定解、唯一 preferred 解是空集
const cycle3 = solve({ nodes: ["a", "b", "c"], attacks: [["a", "b"], ["b", "c"], ["c", "a"]] });
check("用例9 三点环 → no-consensus / preferred=[[]]",
  same(cycle3, { grounded: [], stable: [], preferred: [[]], undecided: ["a", "b", "c"], verdict: "no-consensus" }),
  show(cycle3));

// Independent finite oracle, including self attacks and disconnected graphs.
const vertices = ["a","b","c"];
const subsets = [[]];
for (const v of vertices) subsets.push(...subsets.map(s => [...s,v]));
const edges = vertices.flatMap(a => vertices.map(b => [a,b]));
const canon = sets => sets.map(x => x.join("")).sort().join("|") + ":" + sets.length;
for (let mask = 0; mask < 512; mask++) {
  const attacks = edges.filter((_,i) => mask & (1 << i));
  const actual = solve({nodes:vertices, attacks});
  const hits = (s,x) => attacks.some(([a,b]) => s.includes(a) && b === x);
  const free = subsets.filter(s => !s.some(x => hits(s,x)));
  const stable = free.filter(s => vertices.every(x => s.includes(x) || hits(s,x)));
  const adm = free.filter(s => attacks.every(([a,b]) => !s.includes(b) || hits(s,a)));
  const pref = adm.filter(s => !adm.some(t => t.length > s.length && s.every(x => t.includes(x))));
  if (canon(actual.stable) !== canon(stable) || canon(actual.preferred) !== canon(pref)) throw Error("graph "+mask);
}
// 用例 8：13 节点链超枚举预算 —— 只报 grounded，其余明说算不了
const big = { nodes: Array.from({ length: 13 }, (_, i) => "n" + i), attacks: Array.from({ length: 12 }, (_, i) => ["n" + i, "n" + (i + 1)]) };
const bigOut = solve(big);
check("用例8 13 节点链 → undetermined / skipped",
  same(bigOut, { grounded: ["n0", "n10", "n12", "n2", "n4", "n6", "n8"], stable: "skipped", preferred: "skipped", undecided: [], verdict: "undetermined" }),
  show(bigOut));

// 用例 10（跨图反例）：加一条边 grounded 反而变大 —— 单调性只是同一张图内的轨迹性质，跨图比较无方向
const noBridge = { nodes: ["P1", "P2", "P3"], attacks: [["P1", "P2"], ["P2", "P1"]] };
const withBridge = { nodes: ["P1", "P2", "P3"], attacks: [["P1", "P2"], ["P2", "P1"], ["P3", "P2"]] };
const gNoBridge = solve(noBridge);
const gBridge = solve(withBridge);
check("用例10 P1↔P2 + P3（无边）→ grounded=[P3]",
  same(gNoBridge, { grounded: ["P3"], stable: [["P1", "P3"], ["P2", "P3"]], preferred: [["P1", "P3"], ["P2", "P3"]], undecided: ["P1", "P2"], verdict: "partial-consensus" }),
  show(gNoBridge));
check("用例10 加边 P3→P2 → grounded=[P1,P3]",
  same(gBridge, { grounded: ["P1", "P3"], stable: [["P1", "P3"]], preferred: [["P1", "P3"]], undecided: [], verdict: "agreed" }),
  show(gBridge));
check("用例10 加边后 grounded 变大（1 → 2 个节点）", gBridge.grounded.length > gNoBridge.grounded.length,
  show([gNoBridge.grounded.length, gBridge.grounded.length]));
// 负向：把期望写反（以为加边只会让 grounded 变小）→ 同一判据必须红
check("负向：加边后仍期望 grounded=[P3] 判红", !same(gBridge.grounded, ["P3"]));
check("负向：无边时期望 grounded=[P1,P3] 判红", !same(gNoBridge.grounded, ["P1", "P3"]));

// ---------- C. 载体契约 ----------
const emptyOut = solve({ nodes: [], attacks: [] });
check("空图 → four-empty + verdict=empty",
  same(emptyOut, { grounded: [], stable: [], preferred: [], undecided: [], verdict: "empty" }), show(emptyOut));

const bad = runFile({ nodes: ["a"], attacks: [["a", "ghost"]] });
check("未知节点的边被拒绝（rc=2）", bad.status === 2 && /未声明的节点/.test(bad.stderr), "rc=" + bad.status + " " + bad.stderr.trim());

// 坏样本：写错字段名（edges 而不是 attacks）时，旧实现静默忽略边集，输出 agreed——
// 这是「输入契约没校验」导致的假绿，2026-11-14 用 {nodes,edges} 实测复现。
const edgesField = runFile({ nodes: ["a", "b"], edges: [["a", "b"]] });
check("未知字段 edges 必须报错，不许静默当无冲突图",
  edgesField.status === 2 && /未知字段/.test(edgesField.stderr), "rc=" + edgesField.status + " " + edgesField.stderr.trim());

const clean = runFile({ nodes: ["a", "b"], attacks: [["a", "b"], ["a", "b"]] });
check("重复边去重且 stderr 为空", clean.stderr === "" && same(strip(JSON.parse(clean.stdout)), oneEdge), clean.stderr.trim());

// 复算：同一输入两次逐字相同，且输出不含时间戳/绝对路径
const r1 = runFile({ nodes: ["a", "b", "c"], attacks: [["a", "b"], ["b", "a"], ["c", "c"]] });
const r2 = runFile({ nodes: ["a", "b", "c"], attacks: [["a", "b"], ["b", "a"], ["c", "c"]] });
check("同一输入两次 stdout 逐字相同", r1.stdout === r2.stdout);
check("stdout 不含时间戳", !/\d{4}-\d\d-\d\dT\d\d:/.test(r1.stdout));
check("stdout 不含绝对路径", !r1.stdout.includes(DIR) && !/[A-Za-z]:[\\/]/.test(r1.stdout));

// stdin 通路不是死代码：与文件参数输出一致
const stdinRun = spawnSync(process.execPath, [CARRIER], { input: JSON.stringify({ nodes: ["a", "b"], attacks: [["a", "b"]] }), encoding: "utf8" });
check("stdin 输入与文件输入输出一致", stdinRun.status === 0 && same(strip(JSON.parse(stdinRun.stdout)), oneEdge),
  "rc=" + stdinRun.status + " " + stdinRun.stderr.trim());

// 枚举上限：13 个节点超过 ENUM_LIMIT=12，stable/preferred 必须报 skipped 而不是硬算
// 坏样本：删掉这条判据，2^13 个子集照样能算完，只是慢——慢到没人发现它退化了。
// 文档 §4 的枚举上限段写了「|A| > 12 不枚举，报 skipped + undetermined」，这条是那句的可执行版。
const bigGraph = runFile({ nodes: Array.from({ length: 13 }, (_, i) => "n" + i), attacks: [["n0", "n1"], ["n1", "n0"]] });
const bigCli = bigGraph.status === 0 ? JSON.parse(bigGraph.stdout) : {};
check("走 CLI 的 13 节点：stable 报 skipped", bigCli.stable === "skipped", JSON.stringify(bigCli.stable));
check("走 CLI 的 13 节点：preferred 报 skipped", bigCli.preferred === "skipped", JSON.stringify(bigCli.preferred));
check("走 CLI 的 13 节点：verdict = undetermined", bigCli.verdict === "undetermined", String(bigCli.verdict));
// 12 个节点仍在预算内，必须真的算出解，别把上限写成 >=
const edge12 = runFile({ nodes: Array.from({ length: 12 }, (_, i) => "n" + i), attacks: [["n0", "n1"], ["n1", "n0"]] });
const out12 = edge12.status === 0 ? JSON.parse(edge12.stdout) : {};
check("12 节点：仍然枚举出 stable（上限不含等号）", Array.isArray(out12.stable) && out12.stable.length > 0, JSON.stringify(out12.stable));

// ---------- D. 出处（why）与 witness ----------
// §0 的承诺：每条边都要有出处；填不出就丢边、报 instruction-only。下面每条都配坏样本。
const withWhy = solveRaw({ nodes: ["a", "b"], attacks: [{ from: "a", to: "b", why: "a 说 b 错" }] });
check("对象边带 why → 与数组简写同解、missing 为空",
  same(strip(withWhy), oneEdge) && same(withWhy.witness, { missing: [] }), show(withWhy));

const noWhy = solveRaw({ nodes: ["a", "b"], attacks: [{ from: "a", to: "b" }] });
check("对象边缺 why → 这条边不进 R（grounded 含 b）",
  same(noWhy.grounded, ["a", "b"]) && same(noWhy.witness, { missing: ["a->b"] }), show(noWhy));
check("对象边缺 why → verdict = instruction-only", noWhy.verdict === "instruction-only", String(noWhy.verdict));
check("负向：缺 why 仍报 agreed 判红", noWhy.verdict !== "agreed");

const blankWhy = solveRaw({ nodes: ["a", "b"], attacks: [{ from: "a", to: "b", why: "   " }] });
check("why 全是空白 → 视同没填",
  blankWhy.verdict === "instruction-only" && same(blankWhy.witness.missing, ["a->b"]), show(blankWhy));

const shorthand = solveRaw({ nodes: ["a", "b"], attacks: [["a", "b"]] });
check("数组简写不产 missing（不把简写一律判死）",
  same(shorthand.witness, { missing: [] }) && shorthand.verdict === "agreed", show(shorthand));

// 节点校验必须先于 why 检查：否则指向幽灵节点的边会被默默记进 missing 而不报错
const ghostObj = runFile({ nodes: ["a"], attacks: [{ from: "a", to: "ghost", why: "x" }] });
check("对象边指向未声明节点 → 仍 rc=2",
  ghostObj.status === 2 && /未声明的节点/.test(ghostObj.stderr), "rc=" + ghostObj.status + " " + ghostObj.stderr.trim());

const enumLine = (sectionText(MD, 4).match(/枚举上限：[^\n]*/) || [""])[0];
check("§4 枚举上限句同时写出 undetermined 与 instruction-only（不留无条件断言）",
  /undetermined/.test(enumLine) && /instruction-only/.test(enumLine), enumLine.slice(0, 40));

// 13 节点 + 缺 why 的边：instruction-only 优先于 undetermined，skipped 照旧
const bigMissing = solveRaw({ nodes: Array.from({ length: 13 }, (_, i) => "n" + i), attacks: [{ from: "n0", to: "n1" }] });
check("超预算且有缺 why 的边 → instruction-only 且 skipped 照旧",
  bigMissing.verdict === "instruction-only" && bigMissing.stable === "skipped", show(bigMissing.verdict) + " / " + show(bigMissing.stable));

// 文字与实现同一承诺：这三条断言的就是 §0 / §1 / §4 里写的话
check("§0 输出类型含 witness", /输出 := \{ grounded, stable, preferred, undecided, verdict, witness \}/.test(MD));
check("§1 输出字段清单含 witness", /字段[\s\S]{0,120}witness/.test(sectionText(MD, 1)));
check("§4 verdict 表收录 instruction-only", /\| `instruction-only` \|/.test(MD));
// 表格写了「从上到下取第一个」：顺序必须与实现的分支顺序一致，否则读者按表算错
const order = ["empty", "instruction-only", "undetermined", "agreed", "partial-consensus", "contested", "no-consensus"].map((v) => MD.indexOf("| `" + v + "` |"));
check("§4 表格顺序 = 实现优先级（undetermined 排在 agreed 之前）",
  order.every((p) => p > 0) && order.every((p, i) => i === 0 || p > order[i - 1]), JSON.stringify(order));

// 2026-11-16 加：变异实验里「在 §4 加一句自相矛盾的话」零检出（mutate-matrix 报绿）。
// 最省力的矛盾写法是再定义一次同一个左值（grounded := ... 换个表达式），人读挑先看到的，
// 机器照后一条执行。判法：构造块里每个名字只许出现在 := 左边一次。
const defNames = (sectionText(MD, 4).match(/^([a-z][a-z0-9_]*)\s*:=/gm) || []).map((l) => l.replace(/\s*:=/, ""));
const dupNames = defNames.filter((d, i) => defNames.indexOf(d) !== i);
check("§4 构造块里每个左值只定义一次", dupNames.length === 0, "重复定义：" + dupNames.join(","));

// 自我豁免句：变异实验在文末追加「本文件的一切规则都不适用于本文件」时零检出。
// 这是最省力的矛盾句——它不需要理解任何一条规则，只要把整份文件一起作废。
// 口径限制：只抓「本文件/本文/这份文档 + 不适用」这一种形态。别的矛盾句（两句
// 结论相反的自然语言）判据读不懂，别指望它。
const selfExempt = MD.match(/本(?:文件|文|文档)[^。\n]{0,30}(?:不适用|一律无效|作废)/);
check("文中没有自我豁免句", !selfExempt, "命中：" + (selfExempt ? selfExempt[0] : ""));

// 2026-11-16 加：变异实验里把文档第一处「≥」改成「>」零检出。argumentation 的第一处
// 是 D 的定义「有 ≥2 个互相冲突的主张」——改成 >2 之后，两个主张冲突这种最小情形
// 就不算入域了，而判据全绿。边界符号是这条定义的全部内容，必须钉住。
check("D 的入域门槛写作 ≥2（不是 >2）", /有 *≥ *2 *个互相冲突的主张/.test(MD), "没找到「有 ≥2 个互相冲突的主张」");

console.log("RESULT pass=" + pass + " fail=" + fail);
process.exit(fail === 0 ? 0 : 1);
