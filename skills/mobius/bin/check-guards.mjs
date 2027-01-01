#!/usr/bin/env node
// @guards -   // 它自己不挡具体事故：它判「每条防御都指名了它挡哪条事故」这件事本身
/**
 * 判据：P1「每层防御指名它挡的已发生事故」的两侧必须接上。
 *
 * 为什么有（2026-11-27，布尔格反演算出来的）：
 *
 *   ζ 侧：20 条缺陷都在 D 表里、44 条 check 各自绿 —— 看起来「都有」
 *   μ 侧：扫 D 表文本里的 check-[a-z-]+，只有 3 条（D15/D16/D18）点到了判据名
 *
 *     node -e 扫        ->  点名 3 条 / 没点名 17 条
 *
 * 两侧对不上，P1 就不可判。这条判据把 SIGN-OFF 的「二之补」那节与各 check 的
 * @guards 声明对拍，报三种东西：
 *
 *   ① 幽灵引用：@guards 写了 D 编号，D 表里没有
 *   ② 裸缺陷：  D 表里有，没有任何 @guards 指向它，且没标「读法类，无判据」
 *   ③ 集中度：  一条 check 挡 N>=3 条缺陷 —— 它坏了 N 条同时复活，而 gate 只红一步
 *
 * ③ 不判红（它是风险信息，不是错误）；①② 判红。
 *
 * 口径上限：@guards 是**声明**，不是推断。判据只能证明「声明与缺陷表对得上」，
 * 证明不了「声明的映射在语义上正确」。后者要人核——所以这一节末尾写了归属，可追。
 *
 * rc: 0 闭合｜1 幽灵引用或裸缺陷｜2 读不到文件
 * --selftest：三组坏样本各自必须红
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SIGN = path.resolve(HERE, "..", "SIGN-OFF.md");
const ROOT = path.resolve(HERE, "..");

/**
 * 解析 SIGN-OFF 的「二、修过的缺陷」表：拿到 D 编号**全集**。
 *
 * 为什么需要它（2026-11-27，造坏样本时发现的真缺口）：
 * 原来只判「映射表里写的每一条，@guards 对得上吗」。
 * 于是我从映射表里删掉 D8 一行，判据仍然全绿 —— **它只检查表里写了什么，不检查表是不是漏了。**
 *
 * 这正是今天第四次出现的形状：绿的前提没发生，而绿本身不区分「对了」与「还没轮到我」。
 * 补法：D 表是事故全集，映射表必须与它一一对应。少一条就红。
 */
export function parseDefects(md) {
  const norm = String(md).split("\r\n").join("\n");
  const sec = norm.match(/## 二、修过的缺陷[\s\S]*?(?=\n## )/);
  if (!sec) return new Set();
  const ids = new Set();
  for (const line of sec[0].split("\n")) {
    if (!line.startsWith("|")) continue;
    const m = (line.split("|")[1] || "").trim().match(/^D\d+/);
    if (m) ids.add(m[0]);
  }
  return ids;
}
/** 解析 SIGN-OFF 的「二之补」表：D 编号 -> { who, where } 或 { reading: true }。 */
export function parseMap(md) {
  const out = new Map();
  const sec = md.match(/## 二之补[\s\S]*?(?=\n## )/);
  if (!sec) return out;
  for (const line of sec[0].split("\n")) {
    // 两种表格形态都要认：编号独占一格（| D1 | 探针 | 位置 |）与编号带描述同格
    // （| D1 探针含换行 | 谁挡着 | 位置 |）。SIGN-OFF 实际写的是后者；
    // 原来只认前者，于是 parseMap 返回空表，判据报「找不到映射表」——红的原因不是
    // 映射缺失，是判据读不出已有的表（应按实际表格格式读取）。
    const m = line.match(/^\|\s*(D\d+)[^|]*\|([^|]*)\|([^|]*)\|/);
    if (!m) continue;
    const who = m[2].trim();
    const where = m[3].trim();
    if (/读法类/.test(who)) { out.set(m[1], { reading: true }); continue; }
    const names = [...who.matchAll(/`([^`]+)`/g)].map((x) => x[1]);
    out.set(m[1], { names, where });
  }
  return out;
}

/** 从一个 check 源码里读出 @guards 声明。返回 { ids: [], none: bool, missing: bool }。 */
export function parseGuards(src) {
  const line = String(src).split("\n").find((l) => /@guards\s/.test(l));
  if (!line) return { ids: [], none: false, missing: true };
  const raw = line.replace(/^.*@guards\s+/, "").split("//")[0].trim();
  if (raw === "-" || raw === "") return { ids: [], none: true, missing: false };
  const ids = [...raw.matchAll(/D\d+/g)].map((m) => m[0]);
  return { ids, none: ids.length === 0, missing: false };
}

/** 纯判：给声明与映射，算三种结论。 */
export function judge(guardsByFile, mapping, extra = [], defects = new Set()) {
  const ghost = [];
  const covered = new Set();
  const load = [];
  for (const [file, g] of Object.entries(guardsByFile)) {
    if (g.missing) { ghost.push(file + "：没有 @guards 行"); continue; }
    for (const id of g.ids) {
      if (!mapping.has(id)) ghost.push(file + "：引用了不存在的 " + id);
      else covered.add(id);
    }
    if (g.ids.length >= 3) load.push(file + "：" + g.ids.length + " 条（" + g.ids.join(",") + "）");
  }
  const bare = [];
  for (const [id, v] of mapping) {
    if (v.reading) continue;
    const names = v.names || [];
    if (!names.length) { bare.push(id + "：映射表里没写判据名"); continue; }
    const hit = names.some((n) => Object.entries(guardsByFile).some(([f, g]) =>
      (f.includes(n) || f === n) && g.ids.includes(id)));
    if (!hit) bare.push(id + "：说由 " + names.join("/") + " 挡，但它的 @guards 没写 " + id);
  }
  // D 表里有、映射表里没有 = 一条缺陷没有任何交代。
  const unmapped = [...defects].filter((id) => !mapping.has(id)).sort();
  // 反向：映射表里的编号在 D 表里不存在 —— 那是给一条不存在的事故写了归属。
  const overreach = [...mapping.keys()].filter((id) => !defects.has(id)).sort();
  return { ghost, bare, load, unmapped, overreach, covered: covered.size, missingWhere: extra };
}

// ── 坏样本 ──────────────────────────────────────────────
export function samples() {
  let bad = 0;
  const ok = (n, c) => { console.log((c ? "PASS  " : "FAIL  ") + n); if (!c) bad += 1; };
  const map = new Map([["D1", { names: ["check-a"] }], ["D2", { reading: true }]]);

  // ① 幽灵引用：@guards 写了 D9，映射里没有
  const r1 = judge({ "check-a.mjs": { ids: ["D1", "D9"] } }, map);
  ok("① 引用不存在的缺陷 -> 抓到", r1.ghost.some((x) => x.includes("D9")));

  // ② 裸缺陷：映射说 check-a 挡 D1，但 check-a 的 @guards 没写 D1
  const r2 = judge({ "check-a.mjs": { ids: ["D2"] } }, map);
  ok("② 映射与声明对不上 -> 抓到", r2.bare.some((x) => x.startsWith("D1")));

  // ③ 缺 @guards 行本身就是幽灵
  const r3 = judge({ "check-b.mjs": { missing: true } }, map);
  ok("③ 没有 @guards 行 -> 抓到", r3.ghost.some((x) => x.includes("没有 @guards")));

  // ④ 读法类不该被算成裸的
  const r4 = judge({ "check-a.mjs": { ids: ["D1"] } }, map);
  ok("④ 读法类（无判据）不算裸", r4.bare.length === 0);

  // ⑤ 集中度：一条挡 3 条要报出来
  const m5 = new Map([["D1", { names: ["check-a"] }], ["D2", { names: ["check-a"] }], ["D3", { names: ["check-a"] }]]);
  const r5 = judge({ "check-a.mjs": { ids: ["D1", "D2", "D3"] } }, m5);
  ok("⑤ 一条挡 3 条 -> 进集中度", r5.load.length === 1);
  return bad;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
const sampleBad = samples();

if (process.argv.includes("--selftest")) {
  console.log("");
  if (sampleBad) { console.error("selftest：样本本身不对"); process.exit(1); }
  console.log("selftest：5 条样本全绿");
  process.exit(0);
}

// 主逻辑只在直接跑时执行。
//
// 为什么（2026-11-27，我自己的错）：这条判据 export 了 parseMap/parseGuards/judge 供别人造变体，
// 但主逻辑在顶层——import 它的人会被 process.exit 掐掉。
// **就在写完 check-empty-pass 那条判据的几个小时之后，我在一个新的文件上犯了同一个错。**
// 这次不是我没想到，是我没想到「刚写的也算」。


let md = "";
try { md = fs.readFileSync(SIGN, "utf8"); } catch (e) {
  console.error("读不到 SIGN-OFF（rc=2）：" + String(e.message).slice(0, 80));
  process.exit(2);
}
const mapping = parseMap(md);
if (!mapping.size) { console.error("SIGN-OFF 里找不到「二之补」映射表（rc=2）"); process.exit(2); }

const dir = path.join(ROOT, "bin");
const guardsByFile = {};
for (const f of fs.readdirSync(dir).filter((x) => /^check-.*\.mjs$/.test(x)).sort()) {
  guardsByFile[f] = parseGuards(fs.readFileSync(path.join(dir, f), "utf8"));
}

// 跨仓：映射表的「位置」列写着这条判据在哪个仓。判据要去那个仓读 @guards，
// 否则 8 条裸缺陷全是假红——它们真有人挡着，只是不在本仓。
//
// 这与我今天在 prove-check 上抓到的缺陷同形：**判据只看自己脚下，报告别处「没有」。**
const WHERE = {
  mobius: dir,
  "pi/agent": path.resolve(process.env.USERPROFILE || process.env.HOME || "", ".pi", "agent", "bin"),
  "session-doctor": path.resolve(process.env.USERPROFILE || process.env.HOME || "", "projects", "session-doctor", "bin"),
  canon: path.resolve(process.env.USERPROFILE || process.env.HOME || "", ".pi", "agent", "canon", "work", "graph"),
};
const missingWhere = [];
const localNames = new Set(Object.keys(guardsByFile));
for (const [id, v] of mapping) {
  for (const n of v.names || []) {
    const base = n.replace(/\.mjs$/, "") + ".mjs";
    if (localNames.has(base)) continue;
    const d = WHERE[v.where];
    const key = v.where + "/" + base;
    if (Object.keys(guardsByFile).some((f) => f === key)) continue;
    if (!d) { missingWhere.push(id + "：位置列「" + v.where + "」没有对应目录"); continue; }
    const p = path.join(d, base);
    if (!fs.existsSync(p)) { missingWhere.push(id + "：" + v.where + " 里没有 " + base); continue; }
    guardsByFile[key] = parseGuards(fs.readFileSync(p, "utf8"));
  }
}

const defects = parseDefects(md);
const r = judge(guardsByFile, mapping, missingWhere, defects);

console.log("");
for (const o of r.overreach) console.error("  RED  无此缺陷  " + o + "（映射表给它写了归属，但 D 表里没有这一条）");
for (const u of r.unmapped) console.error("  RED  未映射    " + u + "（在缺陷表里，但「二之补」没给它归属）");
for (const m of r.missingWhere) console.error("  RED  找不到    " + m);
for (const g of r.ghost) console.error("  RED  幽灵引用  " + g);
for (const b of r.bare) console.error("  RED  裸缺陷    " + b);
for (const l of r.load) console.error("  WARN 集中度    " + l);

const orphans = Object.entries(guardsByFile).filter(([, g]) => g.none).map(([f]) => f);
if (orphans.length) {
  console.log("  NOTE 防御孤儿 " + orphans.length + " 条（头部写着真事故，但没进 D 表）：");
  for (const o of orphans.slice(0, 12)) console.log("       " + o);
}

console.log("");
console.log("  " + Object.keys(guardsByFile).length + " 条 check / " + mapping.size + " 条缺陷 / " +
  r.covered + " 条被引用 / " + r.ghost.length + " 幽灵 / " + r.bare.length + " 裸 / " + r.load.length + " 集中");
if (r.ghost.length || r.bare.length || r.unmapped.length || r.overreach.length || sampleBad) {
  if (sampleBad) console.error("guards：" + sampleBad + " 条样本不符");
  process.exit(1);
}
console.log("guards：每条防御指名了它挡的事故，每条事故有防御（或明写无判据）");
process.exit(0);
}
