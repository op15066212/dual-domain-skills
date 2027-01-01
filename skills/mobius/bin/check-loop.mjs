// @guards -   // check-seam 曾判一个没人产生的结构等于恒绿（未进 D 表）
// check-loop —— 莫比乌斯缺的三件各自的判据：退出码、双树 seam、不动点。
// 这条判据存在的理由：此前 check-seam 判的是一个没人产生的结构，等于恒绿；
// 现在它判的是 loop.mjs 里真会被调用的函数，且坏样本必须能红。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgv, runFalsifier, makeSeam, appendSeam, readSeams, isFixpoint } from "./loop.mjs";

import { worldOf } from "./turn.mjs";
let fail = 0;
const ok = (n, c, d) => { if (!c) { console.error("red " + n + (d ? "：" + d : "")); fail++; } };

// ① 判据只能是 argv 数组，shell 字符串一律拒
ok("shell 字符串被拒", parseArgv("node check.mjs").ok === false);
ok("参数按原值传入", runFalsifier(JSON.stringify(["node","-e","const x = 1; process.exit(x > 0 && /a|b/.test('a') ? 0 : 1)"])).kind === "green");
ok("数组也校验类型", !parseArgv(["node",42]).ok && !parseArgv(["node","a\0"]).ok);
ok("合法数组通过", parseArgv('["node","-e","0"]').ok === true);

// ② 退出码三态：rc=0 绿、rc≠0 红、跑不起来或超时 inconclusive
const g = runFalsifier('["node","-e","process.exit(0)"]', { cwd: os.tmpdir() });
const r = runFalsifier('["node","-e","process.exit(3)"]', { cwd: os.tmpdir() });
const u = runFalsifier('["definitely-not-a-binary-xyz"]', { cwd: os.tmpdir() });
ok("rc=0 -> green", g.kind === "green" && g.rc === 0, JSON.stringify(g).slice(0, 90));
ok("rc=3 -> red", r.kind === "red" && r.rc === 3, JSON.stringify(r).slice(0, 90));
ok("跑不起来 -> inconclusive", u.kind === "inconclusive", JSON.stringify(u).slice(0, 90));
ok("不给判据 -> inconclusive", runFalsifier(null).kind === "inconclusive");

// ③ seam 两腿：缺思路侧、缺世界侧、verdict 非三值，三种都必须抛
const good = { turn: 0, who: "a", messageId: "m1", head: "abc", worldHash: "h1", verdict: { kind: "green", rc: 0, tail: "" } };
ok("两腿齐 -> 写成", !!makeSeam(good));
for (const [why, patch] of [
  ["缺 messageId", { messageId: "" }],
  ["缺 commit", { head: "" }],
  ["verdict 非法", { verdict: { kind: "unknown" } }],
]) {
  let threw = false;
  try { makeSeam({ ...good, ...patch }); } catch { threw = true; }
  ok("seam " + why + " -> 抛", threw);
}

// ④ seam 落盘往返：写两条读回两条，字段不丢
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mobius-loop-"));
const file = path.join(dir, "seam.jsonl");
appendSeam(file, makeSeam(good));
appendSeam(file, makeSeam({ ...good, turn: 1, who: "b", messageId: "m2" }));
const back = readSeams(file);
ok("往返 2 条", back.length === 2 && back[1].messageId === "m2", JSON.stringify(back.map((x) => x.messageId)));
ok("空文件读出空数组", readSeams(path.join(dir, "nope.jsonl")).length === 0);

// ⑤ 不动点四组：绿且指纹不变=停；其余都不许停
const mk = (kinds, hashes) => kinds.map((k, i) => ({ verdict: { kind: k }, worldHash: hashes[i] }));
ok("绿+同指纹 -> 停", isFixpoint(mk(["green", "green"], ["h", "h"])).fixed === true);
ok("绿但指纹在变 -> 不停", isFixpoint(mk(["green", "green"], ["h1", "h2"])).fixed === false);
ok("指纹不变但没绿 -> 不停", isFixpoint(mk(["green", "red"], ["h", "h"])).fixed === false);
ok("只有一条 -> 不停", isFixpoint(mk(["green"], ["h"])).fixed === false);

async function observe(content) {
  return worldOf({api:async url => {
    const q = new URL(url,"http://localhost");
    if (q.pathname.endsWith("/log")) return {status:200,json:{commits:[{hash:"abc"}]}};
    if (q.pathname.endsWith("/status")) return {status:200,json:{repo:true,groups:{workingTree:[{path:"a & b"}]}}};
    if (q.searchParams.get("path") !== "a & b" || q.searchParams.get("group") !== "workingTree") throw Error(url);
    return {status:200,json:{diff:content===null?null:{originalContent:"base",modifiedContent:content}}};
  }}, "project");
}
const firstWorld = await observe("abc");
const otherWorld = await observe("abd");
ok("同路径等长改写", firstWorld.hash && firstWorld.hash !== otherWorld.hash);
ok("不变内容", firstWorld.hash === (await observe("abc")).hash);
const missing = await observe(null);
ok("缺少 diff 时不得提前停止", !isFixpoint(mk(["green","green"],[missing.hash,missing.hash])).fixed);

// ⑥ 死亡判据的反向样本：把「同指纹」判据改坏后必须答出相反结论
const brokenFixed = (s) => s.slice(-2).every((x) => x.verdict.kind === "green");
ok("反向：坏实现会误判收敛", brokenFixed(mk(["green", "green"], ["h1", "h2"])) === true && isFixpoint(mk(["green", "green"], ["h1", "h2"])).fixed === false);

// ⑦ 死代码已清（此前 goalcmd.mjs 只被它自己的判据引用）
const BIND = path.dirname(fileURLToPath(import.meta.url));
ok("goalcmd.mjs 已删", !fs.existsSync(path.join(BIND, "goalcmd.mjs")));
ok("check-seam.mjs 已删（它判的结构没有生产者）", !fs.existsSync(path.join(BIND, "check-seam.mjs")));

fs.rmSync(dir, { recursive: true, force: true });
console.log(fail === 0 ? "PASS loop 三件：argv 样本 / 退出码 4 / seam 6 / 不动点 4 / 反向 1 / 死代码 2" : "FAIL " + fail);
process.exit(fail === 0 ? 0 : 1);
