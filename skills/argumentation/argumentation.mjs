#!/usr/bin/env node
/**
 * argumentation.mjs —— Dung 1995 抽象论辩框架的参考实现（纯 node，无依赖）。
 *
 * 输入: {"nodes":["a","b"],"attacks":[["a","b"]]}   ← 文件参数，或从 stdin 读
 * 输出: {grounded, stable, preferred, undecided, verdict, witness}
 *        stable / preferred 为解的列表；|A| > ENUM_LIMIT 时两者报 "skipped"。
 * 用法: node argumentation.mjs graph.json
 *       node argumentation.mjs < graph.json
 *
 *        witness.missing 列出「声明了 why 却填不出」的边；非空时 verdict 报 instruction-only。
 *
 * 复算判据：同一输入两次 stdout 逐字相同——不打印时间戳、PID、绝对路径。
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ENUM_LIMIT = 12; // 2^12 = 4096 个子集，枚举 stable / preferred 的预算上限

/** 码位比较，不用 localeCompare（结果依赖 locale，会破坏复算） */
const cmp = (x, y) => (x < y ? -1 : x > y ? 1 : 0);

const RUN_AS_MAIN = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

function die(msg) {
  // 被 import 时抛错：调用方要用坏输入断言错误，直接 exit 会把测试进程带走。
  if (!RUN_AS_MAIN) throw new Error(msg);
  process.stderr.write(msg + "\n");
  process.exit(2);
}

function readStdin() {
  try {
    return readFileSync(0, "utf8");
  } catch {
    die("没有可用输入：给出 JSON 文件路径，或把 JSON 从 stdin 传入");
  }
}

/**
 * 把外部 JSON 规整成图：节点按码位排序、攻击去重、每条边两端必须存在。
 * 未知节点直接拒绝——静默补点会让图变成另一张图，结论不可复算。
 */
function parseGraph(text) {
  let spec;
  try {
    spec = JSON.parse(text);
  } catch (e) {
    die("输入不是合法 JSON: " + e.message);
  }
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) die("输入必须是 JSON 对象");
  // 2026-11-14 实测：把 attacks 写成 edges 时，旧实现静默忽略整份边集，图退化成无冲突图，
  // 输出 verdict=agreed。写错字段名没有任何提示，读者会以为图已经算过。
  for (const k of Object.keys(spec)) {
    if (k !== "nodes" && k !== "attacks") die("未知字段 " + k + "：只认 nodes / attacks。写错字段名会让整份边集被静默忽略");
  }
  if (!Array.isArray(spec.nodes)) die("缺少 nodes 数组");
  const attacks = spec.attacks === undefined ? [] : spec.attacks;
  if (!Array.isArray(attacks)) die("attacks 必须是数组");

  const nodes = [];
  for (const raw of spec.nodes) {
    if (typeof raw !== 'string' || !raw.trim() || raw.includes('->') || raw.includes(String.fromCharCode(0))) {
      die('节点 id 必须是非空字符串，不能包含 -> 或空字符');
    }
    const id = raw;
    if (!nodes.includes(id)) nodes.push(id);
  }
  nodes.sort(cmp);

  const edges = new Set();
  const missing = new Set();
  for (const pair of attacks) {
    const isObject = !Array.isArray(pair);
    if (isObject ? !pair || typeof pair !== "object" : pair.length !== 2) {
      die("每条攻击必须是 [a, b] 或 {from, to, why}，实际: " + JSON.stringify(pair));
    }
    const [from, to] = isObject ? [pair.from, pair.to] : pair;
    for (const id of [from, to]) {
      if (!nodes.includes(id)) die("攻击引用了未声明的节点: " + id);
    }
    if (isObject && (typeof pair.why !== "string" || pair.why.trim() === "")) {
      // 对象形式就是来声明出处的：why 缺席或空白 → 这条边不收，只留键名等作者补
      missing.add(from + "->" + to);
      continue;
    }
    edges.add(from + "\u0000" + to);
  }
  return { nodes, edges, missing };
}

/** 图上的全部判定函数都从这里取攻击关系 */
function makeAF({ nodes, edges }) {
  const attacks = (a, b) => edges.has(a + "\u0000" + b);
  /** attackers[x] = 攻击 x 的节点（已排序，输出可复算） */
  const attackers = new Map(nodes.map((x) => [x, []]));
  for (const key of edges) {
    const [from, to] = key.split("\u0000");
    attackers.get(to).push(from);
  }
  for (const list of attackers.values()) list.sort(cmp);

  /** S 中是否有节点攻击 b */
  const attackedBySet = (b, S) => {
    for (const s of S) if (attacks(s, b)) return true;
    return false;
  };
  /** 特征函数 F(S) = { x | x 的每个攻击者都被 S 攻击 } */
  const charFn = (S) => {
    const out = new Set();
    for (const x of nodes) {
      if (attackers.get(x).every((b) => attackedBySet(b, S))) out.add(x);
    }
    return out;
  };
  return { nodes, attackedBySet, charFn, attacks };
}

/** grounded = charFn 从 ∅ 迭代得到的最小不动点；单调 ⇒ 集合只增不减，最多 |A| 步收敛 */
function groundedExtension(af) {
  let S = new Set();
  for (let step = 0; step <= af.nodes.length; step++) {
    const next = af.charFn(S);
    if (next.size === S.size) return S; // S ⊆ F(S) 恒成立 ⇒ 等势即相等
    S = next;
  }
  throw new Error("grounded 未在 |A| 步内收敛：F 单调，这一定是实现错误");
}

// Masks are bounded by ENUM_LIMIT. Larger masks precede all their subsets.
function enumerate({ nodes, attacks }) {
  const n = nodes.length, size = 1 << n;
  const incoming = new Uint32Array(n), outgoing = new Uint32Array(n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    if (attacks(nodes[i], nodes[j])) {
      outgoing[i] |= 1 << j;
      incoming[j] |= 1 << i;
    }
  }
  const covered = new Uint8Array(size);
  const stable = [], preferred = [];
  for (let mask = size - 1; mask >= 0; mask--) {
    let targets = 0, threats = 0;
    for (let i = 0; i < n; i++) if (mask & (1 << i)) {
      targets |= outgoing[i];
      threats |= incoming[i];
    }
    const free = !(mask & targets);
    const maximal = free && !(threats & ~targets) && !covered[mask];
    const total = free && (targets | mask) === size - 1;
    if (maximal || total) {
      const members = nodes.filter((_, i) => mask & (1 << i)).sort(cmp);
      if (maximal) preferred.push(members);
      if (total) stable.push(members);
    }
    // Propagate even through inadmissible intermediate subsets.
    if (maximal || covered[mask]) {
      for (let bits = mask; bits; bits &= bits - 1) covered[mask ^ (bits & -bits)] = 1;
    }
  }
  return { stable: sortSolutions(stable), preferred: sortSolutions(preferred) };
}

const asSortedList = (S) => [...S].sort(cmp);

/** 解列表的规范顺序：先按大小升序，再逐元素比较码位 */
function sortSolutions(list) {
  return list.sort((x, y) => (x.length - y.length) || (x.join("\u0000") < y.join("\u0000") ? -1 : x.join("\u0000") > y.join("\u0000") ? 1 : 0));
}

function solve(spec) {
  const af = makeAF(spec);
  const nodes = af.nodes;
  const witness = { missing: [...(spec.missing || [])].sort(cmp) };

  // 空图：四组解都为 ∅，单独落 empty，避免输出 stable = [[]] 这种形式正确的噪声
  if (nodes.length === 0) {
    return { grounded: [], stable: [], preferred: [], undecided: [], verdict: "empty", witness };
  }

  const grounded = groundedExtension(af);
  const groundedList = asSortedList(grounded);
  // undecided = 既未被接受、也未被接受者推翻的节点（IN / OUT / UNDEC 三分里的 UNDEC）
  const undecided = nodes.filter((x) => !grounded.has(x) && !af.attackedBySet(x, grounded));

  if (nodes.length > ENUM_LIMIT) {
    // 超预算：只报多项式可得的 grounded，stable / preferred 明说算不了
    return {
      grounded: groundedList,
      stable: "skipped",
      preferred: "skipped",
      undecided,
      verdict: witness.missing.length > 0 ? "instruction-only" : "undetermined",
      witness,
    };
  }

  const { stable, preferred } = enumerate(af);
  const settled = stable.length === 0 ? "no-consensus"
    : grounded.size === 0 ? "contested"
    : undecided.length || stable.length > 1 ? "partial-consensus" : "agreed";
  // 有边被丢弃时图已不是作者画的那张：报 instruction-only，先补出处再重跑
  const verdict = witness.missing.length > 0 ? "instruction-only" : settled;
  return { grounded: groundedList, stable, preferred, undecided, verdict, witness };
}

export { solve, parseGraph };

// 只在被直接运行时执行 main：被 import 时读 stdin 会挂住调用方
// （2026-11-18：verify 的 9 次 spawn 各起一个 node 进程，2.4 秒；改成同进程调用后约 0.3 秒）。
function main() {
  const arg = process.argv[2];
  if (arg === "-h" || arg === "--help") {
    process.stdout.write("用法: node argumentation.mjs [graph.json]\n输入: {\"nodes\":[...],\"attacks\":[[a,b],...]}；边也可写 {from,to,why}\n");
    return;
  }
  const text = arg && arg !== "-" ? readFileSync(arg, "utf8") : readStdin();
  const result = solve(parseGraph(text));
  process.stdout.write(JSON.stringify(result, null, 2) + "\n");
}

if (RUN_AS_MAIN) main();
