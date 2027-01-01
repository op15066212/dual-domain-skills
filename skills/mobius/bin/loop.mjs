// loop.mjs —— 莫比乌斯缺的三件：判据是一行退出码、seam 是双树交点、终止是不动点。
// 压缩口径：三件放在一个文件里，因为它们共同构成「一轮」这个类型；拆开就要传三层参数。
import crypto from "node:crypto";
import fs from "node:fs";
import { spawnSync } from "node:child_process";

// ── 判据：argv 数组，禁 shell 拼接（设计稿原话：falsifier 传给 runSandboxed，零 LLM）
export function parseArgv(spec) {
  if (Array.isArray(spec)) return validateArgv(spec);
  const t = String(spec ?? "").trim();
  if (!t) return { ok: false, why: "没给判据命令" };
  if (!t.startsWith("[")) return { ok: false, why: "判据必须写成 JSON 数组，禁止 shell 字符串（如 [\"node\",\"check.mjs\"]）" };
  let v;
  try { v = JSON.parse(t); } catch { return { ok: false, why: "JSON 解析失败" }; }
  return validateArgv(v);
}
function validateArgv(v) {
  if (!Array.isArray(v) || !v.length) return { ok: false, why: "不是非空数组" };
  if (!v.every((x) => typeof x === "string")) return { ok: false, why: "数组里有非字符串" };
  if (!v[0].trim() || v.some(x => x.includes("\0")) || /[;&|><`$]/.test(v[0]))
    return {ok:false,why:"非法程序名或 NUL 参数"};
  return { ok: true, argv: v };
}

/** 跑一次判据。三值：green(rc=0) / red(rc≠0) / inconclusive(跑不起来或超时)。 */
export function runFalsifier(spec, { cwd, timeoutMs = 120000 } = {}) {
  const p = parseArgv(spec);
  if (!p.ok) return { kind: "inconclusive", rc: null, tail: "", why: p.why };
  const r = spawnSync(p.argv[0], p.argv.slice(1), { cwd, timeout: timeoutMs, encoding: "utf8", shell: false });
  const tail = ((r.stdout || "") + (r.stderr || "")).trim().slice(-400);
  if (r.error) return { kind: "inconclusive", rc: null, tail, why: String(r.error.code || r.error.message) };
  if (r.signal) return { kind: "inconclusive", rc: null, tail, why: "signal " + r.signal };
  if (r.status === 0) return { kind: "green", rc: 0, tail, why: "" };
  return { kind: "red", rc: r.status, tail, why: "" };
}

// Only complete content observations can witness a fixed point.
export function worldHash(commit, status, diffs = []) {
  const head = commit?.hash;
  const groups = status?.groups;
  if (!head || !groups || status.truncated || groups.truncated) return {head, hash:null};
  const records = [];
  for (const group of ["merge","index","workingTree","untracked"]) {
    for (const item of groups[group] ?? []) {
      const path = item.path ?? item;
      const diff = diffs.find(d => d.group === group && d.path === path);
      if (!diff || diff.binary || diff.truncated ||
          typeof diff.originalContent !== "string" || typeof diff.modifiedContent !== "string")
        return {head, hash:null};
      records.push(JSON.stringify([group, path, item.status, item.originalPath,
        diff.originalContent, diff.modifiedContent]));
    }
  }
  const hash = crypto.createHash("sha256").update(JSON.stringify([head, records.sort()])).digest("hex");
  return {head, hash};
}

// ── seam：一条记录同时钉住思路侧与世界侧。缺一条腿就不许写。
export function makeSeam({ turn, who, messageId, head, worldHash: wh, verdict }) {
  if (!messageId) throw new Error("seam 缺思路侧（messageId）：回到哪个会话位置无从谈起");
  if (!head) throw new Error("seam 缺世界侧（commit）：世界变成了什么样无从谈起");
  if (!["green", "red", "inconclusive"].includes(verdict?.kind)) throw new Error("seam 的 verdict 不是三值之一：" + JSON.stringify(verdict?.kind));
  return { turn, who, messageId, commitSha: head, worldHash: wh, verdict: { kind: verdict.kind, rc: verdict.rc, tail: verdict.tail }, at: new Date().toISOString() };
}

export function appendSeam(file, seam) {
  fs.appendFileSync(file, JSON.stringify(seam) + "\n", "utf8");
  return seam;
}

export function readSeams(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
}

// ── 不动点：连续 rounds 条都是 green 且世界指纹不变（θ 走满两圈即停）。
export function isFixpoint(seams, rounds = 2) {
  if (seams.length < rounds) return { fixed: false, why: `只有 ${seams.length} 条，至少要 ${rounds}` };
  const last = seams.slice(-rounds);
  if (!last.every(s => typeof s.worldHash === "string" && s.worldHash.length)) return {fixed:false, why:"缺完整内容，不能判定收敛"};
  const greens = last.every((s) => s.verdict?.kind === "green");
  const same = new Set(last.map((s) => s.worldHash)).size === 1;
  if (!greens && !same) return { fixed: false, why: "判据未全绿，且世界在变" };
  if (!greens) return { fixed: false, why: "世界稳定但判据没全绿：改就完事，不是不动点" };
  if (!same) return { fixed: false, why: "判据全绿但世界还在变：还没收敛" };
  return { fixed: true, why: `连续 ${rounds} 条 green 且世界指纹未变（${last[0].worldHash}）` };
}
