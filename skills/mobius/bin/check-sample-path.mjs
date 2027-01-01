#!/usr/bin/env node
// @guards -   // check-doc-codes 把 8 条自检放在 --selftest 后，gate 跑不到（未进 D 表）
/**
 * 判据：有 ok() 样本的 check，默认执行路径必须至少输出一条样本结果。
 *
 * 事故（2026-11-27，组 2 抓到）：check-doc-codes 把 8 条自检放在 --selftest 后面，
 * 而 gate.mjs 调用时不传参数：
 *
 *     spawnSync(process.execPath, [path.join(dir, f)])   // 没有 --selftest
 *
 * 后果：gate 绿的时候那 8 条样本一条都没执行，而信里写「rc=0，8 条样本全绿」。
 * **判据绿了，但它没跑那些样本。**
 *
 * ## 判法（第一版用「跑两遍比 PASS 行数」，131 秒，太重，改成本版）
 *
 *     源码里有 ok( 样本  &&  默认模式 PASS/FAIL 行数 == 0   ->  红
 *
 * 理由：默认路径若真跑了样本，必然打出至少一条 PASS 或 FAIL。
 * 一条都没有而源码里写着样本，那就是样本没在默认路径上。
 *
 * 为什么不再跑 --selftest：那要多跑 10 次进程（实测 131 秒），而「默认是否打了样本」
 * 已经足够判这件事。多跑一遍只是让结论更强，不是让结论成立。
 *
 * 第一版还抓到了自己（它的 5 条样本也在 --selftest 后面），这正说明判据形状对——
 * 但它同时说明：**写这条判据时必须先让自己合规**。本版样本在默认路径上。
 *
 * ## 哪些 check 不受影响
 *
 *   默认就跑样本（check-verify 16 / check-goal 8 …）  ->  PASS 行 > 0，绿
 *   没有 ok() 样本、只有内联断言（check-mirror）      ->  源码无 ok(，绿
 *   样本藏在 --selftest（本判据要抓的）              ->  源码有 ok( 但默认 0 行，红
 *
 * rc: 0 路径全对｜1 有 check 把样本藏起来｜2 读不到目录
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** 纯函数：给定「源码里有样本」与「默认模式打出的样本行数」，判红绿。 */
export function judge(perFile) {
  const bad = [];
  for (const [f, c] of Object.entries(perFile)) {
    if (c.hasSamples && c.plainLines === 0) bad.push(f);
  }
  return { ok: bad.length === 0, bad };
}

// Gate hands us its actual default-run stdout + stderr, exactly once per script.
// Standalone invocation still exercises the full set, without trusting an old cache.
function collect(file) {
  const r=spawnSync(process.execPath,[file],{encoding:'utf8',timeout:120000});
  return {status:r.status,output:(r.stdout||'')+'\n'+(r.stderr||'')};
}
function checkReceipt(receipt,file){
  if(receipt?.status!==0||typeof receipt.output!=='string') throw Error('缺少成功运行回执：'+file);
  return receipt.output.split('\n').filter(l=>/^(PASS|FAIL|ok |red )/.test(l.trim())).length;
}

function runSamples() {
  let bad = 0;
  const ok = (n, c, d) => { console.log((c ? "PASS  " : "FAIL  ") + n + (d ? "  [" + d + "]" : "")); if (!c) bad += 1; };

  ok("① 有样本且默认打出 -> 绿",
    judge({ "a.mjs": { hasSamples: true, plainLines: 16 } }).ok === true);
  ok("② 有样本但默认打 0 行 -> 红（本判据挡的形状）",
    judge({ "b.mjs": { hasSamples: true, plainLines: 0 } }).ok === false);
  ok("③ 没样本、默认 0 行 -> 绿（内联断言型）",
    judge({ "c.mjs": { hasSamples: false, plainLines: 0 } }).ok === true);
  ok("④ 混合：只因藏样本那条红",
    judge({ "a.mjs": { hasSamples: true, plainLines: 16 }, "b.mjs": { hasSamples: true, plainLines: 0 } }).bad.length === 1);
  ok("⑤ 红的信息里点名是哪个文件",
    judge({ "z.mjs": { hasSamples: true, plainLines: 0 } }).bad[0] === "z.mjs");
  for(const entry of [null,{status:1,output:'PASS'},{status:0}]) {
    let rejected=false;
    try{checkReceipt(entry,'bad');}catch{rejected=true;}
    ok('拒绝缺失、失败或残缺的回执',rejected);
  }
  return bad;
}

// ── 入口：默认跑主逻辑 + 样本（本判据自己必须合规）──
if (!fs.existsSync(HERE)) { console.error("读不到 " + HERE); process.exit(2); }
const files = fs.readdirSync(HERE).filter((f) => /^check-.*\.mjs$/.test(f) && f !== "check-sample-path.mjs").sort();
if (!files.length) { console.error("目录里没有 check-*.mjs"); process.exit(2); }

const receipts=process.argv.includes('--from-gate') ? JSON.parse(fs.readFileSync(0,'utf8')) : null;
if(process.argv.includes('--from-gate') && (!receipts || Object.keys(receipts).length!==files.length))
  throw Error('默认执行回执数量与脚本数不符');
const perFile = {};
for (const f of files) {
  const src = fs.readFileSync(path.join(HERE, f), "utf8");
  // 本文件被排除：它跑自己会递归。它的合规由「默认跑样本」这件事本身保证（见下方 runSamples）。
  perFile[f] = { hasSamples: /\bok\(/.test(src), plainLines: checkReceipt(receipts ? receipts[f] : collect(path.join(HERE,f)), f) };
}

const r = judge(perFile);
if (r.ok) console.log("  OK   " + files.length + " 条 check：有样本的都在默认路径上打出结果");
else {
  console.error("  RED  样本只在 --selftest 里跑，gate 不会执行它们：");
  for (const b of r.bad) console.error("       " + b);
}

const sampleBad = runSamples();
console.log("");

if (!r.ok || sampleBad) {
  if (sampleBad) console.error("sample-path：" + sampleBad + " 条样本不符");
  process.exit(1);
}
console.log("sample-path：有样本的 check 默认就会打出结果；藏在门槛后面就红");
if (process.argv.includes('--gate-receipt')) console.log('DONE check-sample-path.mjs');
process.exit(0);
