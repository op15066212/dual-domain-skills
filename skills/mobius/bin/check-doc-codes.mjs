#!/usr/bin/env node
// @guards -   // SKILL.md 第 5 节沿用旧版三种 code 的说法（未进 D 表）
/**
 * 判据：文档与代码的一致性，两件。
 *
 *   ① SKILL.md 里「返回的 code 只有三个：**…**」那行，必须与 hooks/verify.mjs
 *      实际 `code: "xxx"` 的集合**相等**——少列、多列、改名，任一方向都红。
 *   ② 文档里凡是 check-*.mjs 或 hooks/*.mjs，那个文件必须存在（正向判据）。
 *
 * 事故（第 ① 条）：SKILL.md 第 5 节沿用旧版说法「三种 code，判定用 total 当参照物」，
 * 而那套已被实测证伪（D4/D5）。**文档在教一个被证伪的做法，比代码有 bug 更坏。**
 *
 * 事故（第 ② 条）：移除 check-seam.mjs 同时把 M9 改判 check-loop.mjs —— 这次做对了。
 * 但同一个动作做一半（删文件忘改文档）就没人管，而文档没有任何东西会红。
 *
 * ## 为什么样本默认就跑（2026-11-27 组 2 抓到的洞）
 *
 * 本判据第一版把 8 条自检藏在 `--selftest` 后面，而 gate.mjs 调用时**不传这个参数**：
 *
 *     spawnSync(process.execPath, [path.join(dir, f)])   // 没有 --selftest
 *
 * 后果：gate 绿的时候，那 8 条样本一条都没执行。判据在闸门里只做了「集合比对」，
 * 自检成了摆设，而我写了「rc=0，8 条样本全绿」——只有带参数才成立。
 *
 * 这正是我们反复撞的那条：**判据绿了，但它没跑那些样本。**
 *
 * 修法（组 2 建议的第 ② 种，我采纳）：**默认宽，特例窄**。
 *   默认      主逻辑 + 8 条样本都跑（与 check-verify 一致）
 *   --quick   只跑主逻辑（想省时间时显式选择，而不是默认省掉）
 *
 * ## 口径上限
 *
 *   代码侧只扫 hooks/verify.mjs 一处。若将来别的钩子也返回带 code 的结果，
 *   这个判据看不见——那时要扩，不是现在猜。
 *
 * rc: 0 主逻辑与样本全过｜1 任一红｜2 读不到文件
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HOOK = path.join(HERE, "hooks", "verify.mjs");
const DOC = path.join(HERE, "..", "SKILL.md");

/** 从代码取 code 集合。 */
export function codesInCode(src) {
  return new Set([...src.matchAll(/code:\s*"([a-z][a-z-]*)"/g)].map((m) => m[1]));
}

/** 从文档取「现役 code」那一行。解析不到返回 null（那是语料问题，不是判据通过）。 */
export function codesInDoc(doc) {
  const m = doc.match(/返回的 code 只有三个：\*\*(.+?)\*\*/);
  if (!m) return null;
  return new Set([...m[1].matchAll(/`([a-z][a-z-]*)`/g)].map((x) => x[1]));
}

/** 纯函数：比较两个集合。 */
export function compare(codeSet, docSet) {
  if (!docSet) return { ok: false, why: "文档里找不到「返回的 code 只有三个：**…**」这一行" };
  const onlyCode = [...codeSet].filter((x) => !docSet.has(x));
  const onlyDoc = [...docSet].filter((x) => !codeSet.has(x));
  if (onlyCode.length || onlyDoc.length) {
    const parts = [];
    if (onlyCode.length) parts.push("代码有、文档没写：" + onlyCode.join(" "));
    if (onlyDoc.length) parts.push("文档写了、代码没有：" + onlyDoc.join(" "));
    return { ok: false, why: parts.join(" | ") };
  }
  return { ok: true, why: [...codeSet].sort().join(" / ") + "（两边一致）" };
}

/**
 * 文档里凡是 check-*.mjs 或 hooks/*.mjs，文件必须存在。
 *
 * 只认两种明确形态。第一版用 [a-z][a-z0-9-]*.mjs 太宽，把占位符 <x>.mjs 与
 * hooks/verify.mjs 的尾段也算进来，一次报 3 个假红 —— 判据的假设比输入宽。
 * 第二版加 hooks/ 前缀仍报 hooks/x.mjs；第三版要求两字符以上才绿。
 */
export function missingRefs(doc, exists) {
  const refs = [...new Set([...doc.matchAll(/((?:hooks\/)?check-[a-z-]{2,}\.mjs|hooks\/[a-z-]{2,}\.mjs)/g)].map((m) => m[1]))];
  const miss = refs.filter((r) => !exists(r));
  return { refs, miss };
}

/** 主逻辑：两件都判。返回 {ok, why}。 */
function main() {
  if (!fs.existsSync(HOOK)) return { ok: false, why: "读不到 " + HOOK };
  if (!fs.existsSync(DOC)) return { ok: false, why: "读不到 " + DOC };

  const codeSet = codesInCode(fs.readFileSync(HOOK, "utf8"));
  const docSrc = fs.readFileSync(DOC, "utf8");
  const docSet = codesInDoc(docSrc);
  const r = compare(codeSet, docSet);
  if (!r.ok) return { ok: false, why: "① " + r.why };

  const { refs, miss } = missingRefs(docSrc, (x) => fs.existsSync(path.join(HERE, x)));
  if (miss.length) return { ok: false, why: "② 文档引用了不存在的脚本：" + miss.join(" ") + "（共 " + refs.length + " 处引用）" };

  return { ok: true, why: "① " + r.why + "；② " + refs.length + " 处引用全部存在" };
}

/** 8 条样本。返回不符条数。不 exit —— 由调用方决定怎么合并。 */
export function runSamples() {
  let bad = 0;
  const ok = (n, c, d) => { console.log((c ? "PASS  " : "FAIL  ") + n + (d ? "  [" + d + "]" : "")); if (!c) bad += 1; };
  const C = new Set(["ok", "mojibake", "not-seen"]);

  ok("① 两边一致 -> 绿", compare(C, new Set(["ok", "mojibake", "not-seen"])).ok === true);
  ok("② 文档多列一个不存在的 code -> 红",
    compare(C, new Set(["ok", "mojibake", "not-seen", "queued"])).ok === false);
  ok("③ 文档少列一个 -> 红", compare(C, new Set(["ok", "mojibake"])).ok === false);
  ok("④ 代码改名而文档没跟 -> 红",
    compare(new Set(["ok", "mojibake", "not-seen-v2"]), C).ok === false);
  ok("⑤ 文档解析不到 -> 红（语料问题不是通过）", compare(C, null).ok === false);

  const docSample = "返回的 code 只有三个：**`a` / `b-c` / `d`**。";
  const parsed = codesInDoc(docSample);
  ok("⑥ 解析器能从样例取出三个 code", parsed && parsed.size === 3 && parsed.has("b-c"), parsed ? [...parsed].join(" ") : "null");

  // 文档引用的脚本必须存在（正向判据）
  const docOk = "跑 node check-aa.mjs 与 node check-bb.mjs";
  ok("⑦ 引用的脚本都存在 -> 绿", missingRefs(docOk, (r) => r === "check-aa.mjs" || r === "check-bb.mjs").miss.length === 0);
  ok("⑧ 引用了一个不存在的脚本 -> 红", missingRefs(docOk, () => false).miss.length === 2);

  return bad;
}

// ── 入口 ──
const quick = process.argv.includes("--quick");
const m = main();
if (m.ok) console.log("  OK   " + m.why);
else console.error("  RED  " + m.why);

const {WAIT_MS} = await import("./hooks/verify.mjs");
const contract = fs.readFileSync(DOC,"utf8");
for (const [kind,ms] of Object.entries(WAIT_MS)) {
  if (!contract.includes(kind+"="+ms+"ms")) throw Error("wait default mismatch: "+kind);
}
if (/withGoal\s*:\s*true/.test(fs.readFileSync(path.join(HERE,"turn.mjs"),"utf8"))) throw Error("loop must not change goals");
let sampleBad = 0;
if (quick) {
  console.log("  note --quick：跳过 8 条样本，只跑了主逻辑（gate 不这样调用）");
} else {
  sampleBad = runSamples();
  console.log("");
}

if (!m.ok || sampleBad) {
  if (sampleBad) console.error("doc-codes：" + sampleBad + " 条样本不符");
  process.exit(1);
}
// 末行必须说清「跑了什么」——--quick 跳过样本时还写「样本全过」是假陈述。
if (quick) {
  console.log("doc-codes：主逻辑过（注意：--quick 跳过 8 条样本，它们未被执行）");
} else {
  console.log("doc-codes：主逻辑 + 8 条样本全过（两个集合必须相等；引用的脚本必须存在）");
}
process.exit(0);
