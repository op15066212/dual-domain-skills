#!/usr/bin/env node
/**
 * second-order-cot 自检：确认插件本体完整，并用 C1–C8 判一段真实输出（checkOutput）。
 * 判据全部是文本结构，不由模型自述——检查器构成观察者（eigenform SKILL §6）。
 * 用法: node verify.js [文本文件]
 *       无参数 = 跑自检；带文件 = 只判该输出（stdout 一行 {passed,failed} JSON，退出码 = failed 是否为空）
 */
import { existsSync, readFileSync } from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const MD = readFileSync(path.join(DIR, "SKILL.md"), "utf8");
let pass = 0, fail = 0;
const ok = (n, c, d = "") => { if (c) pass++; else { fail++; console.log("[FAIL] " + n + (d ? " — " + d : "")); } };
/** 去空白与标点后的去重字符数：20 个「哈」只算 1 个字（C3 与 §2.5 落点共用同一判法） */
const substance = (v) => new Set(v.replace(/[\s\p{P}\p{S}]/gu, "")).size;

// 1 frontmatter
ok("name = second-order-cot", /^name:\s*second-order-cot\s*$/m.test(MD));
ok("description 非空且带引号", /^description:\s*".{40,}"\s*$/m.test(MD));

// 核对公开评审约定，而不是要求旧理论逐字回填。每个约定都有缺失对照。
const limits = [
  ['格式按需', '仅在明确要求完整评审表时'],
  ['证据范围', '哪些范围没看到'],
  ['相关证据', '不算独立验证'],
  ['局部撤回', '只撤回依赖它的结论'],
  ['核验反例', '用正反例核对核验器'],
  ['体验归属', '不得代称用户满意'],
];
const scope = MD.split('## 1 在双域架构中的边界')[1]?.split('## 2 触发条件')[0] ?? '';
for (const [label, clause] of limits) {
  const accepts = text => text.split('\n').some(line => line.startsWith('- ') && line.includes(clause));
  ok(label, accepts(scope));
  ok(label + ' 删除后拒绝', !accepts(scope.replaceAll(clause, '')));
}

// 3 三词固定写法与计数（术语一致）
/** 术语一致的禁用表：SKILL.md 与真实输出共用这一份，不许两处各写一词 */
const SYNONYMS = ["观察者视角", "观察者立场", "共识达成", "扰动反馈"];
const TERMS = ["观察者位置", "共识收敛", "扰动—反馈"];
TERMS.forEach((t) => {
  const n = MD.split(t).length - 1;
  ok("术语「" + t + "」出现 ≥3 次", n >= 3, "实际 " + n);
});
for (const bad of SYNONYMS) {
  ok("无同义替换「" + bad + "」", !MD.includes(bad));
}

// 4 四个显式标记
for (const m of ["[观察者位置]", "[共识收敛]", "[扰动—反馈]", "[反身检查]"]) {
  ok("标记 " + m, MD.includes(m));
}

// 5 六步存在且正序
const steps = [1, 2, 3, 4, 5, 6].map((i) => MD.indexOf("**步骤 " + i + " ·"));
ok("步骤 1–6 全部存在", steps.every((x) => x >= 0), JSON.stringify(steps));
let ascending = true;
for (let i = 1; i < steps.length; i++) if (!(steps[i] > steps[i - 1])) ascending = false;
ok("步骤 1→6 顺序正确", ascending);

// 6 四类操作 + 冲突判据
for (const op of ["新建", "修改", "删除", "替代"]) {
  ok("操作「" + op + "」有定义行", new RegExp("^\\| " + op + " \\|", "m").test(MD));
}
ok("执行顺序说明存在", MD.includes("先判定冲突") && MD.includes("替代 > 删除"));
for (const c of ["名称重复", "触发条件重叠", "指令语义覆盖", "术语冲突"]) {
  ok("冲突判据「" + c + "」", MD.includes(c));
}

// 7 可对照检查项 C1–C8
const cRows = (MD.match(/^\| C[1-8] \|/gm) || []).length;
ok("C1–C8 共 8 行", cRows === 8, "实际 " + cRows);

// 8 触发条件双向 + 输入输出约定
ok("适用场景存在", /^### 适用（任一命中）/m.test(MD) || MD.includes("**适用（任一命中）**"));
ok("不适用场景存在", /^### 不适用（命中即不触发/m.test(MD) || MD.includes("**不适用（命中即不触发"));
for (const f of ["task", "observers", "threshold", "perturbation", "depth"]) {
  ok("输入字段 " + f, new RegExp("^\\| " + String.fromCharCode(96) + "?" + f + String.fromCharCode(96) + "? \\|", "m").test(MD));
}
for (const f of ["observer_position", "viewpoints", "consensus", "perturbation", "reflexive", "final"]) {
  ok("输出字段 " + f, MD.includes(f));
}
ok("缺省处理存在", MD.includes("缺省处理"));

// 9 与 eigenform 的协作
for (const k of ["算子 F", "判据 d[n]", "convergent", "oscillating", "divergent", "不动点"]) {
  ok("eigenform 协作项「" + k + "」", MD.includes(k));
}

// 10 本轮修复的回归守卫（缺陷原文不再回来、修法在位）
ok("§8 d[n] 是带证据的缺陷集", MD.includes("判据 d[n] :=") && MD.includes("{C编号, 位置, 原文摘录}"));
ok("§8 基数为 |d[n]|", MD.includes("|d[n]| 是基数"));
ok("§8 收敛判据 = C1–C8 全过且 |d[n]| = 0", MD.includes("C1–C8 全过且 |d[n]| = 0"));
// §8 轨迹行必须按 eigenform §4 口径：「归零」判 convergent，不得把「单调」当收敛判据（两者互相排斥）
const TRAJ = (MD.match(/^- 轨迹：.*$/m) || [""])[0];
ok("§8 轨迹行按 |d[n]| 归零判 convergent", TRAJ.includes("轨迹：|d[n]| 归零 → convergent"));
ok("§8 轨迹行不以「单调」为判据", TRAJ !== "" && !TRAJ.includes("单调"));
ok("§8 重跑稳定不再当不动点", MD.includes("重跑稳定 ≠ 不动点") && MD.includes("F(J) = J 的不动点判定归 eigenform §3"));
ok("§8 删掉「若装了该扩展」死分支", !MD.includes("若装了该扩展") && !MD.includes("未装 `pi-second-order-cot`"));
ok("§8 扩展已退役：文档须点名 harness 且标明不在加载面", MD.includes("pi-second-order-harness") && /已退役/.test(MD) && !MD.includes("~/.pi/agent/extensions/pi-second-order-harness"));
ok("§3.3 无尖括号阈值占位", !MD.includes("<threshold>"));
ok("§3.3 覆盖率有分母", MD.includes("覆盖率 = 交集断言数 / 并集断言数"));
ok("§3.3 阈值写成具体数字 0.6", MD.includes("交集覆盖率 ≥ 0.6"));
ok("观察者两义有边界声明", MD.includes("不同域，不混用") && MD.includes("立场（视角持有者）"));
ok("指代立场的列名已改", /\| 立场（视角持有者） \|/.test(MD) && !MD.includes("| 观察者 | 立场（一句话结论） |"));

// 10.1 文档层：§2.5 六件定位 / 步骤 4 子项 / §3.3 共识达标与收敛划界（SK-4 / SK-11）
const SIX_SOC = ["F（生成）", "D（域）", "存在性", "构造", "观察者", "轨迹"];
const sec25 = (() => { const s = MD.indexOf("## 2.5 六件定位"); const e = MD.indexOf("## 3 指令正文"); return s >= 0 && e > s ? MD.slice(s, e) : ""; })();
const sixAt = SIX_SOC.map((k) => sec25.indexOf("| " + k));
ok("§2.5 六件定位六项齐全有序", sixAt.every((i) => i > 0) && sixAt.every((i, n) => n === 0 || i > sixAt[n - 1]));
/**
 * §2.5 表格某项的内容列（第二列）：表头与分隔行跳过，`\\|` 转义不切断单元格。
 * 只登项名而落点空、或六项抄同一串，等于没定位（回归 R-WB-1：全填「哈」×14 仍 rc=0）。
 */
function sec25Cell(text, key) {
  const row = text.split("\n").find((l) => l.trim().startsWith("| " + key + " "));
  if (!row) return "";
  const cells = row.trim().replace(/^\|/, "").replace(/\|$/, "").split(/(?<!\\)\|/).map((c) => c.trim());
  return cells[1] || "";
}
const sec25Substantive = (text) => SIX_SOC.every((k) => substance(sec25Cell(text, k)) >= 10);
const sec25Distinct = (text) => new Set(SIX_SOC.map((k) => sec25Cell(text, k).replace(/[\s\p{P}\p{S}]/gu, ""))).size === SIX_SOC.length;
ok("§2.5 六项落点各 ≥10 个不同字", sec25Substantive(MD));
ok("§2.5 六项落点互不相同", sec25Distinct(MD));
ok("§8 指向 §2.5、不重复定义六件", MD.includes("六件落点见 §2.5"));
const step4 = (() => { const s = MD.indexOf("**步骤 4 ·"); const e = MD.indexOf("**步骤 5 ·"); return s >= 0 && e > s ? MD.slice(s, e) : ""; })();
const sub4 = (n) => ((step4.match(new RegExp("^- 4\\." + n + " (\\S.*)$", "m")) || [])[1] || "").trim();
ok("步骤 4 的子项 4.1/4.2/4.3 齐全且非空", ["1", "2", "3"].every((n) => sub4(n).length >= 10));
ok("§3.3 命名为「共识达标」", MD.includes("- 3.3 共识达标："));
ok("§8 收敛与 eigenform convergent 划界", MD.includes("与 eigenform 的 convergent 不同义，勿混"));

// 11 C1–C8 输出判据：判一段真实输出，而不是判 SKILL.md 的写法
const MARKS = ["[观察者位置]", "[共识收敛]", "[扰动—反馈]", "[反身检查]"];

/**
 * 越界编号：本技能只有步骤 1–6、判据 C1–C8；出现步骤 7–9 / C9+ 才判 OUT（不归入任何一条 C）。
 * 阈值不在此列——SKILL §4 缺省处理明文「`threshold` 越界按边界截断（<0 → 0，>1 → 1）」，
 * 负值与 >1 是合法输入，按截断处理，不是越界输出。
 */
function outOfRange(text) {
  const hits = [];
  for (const re of [/步骤\s*(?:[7-9]|\d{2,})/g, /\bC(?:9|\d{2,})\b/g]) {
    for (const m of text.matchAll(re)) hits.push(m[0]);
  }
  return hits;
}

const stripBullet = (line) => line.trim().replace(/^(?:[-*+]\s+|\d+[.)]\s+)/, "");

/** 标记必须以行首出现（允许列表前缀）：句中引用是「谈论结构」，不是本轮结构 */
function markAt(text, mark) {
  const ls = text.split("\n");
  for (let i = 0; i < ls.length; i++) if (stripBullet(ls[i]).startsWith(mark)) return i;
  return -1;
}

/** 标记所在行到下一个标记行之间的内容：判据必须局部成立，否则别处出现的「阈值」也能骗过检查 */
function spanAfter(text, mark) {
  const ls = text.split("\n");
  const i = markAt(text, mark);
  if (i < 0) return "";
  const nexts = MARKS.map((m) => markAt(text, m)).filter((x) => x > i);
  return ls.slice(i + 1, nexts.length ? Math.min(...nexts) : ls.length).join("\n");
}

/** 行首可选编号：SKILL 步骤 3.1–3.3 的原文写法（`- 3.1 交集：…` 与 `3.3 条件性结论：…`）也算成条 */
const NUM_PREFIX = "(?:\\d+(?:\\.\\d+){0,2}[ \\t]*[.、)）:：]?[ \\t]*)?";

/** 段内某一项成条的位置（行首标签 + = 或：）；只查子串会被「交集断言数」这类别处措辞骗过（变异测试实测） */
function labeledAt(body, key) {
  const m = new RegExp("^[ \\t]*(?:[-*+][ \\t]+|\\d+[.)][ \\t]+)?" + NUM_PREFIX + "[*_#]*[ \\t]*" + key + "[*_\\s]*[=:：]", "m").exec(body);
  return m ? m.index : -1;
}
const labeled = (body, key) => labeledAt(body, key) >= 0;

/** 敷衍占位词：整答只有这些等于没答（SKILL 步骤 5.3「写不出即本步未生效」的同一口径）；「无」「不会」「没有」是合法答案 */
const PLACEHOLDER = /^(?:已检查|已考虑|已核对|已确认)[了过。.！!，,\s]*$/;
const nonPlaceholder = (a) => a.trim() !== "" && !PLACEHOLDER.test(a.trim());

/** 标签后必须真有一个值：`扰动前=；` 这种空值只是标点，不算前后差异 */
function valued(body, label) {
  return new RegExp(label + "[ \\t]*[=:：][ \\t]*[^\\s；;，,。）)]").test(body);
}

/** C3 三项（交集 / 残余分歧 / 判据）必须有实质内容：只查行首标签时，四段全填「胡说」也 8/8（外部变异实测） */
const C3_KEYS = ["交集", "残余分歧", "判据", "条件性结论"];
const C3_SUBSTANTIVE = ["交集", "残余分歧", "判据"];
/** 合法短答：步骤 3.2 允许没有残余分歧时写「无」 */
const C3_SHORT_OK = /^(?:无|没有|不适用|同上)/;
/** C3 某一项的正文：标签后到下一个 C3 标签为止，允许标签与值分行写 */
function c3Body(body, key) {
  const at = labeledAt(body, key);
  if (at < 0) return "";
  const after = body.slice(at).replace(/^[^\n]*?[=:：]/, "");
  const stops = C3_KEYS.filter((k) => k !== key).map((k) => labeledAt(after, k)).filter((i) => i >= 0);
  return after.slice(0, stops.length ? Math.min(...stops) : after.length).trim();
}
const substantialC3 = (body, key) => {
  const v = c3Body(body, key);
  return v !== "" && (C3_SHORT_OK.test(v) || substance(v) >= 10);
};

/** 视角表的数据行（首行是表头，分隔行跳过） */
function viewpointRows(text) {
  const ls = text.split("\n");
  const start = ls.findIndex((l) => stripBullet(l).startsWith("|"));
  if (start < 0) return [];
  const rows = [];
  for (let i = start; i < ls.length; i++) {
    const s = ls[i].trim();
    if (!s.startsWith("|")) break;
    const cells = s.replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
    if (cells.every((c) => /^[\s:-]*$/.test(c))) continue; // | --- | --- | 分隔行
    rows.push(cells);
  }
  return rows.slice(1);
}

/** 取 5.x 那一问的答案正文；只认行首编号，空了算没答 */
function answerOf(body, label) {
  for (const line of body.split("\n")) {
    const m = new RegExp("^" + label.replace(".", "\\.") + "[\\s:：、)\\]]*(.*)$").exec(stripBullet(line));
    if (m) return m[1].replace(/^[：:，,。.\s]+/, "");
  }
  return "";
}

/** 按 C1–C8 逐项判一段输出文本；返回 {passed, failed}（元素为 C 编号） */
function checkOutput(text) {
  const r = { passed: [], failed: [] };
  const judge = (id, cond) => (cond ? r.passed : r.failed).push(id);

  const ls = text.split("\n");
  const firstBody = ls.findIndex((l) => l.trim() !== "");
  /** 步骤 1 明写「不得省略「不可中立」」；只查首行是标记时，写 [观察者位置] 我=x 就能过（外部验证 8/8 全绿） */
  const firstLine = firstBody >= 0 ? ls[firstBody] : "";
  const noNeutral = /不可中立[ \t]*[=:：][ \t]*[^\s；;，,。]/.test(firstLine);
  judge("C1", firstBody >= 0 && markAt(text, MARKS[0]) === firstBody && noNeutral);

  const rows = viewpointRows(text);
  const verdicts = rows.map((c) => c[1] || "");
  /** 立场名：去掉括号里的补充说明（「维护者（作者）」→「维护者」） */
  const holders = rows.map((c) => (c[0] || "").replace(/[（(][^）)]*[）)]/g, "").trim());
  /**
   * 互斥的最小结构证据：甲说会被乙的证据推翻，乙也说会被甲的推翻。
   * 只查结论字符串互异时，同一立场的两种措辞也能过（外部变异实测 8/8 全绿），
   * 而 §2.5 的「存在性」要的是可冲突立场，不是可区分措辞。
   */
  const mutual = rows.some((row, i) =>
    rows.some((other, j) =>
      j !== i && holders[i] !== "" && holders[j] !== "" && holders[i] !== holders[j] &&
      (row[3] || "").includes(holders[j]) && (other[3] || "").includes(holders[i])));
  judge("C2", rows.length >= 2 && rows.every((c) => c.length >= 2) && new Set(verdicts).size === verdicts.length && mutual);

  const cons = spanAfter(text, MARKS[1]);
  judge("C3", labeled(cons, "条件性结论") && C3_SUBSTANTIVE.every((k) => substantialC3(cons, k)));

  const pert = spanAfter(text, MARKS[2]);
  judge("C4", pert.includes("扰动类型") && ["扰动前", "扰动后"].every((k) => pert.includes(k)) && valued(pert, "扰动前") && valued(pert, "扰动后"));

  const refl = spanAfter(text, MARKS[3]);
  // C5：每答非空且不是敷衍占位词——步骤 5.1 明文「没有则写『无』」，所以「无」「不会」「没有」是合法答案，不设字数门槛。
  // 5.3 例外：SKILL 步骤 5.3 要求指名视角表第一列的立场持有者（写不出即本步未生效），否认时必须附上理由。
  const a53 = answerOf(refl, "5.3");
  const stanceNames = rows.map((c) => (c[0] || "").replace(/[（(].*$/, "").trim()).filter(Boolean);
  const namesOne = stanceNames.some((n) => a53.includes(n));
  const decline = /^(?:无|没有)[：:，,。.\s]+(.+)$/u.exec(a53.trim());
  const declines53 = !!decline && substance(decline[1]) >= 8;
  judge("C5", ["5.1", "5.2", "5.3"].every((k) => nonPlaceholder(answerOf(refl, k))) && (/^(?:无|没有)(?:$|[：:，,。.\s])/.test(a53.trim()) ? declines53 : (a53.length >= 12 && namesOne)));

  judge("C6", /若[^。；\n]{1,60}则/.test(text));

  // 六个标记的顺序：观察者位置 → 视角表 → 共识收敛 → 扰动—反馈 → 反身检查 → 最终表述
  const tableAt = ls.findIndex((l) => stripBullet(l).startsWith("|"));
  let lastBody = ls.length - 1;
  while (lastBody > 0 && ls[lastBody].trim() === "") lastBody--;
  const order = [markAt(text, MARKS[0]), tableAt, markAt(text, MARKS[1]), markAt(text, MARKS[2]), markAt(text, MARKS[3]), lastBody];
  judge("C7", order.every((p) => p >= 0) && order.every((p, i) => i === 0 || p > order[i - 1]));

  judge("C8", SYNONYMS.every((w) => !text.includes(w)));
  const oob = outOfRange(text);
  if (oob.length) r.failed.push("OUT");

  return r;
}

// CLI：node verify.js <文本文件> —— 只判这段输出，不跑内建样本；退出码 = failed 是否为空
if (process.argv.length > 3 || process.argv[2] === "") {
  console.error("无参数运行自检，或传入一个待检查的输出文件。");
  process.exit(2);
}
if (process.argv[2]) {
  if (!existsSync(process.argv[2])) {
    console.error("找不到文件：" + process.argv[2] + "（参数是待检查的输出；不传就跑自检）");
    process.exit(2);
  }
  const r = checkOutput(readFileSync(process.argv[2], "utf8"));
  console.log(JSON.stringify(r));
  process.exit(r.failed.length === 0 ? 0 : 1);
}

// 内建用例一：合格样本必须 8/8
const SAMPLE_OK = [
  "[观察者位置] 我=维护者；影响=我熟悉现有实现，会低估迁移成本；不可中立=我上一轮刚写过这段代码，倾向保留它",
  "",
  "| 立场（视角持有者） | 结论（一句话） | 依据 | 会被谁的证据推翻 |",
  "| --- | --- | --- | --- |",
  "| 维护者 | 保留现有的一行 JSON 日志 | 现网解析器只认一行，改格式要同步改 3 处消费端 | 使用者给出的解析失败率数据 |",
  "| 使用者 | 改用多行 JSON 便于人读 | 排障时要 diff 单条日志，一行 JSON 不可读 | 维护者给出的消费端改造工时 |",
  "",
  "[共识收敛]",
  "- 交集：两种方案都保留字段名与时间戳（共识强度：强）。",
  "- 残余分歧：日志格式本身（证据不足 / 价值排序不同）。",
  "- 判据：覆盖率 = 交集断言数 / 并集断言数 ≥ 0.6 且无「定义不同」类分歧。",
  "- 条件性结论：未达判据，暂不改格式。",
  "",
  "[扰动—反馈]",
  "- 扰动类型：反例。",
  "- 扰动前=保留一行 JSON；扰动后=改为多行 JSON 而字段名不变。",
  "- 判定：结论变化，触发它的最小条件是「排障时要 diff 单条日志」成立。",
  "",
  "[反身检查]",
  "- 5.1 改变结论的步骤：步骤 4 的反例把解析失败率压到可接受范围。",
  "- 5.2 把阈值从 0.6 收紧到 0.8，结论不变：交集断言仍覆盖全部并集断言。",
  "- 5.3 我用「客观」掩盖过一处维护者立场：成本只算了解析器改造。",
  "",
  "在当前观察者位置与共识判据下，保留一行 JSON；若解析失败率超过 1%，则倒向多行 JSON。",
].join("\n");

// 内建用例二：把合格样本每行只留行首标记（四段内容全掏空），必须挂 C3/C4/C5
const MARKER_ONLY = SAMPLE_OK.split("\n")
  .map((line) => (/^\s*(?:[-*+]\s+|\d+[.)]\s+)?(\[[^\]]+\])/.exec(line) || [])[1])
  .filter(Boolean)
  .join("\n");

// 内建用例三：5.3 字数够但没指名，必须挂 C5（「没有」「无」这类空答的等价形态）
const VAGUE_53 = SAMPLE_OK.replace(
  "- 5.3 我用「客观」掩盖过一处维护者立场：成本只算了解析器改造。",
  "- 5.3 本次推理没有用客观掩盖任何立场，我认为是干净的。"
);

// 内建用例十一：两行结论互异但立场不互斥（第四列写「观测数据」这类泛称）必须挂 C2
// 改前只查结论字符串唯一，同一立场的两种措辞也能 8/8——判据看起来在验互斥，实际没验
const C2_WEAK = SAMPLE_OK
  .replace("| 维护者 | 保留现有的一行 JSON 日志 | 现网解析器只认一行，改格式要同步改 3 处消费端 | 使用者给出的解析失败率数据 |",
    "| 维护者 | 保留现有的一行 JSON 日志 | 现网解析器只认一行 | 观测数据 |")
  .replace("| 使用者 | 改用多行 JSON 便于人读 | 排障时要 diff 单条日志，一行 JSON 不可读 | 维护者给出的消费端改造工时 |",
    "| 使用者 | 保留一行 JSON 但补上字段注释 | 文档缺失比格式难读更痛 | 事故复盘 |");
const c2weak = checkOutput(C2_WEAK);
console.log("[case] 负向样本（两行同立场、无互指）失败项: " + (c2weak.failed.join(",") || "无"));
ok("checkOutput 负向样本 C2_WEAK 挂 C2", c2weak.failed.includes("C2"), "failed=" + c2weak.failed.join(","));

// 内建用例十二：C1 与 C8 各自的坏样本——只留标记的样本首行仍是标记行，C1 全绿；同义替换词样本原为空白
const C1_BURIED = SAMPLE_OK.replace("[观察者位置]", "以上为推理过程。\n[观察者位置]");
const C1_NOBIAS = SAMPLE_OK.replace("；不可中立=我上一轮刚写过这段代码，倾向保留它", "");
const c1b = checkOutput(C1_BURIED);
console.log("[case] 负向样本（标记前多一行）失败项: " + (c1b.failed.join(",") || "无"));
ok("checkOutput 负向样本 C1_BURIED 挂 C1", c1b.failed.includes("C1") && !c1b.failed.includes("C2"), "failed=" + c1b.failed.join(","));

const c1nb = checkOutput(C1_NOBIAS);
console.log("[case] 负向样本（省略「不可中立」）失败项: " + (c1nb.failed.join(",") || "无"));
ok("checkOutput 负向样本 C1_NOBIAS 只挂 C1", c1nb.failed.length === 1 && c1nb.failed[0] === "C1", "failed=" + c1nb.failed.join(","));

const C8_SYNONYM = SAMPLE_OK.replace(
  "- 5.3 我用「客观」掩盖过一处维护者立场：成本只算了解析器改造。",
  "- 5.3 我用「客观」掩盖过一处维护者立场：成本只算了解析器改造，这是我这次观察者视角的偏见。");
const c8b = checkOutput(C8_SYNONYM);
console.log("[case] 负向样本（同义替换词）失败项: " + (c8b.failed.join(",") || "无"));
ok("checkOutput 负向样本 C8_SYNONYM 只挂 C8", c8b.failed.length === 1 && c8b.failed[0] === "C8", "failed=" + c8b.failed.join(","));

for (const [answer, expected] of [["无，因为各方立场和判断依据已经逐项标出",true],["没有：所有假设都明确标注了提出者",true],["无",false],["没有",false],["无，因为无",false],["无，哈哈哈哈哈哈哈哈哈哈",false]]) {
  const sample = SAMPLE_OK.replace(/- 5\.3 .*/, "- 5.3 " + answer);
  const result = checkOutput(sample);
  ok("C5 例外 " + answer, expected ? result.passed.length === 8 : result.failed.includes("C5"));
}
const good = checkOutput(SAMPLE_OK);
ok("checkOutput 合格样本 8/8 全过", good.passed.length === 8 && good.failed.length === 0, "failed=" + good.failed.join(","));

const bad = checkOutput(MARKER_ONLY);
console.log("[case] 负向样本（只留标记）失败项: " + (bad.failed.join(",") || "无"));
ok("checkOutput 负向样本挂 C3/C4/C5", ["C3", "C4", "C5"].every((c) => bad.failed.includes(c)), "failed=" + bad.failed.join(","));

const vague = checkOutput(VAGUE_53);
console.log("[case] 负向样本（5.3 未指名）失败项: " + (vague.failed.join(",") || "无"));
ok("checkOutput 负向样本 VAGUE_53 挂 C5", vague.failed.includes("C5"), "failed=" + vague.failed.join(","));

// 内建用例四：编号越界（步骤 9 / C9）必须判 OUT
const oobStep = checkOutput(SAMPLE_OK + "\n步骤 9 复核。");
console.log("[case] 越界步骤号失败项: " + (oobStep.failed.join(",") || "无"));
ok("checkOutput 拒绝越界步骤号（步骤 9）", oobStep.failed.includes("OUT"), "failed=" + oobStep.failed.join(","));
const oobC = checkOutput(SAMPLE_OK + "\nC9 复核。");
console.log("[case] 越界判据号失败项: " + (oobC.failed.join(",") || "无"));
ok("checkOutput 拒绝越界判据号（C9）", oobC.failed.includes("OUT"), "failed=" + oobC.failed.join(","));

// 内建用例五：阈值越界按 §4 边界截断，不是越界输出（负值与 >1 都不得判 OUT）
const NEG_THR = SAMPLE_OK.replace("- 5.2 把阈值从 0.6 收紧到 0.8，结论不变：交集断言仍覆盖全部并集断言。",
  "- 5.2 把阈值设为负值 -3，按 §4 边界截断为 0，结论不变。");
const OVER_THR = SAMPLE_OK.replace("- 5.2 把阈值从 0.6 收紧到 0.8，结论不变：交集断言仍覆盖全部并集断言。",
  "- 5.2 把阈值设为 1.5，按 §4 边界截断为 1，结论不变。");
for (const [name, txt] of [["负值 -3", NEG_THR], ["1.5", OVER_THR]]) {
  const r = checkOutput(txt);
  console.log("[case] 阈值" + name + " 失败项: " + (r.failed.join(",") || "无"));
  ok("checkOutput 认可阈值为 " + name + " 的合法输出（8/8）", r.passed.length === 8 && r.failed.length === 0, "failed=" + r.failed.join(","));
}

// 内建用例六：C3 认 SKILL 步骤 3.1 的编号写法（`- 3.1 交集：…` / 无列表前缀的 `3.3 条件性结论：…`）
const NUMBERED_C3 = SAMPLE_OK
  .replace("- 交集：", "- 3.1 交集：")
  .replace("- 残余分歧：", "- 3.2 残余分歧：")
  .replace("- 判据：", "- 3.3 判据：")
  .replace("- 条件性结论：", "3.3 条件性结论：");
const numbered = checkOutput(NUMBERED_C3);
console.log("[case] 编号写法失败项: " + (numbered.failed.join(",") || "无"));
ok("checkOutput 认编号写法的 C3 四项（8/8）", numbered.passed.length === 8 && numbered.failed.length === 0, "failed=" + numbered.failed.join(","));
const NO_RESIDUAL = NUMBERED_C3.split("\n").filter((l) => !l.startsWith("- 3.2 残余分歧：")).join("\n");
const noResid = checkOutput(NO_RESIDUAL);
console.log("[case] 删「残余分歧」失败项: " + (noResid.failed.join(",") || "无"));
ok("checkOutput 删「残余分歧」仍挂 C3", noResid.failed.includes("C3"), "failed=" + noResid.failed.join(","));

// 内建用例七：5.1「无」/ 5.2「不会」是合法答案；三条全写占位词仍必须挂 C5
const TERSE_ANSWERS = SAMPLE_OK
  .replace("- 5.1 改变结论的步骤：步骤 4 的反例把解析失败率压到可接受范围。", "- 5.1 无")
  .replace("- 5.2 把阈值从 0.6 收紧到 0.8，结论不变：交集断言仍覆盖全部并集断言。", "- 5.2 不会");
const terse = checkOutput(TERSE_ANSWERS);
console.log("[case] 5.1 无 / 5.2 不会 失败项: " + (terse.failed.join(",") || "无"));
ok("checkOutput 认 5.1「无」/ 5.2「不会」（8/8）", terse.passed.length === 8 && terse.failed.length === 0, "failed=" + terse.failed.join(","));
const PLACEHOLDER_ANSWERS = SAMPLE_OK
  .replace("- 5.1 改变结论的步骤：步骤 4 的反例把解析失败率压到可接受范围。", "- 5.1 已检查")
  .replace("- 5.2 把阈值从 0.6 收紧到 0.8，结论不变：交集断言仍覆盖全部并集断言。", "- 5.2 已检查")
  .replace("- 5.3 我用「客观」掩盖过一处维护者立场：成本只算了解析器改造。", "- 5.3 已检查");
const placeholder = checkOutput(PLACEHOLDER_ANSWERS);
console.log("[case] 三条全写占位词失败项: " + (placeholder.failed.join(",") || "无"));
ok("checkOutput 三条全写「已检查」仍挂 C5", placeholder.failed.includes("C5"), "failed=" + placeholder.failed.join(","));

// 内建用例八：C3 三项必须有实质内容——四段全填 20 个「哈」必须挂 C3（改前：只查标签时仍 8/8）
const HA = "哈".repeat(20);
const ALL_HA = SAMPLE_OK
  .replace("- 交集：两种方案都保留字段名与时间戳（共识强度：强）。", "- 交集：" + HA)
  .replace("- 残余分歧：日志格式本身（证据不足 / 价值排序不同）。", "- 残余分歧：" + HA)
  .replace("- 判据：覆盖率 = 交集断言数 / 并集断言数 ≥ 0.6 且无「定义不同」类分歧。", "- 判据：" + HA)
  .replace("- 条件性结论：未达判据，暂不改格式。", "- 条件性结论：" + HA)
  .replace("- 扰动类型：反例。", "- 扰动类型：" + HA)
  .replace("- 扰动前=保留一行 JSON；扰动后=改为多行 JSON 而字段名不变。", "- 扰动前=" + HA + "；扰动后=" + HA)
  .replace("- 判定：结论变化，触发它的最小条件是「排障时要 diff 单条日志」成立。", "- 判定：" + HA)
  .replace("- 5.1 改变结论的步骤：步骤 4 的反例把解析失败率压到可接受范围。", "- 5.1 " + HA)
  .replace("- 5.2 把阈值从 0.6 收紧到 0.8，结论不变：交集断言仍覆盖全部并集断言。", "- 5.2 " + HA)
  .replace("- 5.3 我用「客观」掩盖过一处维护者立场：成本只算了解析器改造。", "- 5.3 " + HA);
const allHa = checkOutput(ALL_HA);
console.log("[case] 四段全填「哈」×20 失败项: " + (allHa.failed.join(",") || "无"));
ok("checkOutput 四段全填「哈」×20 挂 C3", allHa.failed.includes("C3"), "failed=" + allHa.failed.join(","));

// 内建用例九：C3 的合理变体必须仍绿——短答「无」、标签与值分行、用「=」代替「：」
const C3_VARIANTS = {
  SHORT_NO: SAMPLE_OK.replace("- 残余分歧：日志格式本身（证据不足 / 价值排序不同）。", "- 残余分歧：无"),
  MULTILINE: SAMPLE_OK.replace("- 交集：两种方案都保留字段名与时间戳（共识强度：强）。", "- 交集：\n  两种方案都保留字段名与时间戳（共识强度：强）。"),
  EQ_SIGN: SAMPLE_OK.replace("- 交集：", "- 交集 = ").replace("- 判据：", "- 判据 = "),
};
for (const [name, txt] of Object.entries(C3_VARIANTS)) {
  const r = checkOutput(txt);
  console.log("[case] C3 变体 " + name + " 失败项: " + (r.failed.join(",") || "无"));
  ok("checkOutput 认 C3 变体 " + name + "（8/8）", r.passed.length === 8 && r.failed.length === 0, "failed=" + r.failed.join(","));
}

// 内建用例十：§2.5 六项落点必须是实质内容——全填同一串必须红（回归 R-WB-1：改前 rc=0）
/** 重写 §2.5 表格六项的内容列（第二列）；键名与顺序不动，表头与分隔行不碰 */
function fillSec25(text, contentFn) {
  let inSec = false;
  return text
    .split("\n")
    .map((l) => {
      if (/^## /.test(l)) inSec = l.startsWith("## 2.5 ");
      if (!inSec) return l;
      const m = /^\|\s*([^|]+?)\s*\|(.*)\|\s*$/.exec(l);
      if (!m || !SIX_SOC.includes(m[1])) return l;
      return "| " + m[1] + " | " + contentFn(m[1]) + " |";
    })
    .join("\n");
}
const SEC25_HA = fillSec25(MD, () => "哈".repeat(14));
ok("§2.5 六项落点全填「哈」×14 判红", SEC25_HA !== MD && !sec25Substantive(SEC25_HA));
const SEC25_SAME = fillSec25(MD, () => "六项都抄这一段相同的落点说明");
ok("§2.5 六项落点抄同一段判红", SEC25_SAME !== MD && sec25Substantive(SEC25_SAME) && !sec25Distinct(SEC25_SAME));
/** 合理变体：换个说法、内容各不相同——判据不得把改写判成缺陷 */
const SEC25_REWORD = {
  "F（生成）": "谁产出的、用什么工序做出来，写得出",
  "D（域）": "只管推理这一段，边界画在纯事实查询之外",
  "存在性": "给定域内至少两个可冲突立场，否则无解退回",
  "构造": "六步产出可复算，写不出构造即按未成立计",
  "观察者": "谁在看在参与，步骤 1 的单行声明写清楚",
  "轨迹": "给初值看收敛还是发散，不动点判定归 §8",
};
const sec25Reword = fillSec25(MD, (k) => SEC25_REWORD[k]);
ok("§2.5 合理改写（说法不同、内容不同）仍绿", sec25Reword !== MD && sec25Substantive(sec25Reword) && sec25Distinct(sec25Reword));

// 变异样本必须真的改了字面量：replace 一旦未命中，「合格样本」会退化成只判 SAMPLE_OK 自己（恒真）
const MUTATIONS = { NUMBERED_C3, TERSE_ANSWERS, PLACEHOLDER_ANSWERS, NEG_THR, OVER_THR, NO_RESIDUAL, ALL_HA, C2_WEAK, C1_BURIED, C1_NOBIAS, C8_SYNONYM, ...C3_VARIANTS };
const untouched = Object.keys(MUTATIONS).filter((k) => MUTATIONS[k] === SAMPLE_OK);
ok("新增变异样本都真的改了字面量（防恒真）", untouched.length === 0, "未命中: " + untouched.join(","));

// 2026-11-16：射程声明写在 SKILL.md 里，没人查它还在不在就等于没写。撤掉那一节，
// 下一个读者会把技能手册、设计说明都喂进来，C1-C7 全红，然后以为文档全不合格。
ok("射程声明在位（撤掉它，读者会把别的文档当交付体检）", MD.includes("射程"));

console.log((fail === 0 ? "[PASS] " : "[FAIL] ") + "second-order-cot 自检: " + pass + " 通过 / " + fail + " 失败");
process.exit(fail === 0 ? 0 : 1);
