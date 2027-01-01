#!/usr/bin/env node
// @guards D9   // 发送通道收敛后标题核对缺口（D9 那格改判 preflight）
/**
 * 判据：preflight 的标题核对挡住「id 有效但对到了别的会话」。
 *
 * 事故（2026-11-24）：抄 sessionId 没核标题，消息进了用户正在修插件的窗口。
 * id 是有效的，所以「target-unknown」抓不到——那一格挡的是「id 不存在」。
 * 这个缺口在发送通道收敛到 mobius 之后会重开：本仓原来用 --expect-title 挡它，
 * mobius 的 preflight 只**打印**标题，不要求它匹配。
 *
 * 三个分支各一条样本：
 *   ① 不给 --expect-title              -> 不挡（兼容既有调用，是刻意的宽松）
 *   ② 给了且标题包含子串              -> 放行
 *   ③ 给了且标题不含子串              -> 红 title-mismatch
 *
 * 口径上限：这条判据用假 ctx 直接调 run()，不经 HTTP。
 * 真发链路的标题核对由 ③ 的反例在真实会话上验过一次（2026-11-27：
 * --expect-title 不存在的标题XYZ -> rc=1，detail 打出「自定义插件组2」）。
 *
 * rc: 0 三条都对｜1 有错｜2 读不到钩子
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HOOK = path.join(HERE, "hooks", "preflight.mjs");
if (!fs.existsSync(HOOK)) { console.error("读不到钩子：" + HOOK); process.exit(2); }
const mod = await import(pathToFileURL(HOOK).href);

/** 假 client：只答 /api/state。 */
function fakeCtx(expectTitle, textSource = "file") {
  return {
    target: "T1",
    text: "一条有界的正文",
    expectTitle,
    textSource,
    env: { PIDECK_SESSION_ID: "SELF1" },
    client: {
      api: async (p) => {
        if (p === "/api/state") return { status: 200, json: { sessions: [{ id: "T1", title: "自定义插件组2" }] } };
        return { status: 404, json: {} };
      }
    }
  };
}

// --selftest 与无参数同义：本判据默认就跑全部八条样本（没有「只跑子集」的模式）。
// 保留这个参数是因为总闸与 check-selftest-coverage 都靠它发现「这条判据会自己造坏样本」。
let bad = 0;
const ok = (n, c, d) => { console.log((c ? "PASS  " : "FAIL  ") + n + (d ? "  [" + d + "]" : "")); if (!c) bad += 1; };

// ① 不给参数 -> 放行
const r1 = await mod.run(fakeCtx(null));
ok("① 不给 --expect-title -> 放行", r1.ok === true, JSON.stringify(r1).slice(0, 100));

// ② 给了且包含 -> 放行
const r2 = await mod.run(fakeCtx("插件组2"));
// ② 与 ① 的 detail 必须能分开：一个说「已核」，一个说「未声明」。
// 否则事后读日志，两者长得一样（组 2 提的）。
ok("② 子串命中 -> 放行且 detail 说已核", r2.ok === true && String(r2.detail).includes("标题已核"), JSON.stringify(r2).slice(0, 110));

// ① 的 detail 必须说未声明——这是与 ② 的分界
ok("① 不给参数时 detail 说未声明", r1.ok === true && String(r1.detail).includes("未声明标题"), JSON.stringify(r1).slice(0, 110));

// ③ 给了且不含 -> 红
const r3 = await mod.run(fakeCtx("数学组"));
ok("③ 子串不含 -> 红 title-mismatch", r3.ok === false && r3.code === "title-mismatch", JSON.stringify(r3).slice(0, 140));

// ④ 目标不存在时先报 target-unknown，不该报成 title-mismatch（顺序）
const ctx4 = fakeCtx("插件组2");
ctx4.target = "NOPE";
const r4 = await mod.run(ctx4);
ok("④ 目标不存在 -> 红 target-unknown（不是 title-mismatch）", r4.ok === false && r4.code === "target-unknown", JSON.stringify(r4).slice(0, 120));

// ⑤ 正文来自命令行且含中文 -> 必须拒发（M7：落盘再发）
// 事故：中文塞进命令行经代码页变 U+FFFD，verify 在**发到之后**才报 mojibake，
// 那时对端已污染。所以这一格必须在发之前挡。
const ctx5 = fakeCtx(null);
ctx5.textSource = "argv";
ctx5.text = "你好世界";
const r5 = await mod.run(ctx5);
ok("⑤ 中文走 argv -> 红 argv-non-ascii", r5.ok === false && r5.code === "argv-non-ascii", JSON.stringify(r5).slice(0, 130));

// ⑥ 同样内容来自文件 -> 必须放行（否则判据会把正常用法也挡掉）
const ctx6 = fakeCtx(null);
ctx6.textSource = "file";
ctx6.text = "你好世界";
const r6 = await mod.run(ctx6);
ok("⑥ 中文走 text-file -> 放行", r6.ok === true, JSON.stringify(r6).slice(0, 100));

// ⑦ 纯 ASCII 走 argv -> 放行（只挡非 ASCII，不挡命令行本身）
const ctx7 = fakeCtx(null);
ctx7.textSource = "argv";
ctx7.text = "plain ascii only";
const r7 = await mod.run(ctx7);
ok("⑦ 纯 ASCII 走 argv -> 放行", r7.ok === true, JSON.stringify(r7).slice(0, 100));


// ⑧ 同样内容来自 stdin -> 必须放行
// 事故（组 2 报，2026-11-27）：textSource 的取值集合从两个变成三个（多了 "stdin"），
// 判断式 `=== "argv"` 与 `!== "file"` 就不再等价。后者会把 stdin 一起挡掉，
// 而 ⑦ 条样本（argv + ASCII）对两种写法都放行 —— 所以改坏了也不会红。
// 这一条就是那个缺口：喂 stdin + 中文，若被挡则必红。
const ctx8 = fakeCtx(null);
ctx8.textSource = "stdin";
ctx8.text = "你好世界";
const r8 = await mod.run(ctx8);
ok("⑧ 中文走 stdin -> 放行", r8.ok === true, JSON.stringify(r8).slice(0, 100));
console.log("");
if (bad) { console.log("preflight 标题核对：" + bad + " 条不符"); process.exit(1); }
console.log("preflight 标题核对：命中放行、不含就红、不给不挡、目标不存在优先报、中文三条来源各一条");
process.exit(0);
