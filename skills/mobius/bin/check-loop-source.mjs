// @guards D8   // loop 分支未传 textSource，M7 守卫静默失效
// check-loop-source —— 每条发正文的路径都必须声明 textSource。
//
// 为什么：preflight 的 M7 守卫只在 ctx.textSource === "argv" 时拦非 ASCII（Windows 代码页
// 会把中文变成 U+FFFD）。任何一条没声明 textSource 的调用路径，textSource 是 undefined，
// 守卫静默失效 —— 中文从那条路发出去就是乱码，而且不报错。
//
// 事故形状（2026-11-27 实测）：mobius.mjs 的 send 分支传了 textSource，
// loop 分支调同一个 send 却没传。于是 loop --run 发中文绕过守卫。
//
// 2026-11-27 晚重构：loop 的发送移到 turn.mjs（那里把 send 作为 compare 注入）。
// 判据随之改成扫整个 bin/ 下的发送调用点，而不是写死 mobius.mjs ——
// 写死文件名时，重构一次判据就误报成「前提不成立」，而真正的事故是漏传。
import fs from "node:fs";
import path from "node:path";

import { fileURLToPath } from "node:url";
const BIN = path.dirname(fileURLToPath(import.meta.url));
const FILES = fs.readdirSync(BIN).filter((f) => f.endsWith(".mjs"));

/** 抓一处调用的实参体：从匹配行起按小括号配平。不引入解析器，够用。 */
function callBodies(source, re) {
  const rows = source.split("\n");
  const out = [];
  rows.forEach((line, i) => {
    if (!re.test(line)) return;
    let depth = 0;
    let body = "";
    for (let j = i; j < rows.length; j += 1) {
      const seg = j === i ? line.slice(line.search(re)) : rows[j];
      body += seg + "\n";
      for (const ch of seg) {
        if (ch === "(") depth += 1;
        else if (ch === ")") depth -= 1;
      }
      if (depth <= 0) break;
    }
    out.push({ line: i + 1, body });
  });
  return out;
}

let fail = 0;
const hits = [];
for (const f of FILES) {
  const src = fs.readFileSync(path.join(BIN, f), "utf8");
  // 两种发送形态：直接调 send(...)，或把 send 作为参数注入后调 compare(...
  for (const c of callBodies(src, /await (send|compare)\(/)) {
    if (/^\s*(export )?(async )?function/.test(c.body)) continue;
    hits.push({ file: f, ...c });
  }
}

if (hits.length < 2) {
  console.error("red 只找到 " + hits.length + " 处发送调用 —— 判据前提不成立（发送路径被改名或重构，判据要跟着改）");
  process.exit(1);
}
for (const h of hits) {
  if (!/textSource\s*:/.test(h.body)) {
    console.error("red " + h.file + ":" + h.line + " 的发送调用没声明 textSource，M7 守卫在这条路径上静默失效");
    console.error("    " + h.body.split("\n")[0].trim().slice(0, 120));
    fail += 1;
  }
}
if (/textSource\s*:/.test('send({ target: "x", text: "y" })')) {
  console.error("red 坏样本未被识别");
  fail += 1;
}

const files = [...new Set(hits.map((h) => h.file))].join(", ");
console.log(fail === 0 ? "PASS loop-source：" + hits.length + " 处发送调用都声明了 textSource（" + files + "）" : "FAIL " + fail);
process.exit(fail === 0 ? 0 : 1);
