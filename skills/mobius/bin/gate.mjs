// gate —— 总闸。靠 glob 发现 check-*.mjs，不靠登记；并自带 canary 证明自己会红。
// gate 和 --canary 均须 rc=0；坏样本自身必须精确返回 rc=1。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { fileURLToPath } from "node:url";
const BIN = path.dirname(fileURLToPath(import.meta.url));

// The checks that validate coverage and the live handoff protocol must finish.
// A successful exit alone also occurs for empty or prematurely ended scripts.
const critical = ['check-signoff-coverage.mjs','check-sample-path.mjs','check-creation.mjs'];
function incomplete(receipts) {
  return critical.filter(f => receipts[f]?.status !== 0 ||
    receipts[f].stdout.split(/\r?\n/).at(-1) !== 'DONE '+f);
}

function runChecks(dir) {
  const files = fs.readdirSync(dir).filter((f) => /^check-.*\.mjs$/.test(f)).sort();
  // Audit the exact default executions below, not a duplicate run of every subprocess.
  const receipts = {}, failed = [];
  const audit = 'check-sample-path.mjs';
  for (const f of [...files.filter(x=>x!==audit),...files.filter(x=>x===audit)]) {
    const input = f === audit ? JSON.stringify(receipts) : '';
    const args = f === audit ? ['--from-gate'] : [];
    if (critical.includes(f)) args.push('--gate-receipt');
    const r = spawnSync(process.execPath, [path.join(dir, f),...args], {input, encoding:'utf8', timeout:120000});
    const out = (r.stdout || '').trim();
    const err = (r.stderr || r.error?.message || '').trim();
    receipts[f]={status:r.status,stdout:out,output:out+'\n'+err};
    if (r.status !== 0) failed.push({file:f,status:r.status,out,err});
    else console.log('  ok  '+f+'  '+out.split('\n').pop());
  }
  return {files,failed,receipts};
}

if (process.argv.includes("--canary")) {
  const good = Object.fromEntries(critical.map(f=>[f,{status:0,stdout:'DONE '+f}]));
  if (incomplete(good).length) throw Error('valid receipts rejected');
  for (const f of critical) {
    const missing = {...good};
    delete missing[f];
    for (const sample of [missing, {...good,[f]:{status:0,stdout:''}}, {...good,[f]:{status:0,stdout:'PASS partial'}}]) {
      if (!incomplete(sample).includes(f)) throw Error('missing or incomplete check accepted: '+f);
    }
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mobius-canary-"));
  fs.writeFileSync(path.join(dir, "check-zzz-canary.mjs"), "console.error('canary');process.exit(1);\n");
  const r = runChecks(dir);
  fs.rmSync(dir, { recursive: true, force: true });
  if (r.failed.length === 1 && r.failed[0].status === 1 && r.failed[0].err === "canary") { console.log("PASS canary：闸门对坏样本返回 rc=1"); process.exit(0); }
  console.error("red canary 没有被抓：闸门是恒绿的"); process.exit(1);
}

const real = runChecks(BIN);
for (const file of incomplete(real.receipts)) {
  if (!real.failed.some(x=>x.file===file)) real.failed.push({file,status:1,err:'缺少必检脚本或终点回执'});
}
if (real.files.length < 3) { console.error(`red 只发现 ${real.files.length} 条判据：glob 坏了或文件被删`); process.exit(1); }
for (const f of real.failed) console.error(`  RED ${f.file} rc=${f.status}\n${f.err || f.out}`);

// 闸门对自己：canary 必须红
const canary = spawnSync(process.execPath, [path.join(BIN, "gate.mjs"), "--canary"], { encoding: "utf8" });
if (canary.status !== 0) { console.error("red 闸门自带 canary 没通过：\n" + (canary.stdout + canary.stderr)); process.exit(1); }

if (real.failed.length) { console.error(`FAIL ${real.failed.length}/${real.files.length}`); process.exit(1); }
console.log(`PASS ${real.files.length} 条判据全绿，canary 已红过一次`);
